-- Friday Looks: automatic checks on every fit, and reports.
-- Run after 20270101000000_top_fits.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- How it works
--   * Every fit that anyone other than its owner can see (Friends or Everyone) is checked in the
--     background by the `ai` function (action "moderate"): Claude looks at the photo and caption and
--     answers with a category. Fits set to Just me aren't checked until they're shared.
--   * The check starts by itself: a trigger on posts calls the function through pg_net the moment a fit
--     is shared or its photo changes. Caption edits, failed checks and anything missed are picked up by
--     the 'fl-moderate' cron job within a minute or two.
--   * A fit that breaks the rules is "flagged": it stays in the feed, greyed out, with a short vague
--     reason ("Nudity or sexual content"). Others can't load its photo at all (fl_can_view_photo).
--     The owner sees their own photo blurred, with the reason and an "Ask for a review" button.
--   * Anyone who can see a fit can report it, once, with a reason. Three reports from different people
--     flag it until an admin looks. The reporter stops seeing it straight away.
--   * Admins decide in the back office (Moderation page): Allow (back to normal) or Remove (gone for
--     everyone but the owner, who sees "Removed"). Only admins can undo a Remove.
--
--   moderation        one row per fit: status pending | ok | flagged | removed | error
--   reports           one row per person per fit
--   fl_report(...)    the app's report button
--   fl_ask_review(pid) the owner's "Ask for a review"
--   fl_admin_moderation() / fl_admin_moderate(pid, decision)   the back office
--   app_keys 'moderate'  {key, url}: the key the trigger and the cron job send (header x-moderate-key)

-- ---------------------------------------------------------------- 1. tables

create table if not exists public.moderation (
  post_id text primary key references public.posts (id) on delete cascade,
  owner uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'ok', 'flagged', 'removed', 'error')),
  category text,          -- nudity, sexual, minor, violence, self_harm, hate, harassment, dangerous, spam, other
  reason text,            -- the short, vague words people see on the greyed-out fit
  note text,              -- why, for admins only (never sent to the app)
  source text,            -- ai | reports | limit | admin
  checked_hash text,      -- md5 of the photo and caption last checked
  want_at timestamptz,    -- set when the fit needs a (new) check; cleared when it's done
  tries int not null default 0,
  last_try timestamptz,
  checked_at timestamptz,
  appeal_at timestamptz,  -- the owner asked for a review
  reviewed_by uuid,
  reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists moderation_want_idx on public.moderation (want_at) where want_at is not null;
create index if not exists moderation_status_idx on public.moderation (status) where status <> 'ok';

create table if not exists public.reports (
  id bigint generated always as identity primary key,
  post_id text not null references public.posts (id) on delete cascade,
  reporter uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reason text not null check (reason in ('nudity', 'minor', 'harassment', 'hate', 'violence', 'self_harm', 'spam', 'ip', 'other')),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  unique (post_id, reporter)
);
create index if not exists reports_post_idx on public.reports (post_id);
create index if not exists reports_reporter_idx on public.reports (reporter, created_at);

-- Checks per person per day, so one account can't run up the AI bill by posting over and over.
create table if not exists public.moderation_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  n int not null default 0,
  primary key (user_id, day)
);

alter table public.moderation enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_usage enable row level security;

-- The app reads only the status and the vague reason, of fits it can see. Writes go through the
-- functions below or the service role.
revoke all on public.moderation from anon, authenticated;
grant select (post_id, status, reason) on public.moderation to authenticated;
drop policy if exists fl_read on public.moderation;
create policy fl_read on public.moderation for select to authenticated
  using (owner = auth.uid() or fl_can_view_post(post_id));

-- People see their own reports (so the app knows what they reported); nobody else's.
revoke all on public.reports from anon, authenticated;
grant select (post_id, reason, created_at) on public.reports to authenticated;
drop policy if exists fl_read on public.reports;
create policy fl_read on public.reports for select to authenticated using (reporter = auth.uid());

revoke all on public.moderation_usage from anon, authenticated;

-- Same rule as the other tables: only approved accounts (invite-only list) read anything.
drop policy if exists fl_approved_only on public.moderation;
create policy fl_approved_only on public.moderation as restrictive for all to authenticated using (public.fl_approved());
drop policy if exists fl_approved_only on public.reports;
create policy fl_approved_only on public.reports as restrictive for all to authenticated using (public.fl_approved());

