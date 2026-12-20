-- Friday Looks: follows replace friend requests.
-- Run after 20270103000000_discord.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- There is one button now: Follow. Following someone shows you their fits set to Everyone in your
-- feed. When two people follow each other they are friends, and see each other's Friends-only fits
-- too. Unfollowing a friend (or removing them as a follower) ends the friendship.
--
--   follows                        one row per follower -> person, kept in the app's data shape
--   fl_are_friends(x, y)           now true when x and y follow each other
--   profiles.data.allowFollow      "Let people follow me" in Settings (on unless turned off; it
--                                  takes over from allowRequests). Following back is always allowed.
--   fl_follow_counts(uid)          friends, followers and following for a profile
--
-- Existing friends become two follows (one each way), so nobody loses a friend. A friend request
-- that was waiting becomes a follow from the person who sent it. Blocks stay in friendships, which
-- is now only used for blocking. Invite links make the two people follow each other.

create table if not exists public.follows (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  follower uuid generated always as ((data->>'follower')::uuid) stored,
  followee uuid generated always as ((data->>'followee')::uuid) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint follows_owner_matches check (data->>'follower' = owner::text),
  constraint follows_not_self check (follower <> followee)
);
create unique index if not exists follows_pair_key on public.follows (follower, followee);
create index if not exists follows_followee_idx on public.follows (followee);

drop trigger if exists fl_touch on public.follows;
create trigger fl_touch before update on public.follows for each row execute function public.fl_touch();

