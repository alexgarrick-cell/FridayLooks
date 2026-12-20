-- Friday Looks: invite-only. New accounts wait on a list until an admin approves them.
-- Run after 20261230000000_security.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- Anyone can still make an account. Until an admin approves it, the account can't read or write
-- anything in the app: every app table and the photo bucket gets a "restrictive" rule that only
-- approved people pass, so the database refuses them even if someone skips the app's screens.
-- The `ai` and `pro` functions check the same thing (redeploy both after this).
--
-- Every account that exists when this runs is approved, so nobody already using the app is locked out.
--
--   access           one row per account: pending | approved | declined, their note, who invited them
--   fl_approved()    is the signed-in person approved? (used in the rules)
--   fl_my_access()   the waiting screen: my status
--   fl_apply(note)   the waiting screen: "anything we should know?"
--   fl_admin_access(), fl_admin_set_access(uid, status), fl_admin_access_settings(invites_skip)
--                    the back office Users page
--
-- Friends' invite links: the setting `invites_skip` (app_keys 'access') decides whether someone who
-- signs up from an approved person's invite link gets in right away (true) or waits like everyone
-- else (false). It starts on (Alex's choice). Either way the back office shows who invited them, and the friendship
-- from the link is made the moment they're let in.

-- ---------------------------------------------------------------- 1. the list

create table if not exists public.access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'pending',
  note text,                                                   -- what they told us while waiting
  invite_code text,                                            -- the friend's link they signed up from
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  constraint access_status_ok check (status in ('pending', 'approved', 'declined')),
  constraint access_note_len check (note is null or char_length(note) <= 500)
);
create index if not exists access_status_idx on public.access (status, created_at);
alter table public.access enable row level security;
revoke all on public.access from anon, authenticated;

-- Everyone already here is in.
insert into public.access (user_id, status, decided_at)
select id, 'approved', now() from auth.users
on conflict (user_id) do nothing;

insert into public.app_keys (name, value) values ('access', '{"invites_skip": true}'::jsonb) -- Alex's pick, 2026-12-20
on conflict (name) do nothing;

create or replace function public.fl_user_approved(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from access where user_id = uid and status = 'approved');
$$;

create or replace function public.fl_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select fl_user_approved(auth.uid());
$$;

create or replace function public.fl_invites_skip() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (value->>'invites_skip')::boolean from app_keys where name = 'access'), false);
$$;

-- A new account goes on the list. A friend's link (saved at sign-up) is remembered, and lets them
-- straight in when invites_skip is on and the friend is approved.
create or replace function public.fl_new_access() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text := nullif(new.raw_user_meta_data->>'invite', ''); o uuid;
begin
  if c is not null then select owner into o from invites where code = c; end if;
  if o is not null and not fl_user_approved(o) then o := null; end if;
  insert into access (user_id, status, invite_code, invited_by, decided_at)
  values (new.id, case when o is not null and fl_invites_skip() then 'approved' else 'pending' end,
          case when o is not null then c end, o,
          case when o is not null and fl_invites_skip() then now() end)
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists fl_new_access on auth.users;
create trigger fl_new_access after insert on auth.users for each row execute function public.fl_new_access();

-- ---------------------------------------------------------------- 2. the rules

-- Restrictive rules are added on top of the existing ones: a row is allowed only if an existing
-- rule allows it AND this one does.
do $$ declare t text; begin
  foreach t in array array['private_state', 'friendships', 'items', 'posts', 'tags', 'reactions', 'comments',
                           'notifications', 'suggestions', 'ai_usage', 'subscriptions'] loop
    execute format('drop policy if exists fl_approved_only on public.%I', t);
    execute format('create policy fl_approved_only on public.%I as restrictive for all to authenticated using (public.fl_approved()) with check (public.fl_approved())', t);
  end loop;
end $$;

-- Profiles: approved people only, and people still waiting (or turned away) don't show up in search.
-- Someone whose access was removed later still shows to their existing friends, so old fits,
-- likes and comments keep a name on them.
drop policy if exists fl_approved_only on public.profiles;
create policy fl_approved_only on public.profiles as restrictive for all to authenticated
  using (public.fl_approved() and (id = auth.uid() or public.fl_user_approved(id) or public.fl_are_friends(auth.uid(), id)))
  with check (public.fl_approved());

-- Photos.
drop policy if exists fl_photos_approved_only on storage.objects;
create policy fl_photos_approved_only on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'photos' or public.fl_approved())
  with check (bucket_id <> 'photos' or public.fl_approved());

