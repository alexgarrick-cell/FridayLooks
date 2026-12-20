-- Friday Looks: security fixes from the December 2026 audit.
-- Run after 20261229000000_admin_stats.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- 1. Photos: a fit, closet item or profile can only "unlock" a photo stored in its owner's own folder.
--    Before, anyone could point their own fit at another person's photo path and then read it.
-- 2. Closet items: tagging an item only makes it visible if the tag was made by the item's owner.
--    Before, anyone who knew an item's id could tag it on their own fit and then read it.
-- 3. Blocking: only the person who blocked can unblock, by deleting the block.
--    Before, the blocked person could flip the friendship back to accepted.
-- 4. Comments can't be moved onto a fit the writer can't see.
-- 5. Helper functions can't be called by signed-out visitors; fl_touch gets a fixed search_path.
-- 6. Waitlist and brand forms: a hidden "website" field catches bots, and each visitor (by IP)
--    can send 5 forms per 10 minutes, with 300 per hour in total.
-- 7. AI: a per-person burst limit and a daily limit for the whole app (see fl_ai_guard), so a
--    script or a bug can't run up the Claude bill. The `ai` function calls it.
-- 8. Admins who turned on two-step sign-in must use it: the back office only answers a session that
--    passed the second step (aal2) once the admin has a verified authenticator app.
-- 9. The morning reminder job (pg_cron) sends a secret key, so nobody else can trigger it.

-- ---------------------------------------------------------------- 1. photos

create or replace function public.fl_can_view_photo(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(path, '/', 1) = auth.uid()::text
    or exists (select 1 from posts p where p.img = 'sb:' || path
               and p.owner::text = split_part(path, '/', 1) and fl_can_view_post(p.id))
    or exists (select 1 from items i where i.data->>'photo' = 'sb:' || path
               and i.owner::text = split_part(path, '/', 1) and fl_can_view_item(i.id))
    or exists (select 1 from profiles pr where pr.data ? 'avatar' and pr.data->>'avatar' = 'sb:' || path
               and pr.id::text = split_part(path, '/', 1) and not fl_blocked(auth.uid(), pr.id));
$$;

-- ---------------------------------------------------------------- 2. closet items

create or replace function public.fl_can_view_item(iid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from items i where i.id = iid and (
    i.owner = auth.uid()
    or (i.share = 'audience' and not fl_blocked(auth.uid(), i.owner) and (
      fl_are_friends(auth.uid(), i.owner)
      or exists (select 1 from tags t where t.item_id = i.id and t.owner = i.owner
                 and t.vis <> 'private' and fl_can_view_post(t.post_id))))));
$$;

-- ---------------------------------------------------------------- 3. blocking

-- Who blocked: data.by when it's set, otherwise the person who made the row (old rows).
create or replace function public.fl_blocker(d jsonb) returns text
language sql immutable set search_path = public as $$
  select coalesce(d->>'by', d->>'a');
$$;

create or replace function public.fl_friendship_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.data->>'a' is distinct from old.data->>'a' or new.data->>'b' is distinct from old.data->>'b' then
    raise exception 'Friendship people cannot change';
  end if;
  -- A block stays a block: the person who blocked removes it (deletes the row) to unblock.
  if old.data->>'status' = 'blocked' and auth.uid() is not null
     and (new.data->>'status' <> 'blocked' or auth.uid()::text is distinct from fl_blocker(old.data)) then
    raise exception 'Only the person who blocked can unblock';
  end if;
  if new.data->>'status' = 'blocked' and old.data->>'status' <> 'blocked' and auth.uid() is not null then
    new.data := jsonb_set(new.data, '{by}', to_jsonb(auth.uid()::text));
  end if;
  if new.data->>'status' = 'accepted' and old.data->>'status' <> 'accepted' and auth.uid()::text is distinct from new.data->>'b' then
    raise exception 'Only the person who received the request can accept it';
  end if;
  return new;
end $$;

drop policy if exists fl_insert on public.friendships;
create policy fl_insert on public.friendships for insert to authenticated
  with check (owner = auth.uid() and a = auth.uid() and status in ('pending', 'blocked')
    and (status <> 'blocked' or fl_blocker(data) = auth.uid()::text)
    and (status = 'blocked' or coalesce((select (p.data->>'allowRequests')::boolean from profiles p where p.id = b), true)));
drop policy if exists fl_delete on public.friendships;
create policy fl_delete on public.friendships for delete to authenticated
  using ((a = auth.uid() or b = auth.uid()) and (status <> 'blocked' or fl_blocker(data) = auth.uid()::text));

-- ---------------------------------------------------------------- 4. comments

drop policy if exists fl_update on public.comments;
create policy fl_update on public.comments for update to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid() and fl_can_view_post(post_id));

