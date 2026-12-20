-- Friday Looks: followers.
-- Run after 20270103000000_discord.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- Someone can follow a person without being their friend. Following shows that person's fits set to
-- Everyone in your Friends feed. It never opens up fits set to Friends only or Just me: those rules
-- don't change, so a follower sees exactly what any signed-in stranger could already find in
-- Trending or on the profile, just without having to go looking.
--
--   follows                          one row per follower -> person, kept in the app's data shape
--   profiles.data.allowFollow        "Let people follow me" in Settings (on unless turned off)
--   fl_follow_counts(uid)            followers and following for a profile (respects showFriends)
--
-- The person being followed gets a "started following you" notification and can remove any
-- follower. Turning "Let people follow me" off stops new follows; existing followers stay until
-- removed. Blocking someone removes follows both ways.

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

-- When the followed person deletes their account, their followers' rows go too.
create or replace function public.fl_follows_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from follows where followee = old.id;
  return old;
end $$;
drop trigger if exists fl_follows_gone on public.profiles;
create trigger fl_follows_gone after delete on public.profiles for each row execute function public.fl_follows_gone();

drop trigger if exists fl_touch on public.follows;
create trigger fl_touch before update on public.follows for each row execute function public.fl_touch();

-- ---------------------------------------------------------------- rules

alter table public.follows enable row level security;
drop policy if exists fl_read on public.follows;
drop policy if exists fl_insert on public.follows;
drop policy if exists fl_delete on public.follows;
drop policy if exists fl_approved_only on public.follows;

-- You see who you follow and who follows you. Nobody else's lists.
create policy fl_read on public.follows for select to authenticated
  using (follower = auth.uid() or followee = auth.uid());
-- You can follow someone who allows it and hasn't blocked you (or been blocked by you).
create policy fl_insert on public.follows for insert to authenticated
  with check (owner = auth.uid() and follower = auth.uid() and followee <> auth.uid()
    and not fl_blocked(auth.uid(), followee)
    and coalesce((select (p.data->>'allowFollow')::boolean from profiles p where p.id = followee), true));
-- Unfollow, or remove a follower. Rows are never edited.
create policy fl_delete on public.follows for delete to authenticated
  using (follower = auth.uid() or followee = auth.uid());
create policy fl_approved_only on public.follows as restrictive for all to authenticated
  using (public.fl_approved()) with check (public.fl_approved());

revoke all on public.follows from anon;

-- ---------------------------------------------------------------- notifications and blocking

create or replace function public.fl_on_follow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- One notification per person: following, unfollowing and following again doesn't pile them up.
  delete from notifications where owner = new.followee and data->>'type' = 'follow' and data->>'userId' = new.follower::text;
  perform fl_notify(new.followee, 'follow', new.follower, 'started following you', null);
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

-- ---------------------------------------------------------------- counts on profiles

-- {followers, following} for a profile you can see. Hidden (null) when that person turned off
-- "Show my friend count", unless it's you.
create or replace function public.fl_follow_counts(uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not fl_approved() then null
    when uid <> auth.uid() and not coalesce((select (p.data->>'showFriends')::boolean from profiles p where p.id = uid), true) then null
    else jsonb_build_object(
      'followers', (select count(*) from follows where followee = uid),
      'following', (select count(*) from follows where follower = uid)) end;
$$;

do $$ declare f text; begin
  revoke all on function public.fl_follow_counts(uuid) from public, anon;
  grant execute on function public.fl_follow_counts(uuid) to authenticated;
  foreach f in array array['fl_on_follow()', 'fl_follows_on_block()', 'fl_follows_gone()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