-- ---------------------------------------------------------------- 3. invite links

-- The friendship part of an invite link, for any account (the app calls fl_use_invite; approval calls
-- this directly). late = true when an admin approves someone: they couldn't post while waiting, so
-- they still count as a new account for the free week of Pro.
create or replace function public.fl_invite_connect(me uuid, c text, late boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare o uuid; f record; fid text; now_s text; fresh boolean; had boolean;
begin
  select owner into o from invites where code = c;
  if o is null then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if o = me then return jsonb_build_object('ok', false, 'why', 'self', 'friend', o); end if;
  if not fl_user_approved(o) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  select * into f from friendships where least(a, b) = least(me, o) and greatest(a, b) = greatest(me, o);
  had := found;
  if had and f.status = 'blocked' then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
  select (late or u.created_at > now() - interval '3 days') and not exists (select 1 from posts p where p.owner = me and not p.data ? 'importId')
    into fresh from auth.users u where u.id = me;
  if coalesce(fresh, false) then
    insert into referrals (invitee, inviter) values (me, o) on conflict (invitee) do nothing;
  end if;
  if had and f.status = 'accepted' then return jsonb_build_object('ok', true, 'friend', o, 'already', true); end if;
  if had then
    delete from friendships where id = f.id;
    update notifications set data = data || '{"read":true}'::jsonb
      where data->>'type' = 'request' and ((owner = me and data->>'userId' = o::text) or (owner = o and data->>'userId' = me::text));
  end if;
  fid := 'f' || replace(gen_random_uuid()::text, '-', '');
  now_s := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  insert into friendships (id, owner, data) values (fid, me, jsonb_build_object(
    'id', fid, 'a', o, 'b', me, 'status', 'accepted', 'by', me, 'at', now_s, 'via', 'invite'));
  update invites set uses = uses + 1 where code = c;
  perform fl_notify(o, 'accepted', me, 'joined from your invite link. You''re friends now', null);
  return jsonb_build_object('ok', true, 'friend', o, 'already', false);
end $$;

-- From the app. Approved: as before. Still waiting: the link is saved on their request (and lets them
-- in when invites_skip is on); the friendship is made when they're let in.
create or replace function public.fl_use_invite(c text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare me uuid := auth.uid(); acc access; o uuid;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select * into acc from access where user_id = me;
  if found and acc.status = 'approved' then return fl_invite_connect(me, c, false); end if;
  if found and acc.status = 'declined' then return jsonb_build_object('ok', false, 'why', 'waiting', 'status', 'declined'); end if;
  select owner into o from invites where code = c;
  if o is null or o = me or not fl_user_approved(o) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  insert into access (user_id) values (me) on conflict (user_id) do nothing;
  update access set invite_code = c, invited_by = o where user_id = me and invited_by is null;
  if fl_invites_skip() then
    update access set status = 'approved', decided_at = now() where user_id = me and status = 'pending';
    return fl_invite_connect(me, (select invite_code from access where user_id = me), true);
  end if;
  return jsonb_build_object('ok', false, 'why', 'waiting', 'status', 'pending', 'friend', o);
end $$;

-- The sign-up screen: who sent the link, and whether it lets you straight in (skip) or onto the list.
create or replace function public.fl_invite_preview(c text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', p.data->>'name', 'handle', p.handle, 'color', p.data->>'color', 'reward', true,
                            'skip', fl_invites_skip())
  from invites i join profiles p on p.id = i.owner where i.code = c and fl_user_approved(i.owner);
$$;

-- Only approved people get an invite link to hand out.
create or replace function public.fl_my_invite(reset boolean default false) returns text
language plpgsql volatile security definer set search_path = public as $$
declare me uuid := auth.uid(); c text;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if not fl_approved() then raise exception 'Your account is still waiting to be approved' using errcode = '42501'; end if;
  if reset then delete from invites where owner = me; end if;
  select code into c from invites where owner = me;
  if c is null then
    c := left(replace(gen_random_uuid()::text, '-', ''), 20); -- 80 random bits, can't be guessed
    insert into invites (code, owner) values (c, me);
  end if;
  return c;
end $$;

-- People you may know: only for approved people, and only shows approved people.
create or replace function public.fl_suggested_friends() returns table (id uuid, data jsonb, mutual int)
language sql stable security definer set search_path = public as $$
  with mine as (
    select case when f.a = auth.uid() then f.b else f.a end as friend
    from friendships f where f.status = 'accepted' and (f.a = auth.uid() or f.b = auth.uid())
  ), fof as (
    select case when f.a = m.friend then f.b else f.a end as person, m.friend
    from friendships f join mine m on (f.a = m.friend or f.b = m.friend)
    join profiles mp on mp.id = m.friend
    where f.status = 'accepted' and coalesce((mp.data->>'showFriends')::boolean, true)
  )
  select p.id, p.data, count(distinct fof.friend)::int as mutual
  from fof join profiles p on p.id = fof.person
  where fl_approved()
    and fof.person <> auth.uid()
    and fl_user_approved(fof.person)
    and coalesce((p.data->>'allowRequests')::boolean, true)
    and not exists (select 1 from friendships x where least(x.a, x.b) = least(auth.uid(), fof.person) and greatest(x.a, x.b) = greatest(auth.uid(), fof.person))
  group by p.id, p.data
  order by mutual desc, p.id
  limit 20;
$$;

-- ---------------------------------------------------------------- 4. the waiting screen

create or replace function public.fl_my_access() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare me uuid := auth.uid(); a access;
begin
  if me is null then raise exception 'Sign in first'; end if;
  insert into access (user_id) values (me) on conflict (user_id) do nothing; -- shouldn't happen: the trigger makes it
  select * into a from access where user_id = me;
  return jsonb_build_object('status', a.status, 'note', coalesce(a.note, ''), 'since', a.created_at,
    'invitedBy', (select jsonb_build_object('name', p.data->>'name', 'handle', p.handle, 'color', p.data->>'color')
                  from profiles p where p.id = a.invited_by));
end $$;

create or replace function public.fl_apply(note text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  update access set note = nullif(left(trim(fl_apply.note), 500), '') where user_id = auth.uid() and status = 'pending';
end $$;

-- ---------------------------------------------------------------- 5. the back office

create or replace function public.fl_admin_access() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  return jsonb_build_object(
    'invites_skip', fl_invites_skip(),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.user_id, 'status', a.status, 'note', a.note, 'requested_at', a.created_at, 'decided_at', a.decided_at,
        'invited_by', pi.handle, 'invited_by_name', pi.data->>'name')
        order by a.created_at desc)
      from access a left join profiles pi on pi.id = a.invited_by), '[]'::jsonb));