-- ---------------------------------------------------------------- 5. function permissions

create or replace function public.fl_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

-- Used inside the privacy rules, so signed-in people need them; visitors don't.
do $$ declare f text; begin
  foreach f in array array[
    'fl_are_friends(uuid, uuid)', 'fl_blocked(uuid, uuid)', 'fl_can_view_post(text)', 'fl_owns_post(text)',
    'fl_can_view_item(text)', 'fl_can_view_photo(text)', 'fl_blocker(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- Trigger functions run whoever fires them, so nobody needs to call them directly.
  foreach f in array array[
    'fl_touch()', 'fl_new_user()', 'fl_friendship_guard()', 'fl_on_friendship()', 'fl_on_reaction()',
    'fl_on_comment()', 'fl_on_post_delete()', 'fl_on_post_delete_scan()', 'fl_referral_on_post()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  -- Old AI counter, replaced by fl_ai_use (service role only).
  revoke all on function public.fl_ai_take(int) from public, anon, authenticated;
end $$;

-- ---------------------------------------------------------------- 6. waitlist and brand forms

-- Recent form sends, by a hashed IP address (never the address itself). Kept one day.
create table if not exists public.signup_hits (
  ip_hash text not null,
  at timestamptz not null default now()
);
create index if not exists signup_hits_at_idx on public.signup_hits (at);
create index if not exists signup_hits_ip_idx on public.signup_hits (ip_hash, at);
alter table public.signup_hits enable row level security;
revoke all on public.signup_hits from anon, authenticated;

insert into public.app_keys (name, value)
values ('ip_salt', jsonb_build_object('salt', replace(gen_random_uuid()::text, '-', '')))
on conflict (name) do nothing;

-- The visitor's IP address as the API gateway passed it on, or '' when unknown.
create or replace function public.fl_client_ip() returns text
language plpgsql stable set search_path = public as $$
declare h jsonb;
begin
  begin h := nullif(current_setting('request.headers', true), '')::jsonb; exception when others then h := null; end;
  if h is null then return ''; end if;
  return coalesce(nullif(h->>'cf-connecting-ip', ''), nullif(h->>'x-real-ip', ''),
                  nullif(trim(split_part(h->>'x-forwarded-for', ',', 1)), ''), '');
end $$;

create or replace function public.fl_signup_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare ip text := fl_client_ip(); hash text; n int;
begin
  -- Bots fill in every field, people never see this one.
  if coalesce(new.data->>'website', '') <> '' then
    raise exception 'Rejected' using errcode = '22023';
  end if;
  new.data := new.data - 'website';
  if (select count(*) from signup_hits where at > now() - interval '1 hour') >= 300 then
    raise exception 'Too many sign-ups right now. Try again later.' using errcode = 'PT429';
  end if;
  if ip <> '' then
    hash := encode(sha256(convert_to(ip || (select value->>'salt' from app_keys where name = 'ip_salt'), 'UTF8')), 'hex');
    select count(*) into n from signup_hits where ip_hash = hash and at > now() - interval '10 minutes';
    if n >= 5 then raise exception 'Too many tries. Wait a few minutes.' using errcode = 'PT429'; end if;
  else
    hash := 'unknown';
  end if;
  insert into signup_hits (ip_hash) values (hash);
  if random() < 0.02 then delete from signup_hits where at < now() - interval '1 day'; end if;
  return new;
end $$;
revoke all on function public.fl_signup_guard() from public, anon, authenticated;
drop trigger if exists fl_signup_guard on public.signups;
create trigger fl_signup_guard before insert on public.signups for each row execute function public.fl_signup_guard();
revoke all on function public.fl_client_ip() from public, anon, authenticated;

-- ---------------------------------------------------------------- 7. AI spending guard

-- AI calls per person per minute, for the burst limit. Kept one day.
create table if not exists public.ai_burst (
  user_id uuid not null references auth.users (id) on delete cascade,
  minute timestamptz not null,
  calls int not null default 0,
  primary key (user_id, minute)
);
alter table public.ai_burst enable row level security;
revoke all on public.ai_burst from anon, authenticated;

-- Says whether one more AI call may go ahead, and counts it toward the minute.
-- per_minute: most calls one person may make in a minute. app_daily: most calls (all kinds,
-- imports included) for everyone together today. Returns {ok, why: 'burst' | 'app' | null}.
-- Only the `ai` function (service role) calls it, before fl_ai_use / fl_ai_import.
create or replace function public.fl_ai_guard(uid uuid, per_minute int, app_daily int) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare m timestamptz := date_trunc('minute', now()); n int; total int;
begin
  select coalesce(sum(calls + imports), 0) into total from ai_usage where day = current_date;
  if app_daily is not null and total >= app_daily then return jsonb_build_object('ok', false, 'why', 'app'); end if;
  insert into ai_burst (user_id, minute, calls) values (uid, m, 1)
    on conflict (user_id, minute) do update set calls = ai_burst.calls + 1
    returning calls into n;
  if random() < 0.01 then delete from ai_burst where minute < now() - interval '1 day'; end if;
  if n > per_minute then return jsonb_build_object('ok', false, 'why', 'burst'); end if;
  return jsonb_build_object('ok', true, 'why', null);
end $$;
revoke all on function public.fl_ai_guard(uuid, int, int) from public, anon, authenticated;
grant execute on function public.fl_ai_guard(uuid, int, int) to service_role;

-- ---------------------------------------------------------------- 8. two-step sign-in for admins

-- An admin who has a verified authenticator app must be signed in with it (aal2).
create or replace function public.fl_is_admin() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from admins where user_id = auth.uid())
    and (coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
         or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'));
$$;
revoke all on function public.fl_is_admin() from public, anon;
grant execute on function public.fl_is_admin() to authenticated;

-- For the app: is the signed-in person an admin, and do they have two-step sign-in on?
-- Returns {admin, mfa, aal} so Settings can say "Turn on two-step sign-in" to admins.
create or replace function public.fl_admin_check() returns jsonb
language sql stable security definer set search_path = public, auth as $$
  select jsonb_build_object(
    'admin', exists (select 1 from admins where user_id = auth.uid()),
    'mfa', exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'),
    'aal', coalesce(auth.jwt()->>'aal', 'aal1'));
$$;
revoke all on function public.fl_admin_check() from public, anon;
grant execute on function public.fl_admin_check() to authenticated;

-- ---------------------------------------------------------------- 9. reminder job key

insert into public.app_keys (name, value)
values ('remind', jsonb_build_object('key', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')))
on conflict (name) do nothing;

-- Reschedules the job from supabase/cron.sql (if it was set up) so it sends the key.
do $$ declare has_job boolean := false; begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute 'select exists (select 1 from cron.job where jobname = ''fl-remind'')' into has_job;
  end if;
  if has_job then
    perform cron.unschedule('fl-remind');
    perform cron.schedule('fl-remind', '*/15 * * * *', $job$
      select net.http_post(
        url := 'https://iurehfludtufjugnqptm.supabase.co/functions/v1/pro',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-remind-key', (select value->>'key' from public.app_keys where name = 'remind')),
        body := '{"action": "remind"}'::jsonb
      )
    $job$);
  end if;
end $$;