-- ---------------------------------------------------------------- 2. who sees what

-- A removed fit is gone for everyone but its owner.
create or replace function public.fl_can_view_post(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from posts p where p.id = pid and (
    p.owner = auth.uid()
    or (not fl_blocked(auth.uid(), p.owner)
        and not exists (select 1 from moderation m where m.post_id = p.id and m.status = 'removed')
        and (p.audience = 'public'
             or (p.audience = 'friends' and fl_are_friends(auth.uid(), p.owner))))));
$$;

-- A flagged fit's photo can't be loaded by anyone but its owner (and admins, to review it).
create or replace function public.fl_can_view_photo(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(path, '/', 1) = auth.uid()::text
    or exists (select 1 from posts p where p.img = 'sb:' || path
               and p.owner::text = split_part(path, '/', 1) and fl_can_view_post(p.id)
               and not exists (select 1 from moderation m where m.post_id = p.id and m.status in ('flagged', 'removed')))
    or exists (select 1 from items i where i.data->>'photo' = 'sb:' || path
               and i.owner::text = split_part(path, '/', 1) and fl_can_view_item(i.id))
    or exists (select 1 from profiles pr where pr.data ? 'avatar' and pr.data->>'avatar' = 'sb:' || path
               and pr.id::text = split_part(path, '/', 1) and not fl_blocked(auth.uid(), pr.id))
    or (fl_is_admin() and exists (select 1 from posts p where p.img = 'sb:' || path
               and (exists (select 1 from moderation m where m.post_id = p.id and m.status <> 'ok')
                    or exists (select 1 from reports r where r.post_id = p.id and r.status = 'open'))));
$$;

-- Flagged and removed fits never make the Friday Top Fits.
create or replace function public.fl_top_fits(since timestamptz, until timestamptz default now(), n int default 5)
returns table (rank int, post_id text, owner uuid, img text, caption text, name text, handle text, tiktok text, instagram text, likes int, posted_at timestamptz)
language sql stable security definer set search_path = public as $$
  with week as (
    select p.id, p.owner, p.data, p.created_at
    from posts p
    join profiles pr on pr.id = p.owner
    join access a on a.user_id = p.owner and a.status = 'approved'
    where p.audience = 'public'
      and coalesce(pr.data->>'featureOk', 'false') = 'true'
      and p.created_at >= since and p.created_at < until
      and coalesce(p.data->>'img', '') <> ''
      and exists (select 1 from moderation m where m.post_id = p.id and m.status = 'ok')
  ), counted as (
    select w.id, w.owner, w.data, w.created_at,
      (select count(*) from reactions r where r.post_id = w.id and r.owner <> w.owner and r.created_at < until)::int as likes
    from week w
  )
  select (row_number() over (order by c.likes desc, c.created_at asc))::int,
    c.id, c.owner, c.data->>'img', left(coalesce(c.data->>'caption', ''), 200),
    pr.data->>'name', pr.handle,
    case when lower(pr.data->>'tiktok') ~ '^[a-z0-9._]{2,30}$' then lower(pr.data->>'tiktok') end,
    case when lower(pr.data->>'instagram') ~ '^[a-z0-9._]{2,30}$' then lower(pr.data->>'instagram') end,
    c.likes, c.created_at
  from counted c join profiles pr on pr.id = c.owner
  where c.likes > 0
  order by c.likes desc, c.created_at asc
  limit greatest(1, least(coalesce(n, 5), 10));
$$;
revoke all on function public.fl_top_fits(timestamptz, timestamptz, int) from public, anon, authenticated;
grant execute on function public.fl_top_fits(timestamptz, timestamptz, int) to service_role;

-- ---------------------------------------------------------------- 3. starting a check

insert into public.app_keys (name, value)
values ('moderate', jsonb_build_object(
  'key', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  'url', 'https://iurehfludtufjugnqptm.supabase.co/functions/v1/ai'))
on conflict (name) do nothing;

-- Asks the `ai` function to check one fit now. Never fails the caller: if pg_net is missing or the
-- call can't be queued, the cron job picks the fit up instead.
create or replace function public.fl_moderate_call(pid text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare k jsonb;
begin
  select value into k from app_keys where name = 'moderate';
  if k is null then return; end if;
  perform net.http_post(
    url := k->>'url',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-moderate-key', k->>'key'),
    body := jsonb_build_object('action', 'moderate', 'postId', pid));
exception when others then
  null;
end $$;

-- What a check looks at: the photo and the caption.
create or replace function public.fl_post_hash(d jsonb) returns text
language sql immutable as $$ select md5(coalesce(d->>'img', '') || '|' || coalesce(d->>'caption', '')) $$;

create or replace function public.fl_on_post_moderate() returns trigger
language plpgsql security definer set search_path = public as $$
declare m moderation; h text := fl_post_hash(new.data); now_call boolean;
begin
  if new.audience = 'private' then return new; end if;
  select * into m from moderation where post_id = new.id;
  if not found then
    insert into moderation (post_id, owner, status, want_at) values (new.id, new.owner, 'pending', now())
      on conflict (post_id) do nothing;
    perform fl_moderate_call(new.id);
    return new;
  end if;
  if m.checked_hash is not distinct from h or m.status = 'removed' then return new; end if;
  -- Something changed since the last check. A new photo, or a fit that was just shared, is checked
  -- right away; a caption being typed waits for the cron job so each keystroke isn't a check.
  now_call := m.want_at is null and (tg_op = 'INSERT'
    or new.data->>'img' is distinct from old.data->>'img'
    or old.audience = 'private');
  update moderation set want_at = now(), tries = 0, updated_at = now(),
    status = case when status = 'error' then 'pending' else status end
    where post_id = new.id;
  if now_call then perform fl_moderate_call(new.id); end if;
  return new;
end $$;
drop trigger if exists fl_on_post_moderate on public.posts;
create trigger fl_on_post_moderate after insert or update of data on public.posts
  for each row execute function public.fl_on_post_moderate();

-- The cron job: every minute, fits still waiting for a check (at most 20 at a time). After 4 tries a
-- fit is marked 'error': it stays visible and shows up in the back office.
create or replace function public.fl_moderate_sweep() returns int
language plpgsql volatile security definer set search_path = public as $$
declare r record; n int := 0;
begin
  update moderation set status = case when status = 'pending' then 'error' else status end,
    want_at = null, note = coalesce(note, 'The automatic check failed 4 times.'), updated_at = now()
    where want_at is not null and tries >= 4;
  for r in select post_id from moderation
    where want_at is not null and want_at < now() - interval '20 seconds'
      and (last_try is null or last_try < now() - interval '50 seconds')
    order by want_at limit 20 loop
    perform fl_moderate_call(r.post_id);
    n := n + 1;
  end loop;
  return n;
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'fl-moderate') then perform cron.unschedule('fl-moderate'); end if;
    perform cron.schedule('fl-moderate', '* * * * *', 'select public.fl_moderate_sweep()');
  end if;
end $$;

-- Fits already shared before this migration get checked too, a few at a time by the cron job.
insert into public.moderation (post_id, owner, status, want_at)
select p.id, p.owner, 'pending', now() from public.posts p where p.audience <> 'private'
on conflict (post_id) do nothing;

-- For the `ai` function: counts one check for this person today and says whether it's allowed.
create or replace function public.fl_moderate_take(uid uuid, daily_limit int default 100) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  insert into moderation_usage (user_id, day, n) values (uid, current_date, 1)
    on conflict (user_id, day) do update set n = moderation_usage.n + 1 returning moderation_usage.n into n;
  delete from moderation_usage where day < current_date - 7;
  return n <= daily_limit;
end $$;

-- ---------------------------------------------------------------- 4. reports

-- The report button. Reporting the same fit again just updates the reason.
-- Three people reporting a fit flag it until an admin looks.
create or replace function public.fl_report(pid text, why text, extra text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare me uuid := auth.uid(); n int; recent int;
begin
  if me is null or not fl_approved() then raise exception 'sign in first' using errcode = '42501'; end if;
  if not fl_can_view_post(pid) or fl_owns_post(pid) then raise exception 'not found' using errcode = 'P0002'; end if;
  select count(*) into recent from reports where reporter = me and created_at > now() - interval '1 day';
  if recent >= 30 then raise exception 'too many reports today' using errcode = 'PT429'; end if;
  insert into reports (post_id, reporter, reason, note) values (pid, me, why, nullif(left(trim(coalesce(extra, '')), 300), ''))
    on conflict (post_id, reporter) do update set reason = excluded.reason, note = excluded.note, status = 'open', created_at = now();
  select count(*) into n from reports where post_id = pid and status = 'open';
  if n >= 3 then
    insert into moderation (post_id, owner, status, category, reason, source)
      select p.id, p.owner, 'flagged', 'reports', 'Hidden while we review reports', 'reports' from posts p where p.id = pid
    on conflict (post_id) do update set status = 'flagged', category = 'reports', reason = 'Hidden while we review reports',
      source = 'reports', updated_at = now()
      where moderation.status in ('pending', 'ok', 'error');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- The owner's "Ask for a review" on a flagged fit.
create or replace function public.fl_ask_review(pid text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  update moderation set appeal_at = now(), updated_at = now()
    where post_id = pid and owner = auth.uid() and status in ('flagged', 'removed') and appeal_at is null;
  return jsonb_build_object('ok', found);
end $$;

-- ---------------------------------------------------------------- 5. back office

-- Everything that needs a look: flagged, removed, failed checks, and fits with open reports.
create or replace function public.fl_admin_moderation() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by x->>'sort' desc) from (
    select jsonb_build_object(
      'post_id', p.id, 'owner', p.owner, 'img', p.data->>'img', 'caption', p.data->>'caption', 'audience', p.audience,
      'posted_at', p.created_at, 'handle', pr.handle, 'name', pr.data->>'name',
      'status', coalesce(m.status, 'ok'), 'category', m.category, 'reason', m.reason, 'note', m.note, 'source', m.source,
      'checked_at', m.checked_at, 'appeal_at', m.appeal_at, 'reviewed_at', m.reviewed_at,
      'reports', (select coalesce(jsonb_agg(jsonb_build_object('reason', r.reason, 'note', r.note, 'at', r.created_at,
                    'by', (select handle from profiles where id = r.reporter)) order by r.created_at desc), '[]'::jsonb)
                  from reports r where r.post_id = p.id and r.status = 'open'),
      'open', coalesce(m.status, 'ok') in ('flagged', 'error') or exists (select 1 from reports r where r.post_id = p.id and r.status = 'open'),
      'sort', greatest(coalesce(m.appeal_at, m.updated_at, p.created_at),
                       coalesce((select max(created_at) from reports r where r.post_id = p.id), p.created_at))) as x
    from posts p
    join profiles pr on pr.id = p.owner
    left join moderation m on m.post_id = p.id
    where (m.status is not null and m.status <> 'ok') or exists (select 1 from reports r where r.post_id = p.id)
    limit 500) q), '[]'::jsonb);
