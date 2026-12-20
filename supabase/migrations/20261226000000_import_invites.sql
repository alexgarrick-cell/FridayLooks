-- Friday Looks: camera roll imports and friend invites.
-- Run after 20261224000000_admin_signups.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- 1. Imports. Old outfit photos picked from the camera roll are scanned by the `ai` function like
--    any fit, but they're counted on their own: they don't use up the daily fit scans. The free plan
--    gets FREE_IMPORTS photos in total (default 60), Pro has no total. Everyone has a daily
--    fair-use cap (IMPORTS_PER_DAY, default 200).
-- 2. Invite links. Each person gets one private link (a random code). Whoever opens it and signs in
--    becomes their friend in one tap, without a separate request. Resetting the link makes a new
--    code, so old links stop working.
-- 3. People you may know: friends of your friends, most mutual friends first.

-- ---------------------------------------------------------------- imports

alter table public.ai_usage add column if not exists imports int not null default 0;

-- Counts one imported photo scan if the person is under their limits. total_limit null = no total (Pro).
-- Returns {ok, why: 'imports' | 'imports_daily' | null, used} where used is the all-time count before this one.
create or replace function public.fl_ai_import(uid uuid, total_limit int, day_limit int)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare tot int := 0; d int := 0;
begin
  select imports into d from ai_usage where user_id = uid and day = current_date for update;
  d := coalesce(d, 0);
  select coalesce(sum(imports), 0) into tot from ai_usage where user_id = uid;
  if total_limit is not null and tot >= total_limit then return jsonb_build_object('ok', false, 'why', 'imports', 'used', tot); end if;
  if d >= day_limit then return jsonb_build_object('ok', false, 'why', 'imports_daily', 'used', tot); end if;
  insert into ai_usage (user_id, day, calls, scans, imports) values (uid, current_date, 0, 0, 1)
    on conflict (user_id, day) do update set imports = ai_usage.imports + 1;
  return jsonb_build_object('ok', true, 'why', null, 'used', tot);
end $$;
revoke all on function public.fl_ai_import(uuid, int, int) from public, anon, authenticated;
grant execute on function public.fl_ai_import(uuid, int, int) to service_role;

-- ---------------------------------------------------------------- invite links

create table if not exists public.invites (
  code text primary key,
  owner uuid not null unique references auth.users (id) on delete cascade,
  uses int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;

-- Your invite code, made the first time you ask. reset: replace it, so old links stop working.
create or replace function public.fl_my_invite(reset boolean default false) returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if reset then delete from invites where owner = auth.uid(); end if;
  select code into c from invites where owner = auth.uid();
  if c is null then
    c := left(replace(gen_random_uuid()::text, '-', ''), 20); -- 80 random bits, can't be guessed
    insert into invites (code, owner) values (c, auth.uid());
  end if;
  return c;
end $$;

-- Who sent an invite: first name, username and color only, so the sign-up screen can say
-- "Alex invited you". Works signed out.
create or replace function public.fl_invite_preview(c text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', p.data->>'name', 'handle', p.handle, 'color', p.data->>'color')
  from invites i join profiles p on p.id = i.owner where i.code = c;
$$;

-- Opens an invite: you and the person who sent it become friends.
-- Returns {ok, why: 'gone' | 'self' | 'blocked' | null, friend, already}.
create or replace function public.fl_use_invite(c text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; f record; fid text; now_s text;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select owner into o from invites where code = c;
  if o is null then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if o = me then return jsonb_build_object('ok', false, 'why', 'self', 'friend', o); end if;
  select * into f from friendships where least(a, b) = least(me, o) and greatest(a, b) = greatest(me, o);
  if found and f.status = 'blocked' then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
  if found and f.status = 'accepted' then return jsonb_build_object('ok', true, 'friend', o, 'already', true); end if;
  -- A pending request either way is replaced by the friendship.
  if found then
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

revoke all on function public.fl_my_invite(boolean) from public, anon;
grant execute on function public.fl_my_invite(boolean) to authenticated;
revoke all on function public.fl_invite_preview(text) from public;
grant execute on function public.fl_invite_preview(text) to anon, authenticated;
revoke all on function public.fl_use_invite(text) from public, anon;
grant execute on function public.fl_use_invite(text) to authenticated;

-- ---------------------------------------------------------------- people you may know

-- Friends of your friends you aren't connected to yet, with how many friends you share.
-- Leaves out people who turned off friend requests, and doesn't use the friends of anyone
-- who hides their friend count.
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
  where fof.person <> auth.uid()
    and coalesce((p.data->>'allowRequests')::boolean, true)
    and not exists (select 1 from friendships x where least(x.a, x.b) = least(auth.uid(), fof.person) and greatest(x.a, x.b) = greatest(auth.uid(), fof.person))
  group by p.id, p.data
  order by mutual desc, p.id
  limit 20;
$$;
revoke all on function public.fl_suggested_friends() from public, anon;
grant execute on function public.fl_suggested_friends() to authenticated;