-- One follow row, written by the database (invite links, moving old friendships over).
create or replace function public.fl_follow_row(x uuid, y uuid, at timestamptz default now()) returns void
language plpgsql security definer set search_path = public as $$
declare fid text := 'fo' || replace(gen_random_uuid()::text, '-', '');
begin
  insert into follows (id, owner, data, created_at) values (fid, x, jsonb_build_object(
    'id', fid, 'follower', x, 'followee', y, 'at', to_char(at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')), at)
  on conflict (follower, followee) do nothing;
end $$;

-- ---------------------------------------------------------------- friends = following each other

create or replace function public.fl_follows(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from follows f where f.follower = x and f.followee = y);
$$;

create or replace function public.fl_are_friends(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select fl_follows(x, y) and fl_follows(y, x) and not fl_blocked(x, y);
$$;

-- ---------------------------------------------------------------- rules

alter table public.follows enable row level security;
drop policy if exists fl_read on public.follows;
drop policy if exists fl_insert on public.follows;
drop policy if exists fl_delete on public.follows;
drop policy if exists fl_approved_only on public.follows;

-- You see who you follow and who follows you. Other people's lists stay private.
create policy fl_read on public.follows for select to authenticated
  using (follower = auth.uid() or followee = auth.uid());
-- You can follow someone who lets people follow them (or who already follows you), unless either of
-- you blocked the other.
create policy fl_insert on public.follows for insert to authenticated
  with check (owner = auth.uid() and follower = auth.uid() and followee <> auth.uid()
    and not fl_blocked(auth.uid(), followee)
    and (coalesce((select coalesce((p.data->>'allowFollow')::boolean, (p.data->>'allowRequests')::boolean)
                   from profiles p where p.id = followee), true)
         or fl_follows(followee, auth.uid())));
-- Unfollow, or remove a follower. Rows are never edited.
create policy fl_delete on public.follows for delete to authenticated
  using (follower = auth.uid() or followee = auth.uid());
create policy fl_approved_only on public.follows as restrictive for all to authenticated
  using (public.fl_approved()) with check (public.fl_approved());

revoke all on public.follows from anon;

-- Friend requests are gone: the app only writes blocks to friendships now.
drop policy if exists fl_insert on public.friendships;
create policy fl_insert on public.friendships for insert to authenticated
  with check (owner = auth.uid() and a = auth.uid() and status = 'blocked' and fl_blocker(data) = auth.uid()::text);

-- ---------------------------------------------------------------- notifications, blocking, deleting

create or replace function public.fl_on_follow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('fl.quiet_follow', true) = 'on' then return new; end if; -- copied or made by an invite link
  -- One notice per person: following, unfollowing and following again doesn't pile them up.
  delete from notifications where owner = new.followee and data->>'type' in ('follow', 'accepted')
    and data->>'userId' = new.follower::text and data->>'via' is null;
  if exists (select 1 from follows where follower = new.followee and followee = new.follower) then
    perform fl_notify(new.followee, 'accepted', new.follower, 'followed you back. You''re friends now', null);
  else
    perform fl_notify(new.followee, 'follow', new.follower, 'started following you', null);
  end if;
  return new;
end $$;
drop trigger if exists fl_on_follow on public.follows;
create trigger fl_on_follow after insert on public.follows for each row execute function public.fl_on_follow();

create or replace function public.fl_follows_on_block() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'blocked' then
    delete from follows where (follower = new.a and followee = new.b) or (follower = new.b and followee = new.a);
  end if;
  return new;
end $$;
drop trigger if exists fl_follows_on_block on public.friendships;
create trigger fl_follows_on_block after insert or update on public.friendships for each row execute function public.fl_follows_on_block();

-- When the followed person deletes their account, their followers' rows go too.
create or replace function public.fl_follows_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from follows where followee = old.id;
  return old;
end $$;
drop trigger if exists fl_follows_gone on public.profiles;
create trigger fl_follows_gone after delete on public.profiles for each row execute function public.fl_follows_gone();

-- ---------------------------------------------------------------- move friends and requests over

-- Quietly: these aren't new follows, so nobody gets a notification for them.
do $$ declare f record; begin
  perform set_config('fl.quiet_follow', 'on', true);
  for f in select * from friendships where status in ('accepted', 'pending') loop
    perform fl_follow_row(f.a, f.b, f.created_at);
    if f.status = 'accepted' then perform fl_follow_row(f.b, f.a, f.created_at); end if;
  end loop;
  perform set_config('fl.quiet_follow', 'off', true);
end $$;
delete from friendships where status in ('accepted', 'pending');
update notifications set data = data || '{"read":true}'::jsonb where data->>'type' = 'request';

-- ---------------------------------------------------------------- invite links

-- Opening someone's invite link: you follow each other, so you're friends right away.
create or replace function public.fl_invite_connect(me uuid, c text, late boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare o uuid; fresh boolean;
begin
  select owner into o from invites where code = c;
  if o is null then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if o = me then return jsonb_build_object('ok', false, 'why', 'self', 'friend', o); end if;
  if not fl_user_approved(o) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if fl_blocked(me, o) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
  select (late or u.created_at > now() - interval '3 days') and not exists (select 1 from posts p where p.owner = me and not p.data ? 'importId')
    into fresh from auth.users u where u.id = me;
  if coalesce(fresh, false) then
    insert into referrals (invitee, inviter) values (me, o) on conflict (invitee) do nothing;
  end if;
  if fl_are_friends(me, o) then return jsonb_build_object('ok', true, 'friend', o, 'already', true); end if;
  perform set_config('fl.quiet_follow', 'on', true);
  perform fl_follow_row(me, o);
  perform fl_follow_row(o, me);
  perform set_config('fl.quiet_follow', 'off', true);
  update invites set uses = uses + 1 where code = c;
  perform fl_notify(o, 'accepted', me, 'joined from your invite link. You''re friends now', null);
  return jsonb_build_object('ok', true, 'friend', o, 'already', false);
end $$;

-- People you may know: friends of your friends you don't follow yet, most mutual friends first.
create or replace function public.fl_suggested_friends() returns table (id uuid, data jsonb, mutual int)
language sql stable security definer set search_path = public as $$
  with mine as (
    select f.followee as friend from follows f
    where f.follower = auth.uid() and fl_are_friends(auth.uid(), f.followee)
  ), fof as (
    select f.followee as person, m.friend
    from mine m join follows f on f.follower = m.friend
    join profiles mp on mp.id = m.friend
    where coalesce((mp.data->>'showFriends')::boolean, true) and fl_are_friends(m.friend, f.followee)
  )
  select p.id, p.data, count(distinct fof.friend)::int as mutual
  from fof join profiles p on p.id = fof.person
  where fl_approved()
    and fof.person <> auth.uid()
    and fl_user_approved(fof.person)
    and coalesce((p.data->>'allowFollow')::boolean, (p.data->>'allowRequests')::boolean, true)
    and not exists (select 1 from follows x where x.follower = auth.uid() and x.followee = fof.person)
    and not fl_blocked(auth.uid(), fof.person)
  group by p.id, p.data
  order by mutual desc, p.id
  limit 20;
$$;

-- ---------------------------------------------------------------- counts

-- {friends, followers, following} for a profile. null when that person turned off
-- "Show my friend and follower counts", unless it's you.
create or replace function public.fl_follow_counts(uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not fl_approved() then null
    when uid <> auth.uid() and not coalesce((select (p.data->>'showFriends')::boolean from profiles p where p.id = uid), true) then null
    else jsonb_build_object(
      'friends', (select count(*) from follows f where f.follower = uid
                    and exists (select 1 from follows b where b.follower = f.followee and b.followee = uid)),
      'followers', (select count(*) from follows where followee = uid),
      'following', (select count(*) from follows where follower = uid)) end;
$$;

-- Back office numbers: friends are now pairs who follow each other. Rewrites just those parts of
-- fl_admin_stats, whichever version of it is installed.
do $$ declare def text; begin
  select pg_get_functiondef('public.fl_admin_stats()'::regprocedure) into def;
  def := replace(def, $q$fr as (select u, count(*) n from (select a u from friendships where status = 'accepted'
                                     union all select b from friendships where status = 'accepted') x group by u)$q$,
    $q$fr as (select f.follower u, count(*) n from follows f where exists (select 1 from follows b where b.follower = f.followee and b.followee = f.follower) group by f.follower)$q$);
  def := replace(def, $q$(select count(*) from friendships where status = 'accepted')$q$,
    $q$(select count(*) / 2 from follows f where exists (select 1 from follows b where b.follower = f.followee and b.followee = f.follower))$q$);
  def := replace(def, $q$'friend_requests', (select count(*) from friendships where status = 'pending')$q$, $q$'follows', (select count(*) from follows)$q$);
  execute def;
exception when undefined_function then null; -- no back office stats installed
end $$;

do $$ declare f text; begin
  foreach f in array array['fl_follow_counts(uuid)', 'fl_are_friends(uuid, uuid)', 'fl_follows(uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['fl_on_follow()', 'fl_follows_on_block()', 'fl_follows_gone()', 'fl_follow_row(uuid, uuid, timestamptz)',
                           'fl_invite_connect(uuid, text, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