end $$;

-- decision: 'allow' (back to normal, open reports closed) or 'remove' (hidden from everyone else).
create or replace function public.fl_admin_moderate(pid text, decision text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p posts;
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  if decision not in ('allow', 'remove') then raise exception 'decision must be allow or remove' using errcode = '22023'; end if;
  select * into p from posts where id = pid;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  insert into moderation (post_id, owner, status) values (p.id, p.owner, 'ok') on conflict (post_id) do nothing;
  update moderation set
    status = case decision when 'allow' then 'ok' else 'removed' end,
    reason = case decision when 'allow' then null else coalesce(reason, 'Removed for breaking the community rules') end,
    source = 'admin', checked_hash = fl_post_hash(p.data), want_at = null, appeal_at = null,
    reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
    where post_id = pid;
  update reports set status = 'closed' where post_id = pid and status = 'open';
  return jsonb_build_object('ok', true, 'status', case decision when 'allow' then 'ok' else 'removed' end);
end $$;

-- ---------------------------------------------------------------- 6. who can run what

do $$ declare f text; begin
  foreach f in array array['fl_report(text, text, text)', 'fl_ask_review(text)', 'fl_admin_moderation()', 'fl_admin_moderate(text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['fl_moderate_call(text)', 'fl_moderate_sweep()', 'fl_on_post_moderate()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  revoke all on function public.fl_moderate_take(uuid, int) from public, anon, authenticated;
  grant execute on function public.fl_moderate_take(uuid, int) to service_role;
  revoke all on function public.fl_can_view_post(text) from public, anon;
  grant execute on function public.fl_can_view_post(text) to authenticated;
  revoke all on function public.fl_can_view_photo(text) from public, anon;
  grant execute on function public.fl_can_view_photo(text) to authenticated;
end $$;