end $$;

create or replace function public.fl_admin_set_access(uid uuid, new_status text) returns jsonb
language plpgsql volatile security definer set search_path = public, auth as $$
declare a access; r jsonb := null;
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  if new_status not in ('pending', 'approved', 'declined') then raise exception 'unknown status %', new_status; end if;
  if uid = auth.uid() or exists (select 1 from admins where user_id = uid) then raise exception 'Admins can''t change an admin''s access'; end if;
  insert into access (user_id) select id from auth.users where id = uid on conflict (user_id) do nothing;
  update access set status = new_status, decided_at = now(), decided_by = auth.uid() where user_id = uid returning * into a;
  if not found then raise exception 'No such account'; end if;
  -- Let in from a friend's link: make the friendship now.
  if new_status = 'approved' and a.invite_code is not null then r := fl_invite_connect(uid, a.invite_code, true); end if;
  return jsonb_build_object('status', a.status, 'invite', r);
end $$;

create or replace function public.fl_admin_access_settings(invites_skip boolean) returns jsonb
language plpgsql volatile security definer set search_path = public, auth as $$
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  insert into app_keys (name, value) values ('access', jsonb_build_object('invites_skip', invites_skip))
  on conflict (name) do update set value = app_keys.value || jsonb_build_object('invites_skip', invites_skip);
  return jsonb_build_object('invites_skip', fl_invites_skip());
end $$;

-- ---------------------------------------------------------------- 6. who may call what

do $$ declare f text; begin
  -- Used inside the rules, so signed-in people need them.
  foreach f in array array['fl_approved()', 'fl_user_approved(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public.fl_invite_preview(text) from public;
  grant execute on function public.fl_invite_preview(text) to anon, authenticated;
  foreach f in array array['fl_my_access()', 'fl_apply(text)', 'fl_use_invite(text)', 'fl_my_invite(boolean)',
                           'fl_suggested_friends()', 'fl_admin_access()', 'fl_admin_set_access(uuid, text)',
                           'fl_admin_access_settings(boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['fl_new_access()', 'fl_invites_skip()', 'fl_invite_connect(uuid, text, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
