-- Friday Looks: notifications to the Friday Looks Discord server.
-- Run after 20270102000000_moderation.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- Each kind of news goes to its own Discord channel through that channel's webhook. The database
-- sends the messages itself (pg_net), the moment something happens, so no function needs redeploying.
--
--   channel      what it gets
--   signups      someone joined the launch email list, or a brand sent the For brands form
--   access       someone made an account and is waiting to get in; their note; people who got in
--                straight away with a friend's invite link
--   moderation   a fit was hidden (by the automatic check or by 3 reports), a new report, an owner
--                asking for a review, a check that failed 4 times
--   fits         a fit shared with Everyone passed its check (text only: no photo leaves the app)
--   stats        every morning at 9 AM Pacific (17:00 UTC): the last 24 hours in numbers
--
-- The Friday Top Fits slides (#top-fits) are separate: the GitHub Action posts them (top-fits.yml).
--
-- Webhook addresses are pasted in the back office (Settings > Discord) and kept in app_keys
-- 'discord', which nobody can read through the API. The back office only learns whether each one is set.
-- Emails are shortened (al•••@gmail.com) so the server never holds anyone's full address.
-- Each channel gets at most 30 messages an hour, so a flood of sign-ups can't spam it.
--
--   fl_discord(channel, title, text, ...)       queue one message (never fails the caller)
--   fl_admin_discord()                           back office: which channels are set
--   fl_admin_discord_set(channel, url)           back office: save or clear (url null) a webhook
--   fl_admin_discord_test(channel)               back office: send a test message
--   fl_discord_daily()                           the 'fl-discord-daily' cron job

create extension if not exists pg_net;

-- ---------------------------------------------------------------- 1. sending

insert into public.app_keys (name, value) values ('discord', '{"hooks": {}}'::jsonb)
on conflict (name) do nothing;

create table if not exists public.discord_sent (
  channel text not null,
  hour timestamptz not null,
  n int not null default 0,
  primary key (channel, hour)
);
alter table public.discord_sent enable row level security;
revoke all on public.discord_sent from anon, authenticated;

create or replace function public.fl_discord_channels() returns text[]
language sql immutable as $$ select array['signups', 'access', 'moderation', 'fits', 'stats'] $$;

-- People's own words go into Discord as plain text: no **bold**, no links, no @everyone.
create or replace function public.fl_discord_plain(t text, n int default 300) returns text
language sql immutable as $$
  select case when t is null or btrim(t) = '' then null else
    regexp_replace(
      case when char_length(btrim(t)) > n then left(btrim(t), n - 1) || '…' else btrim(t) end,
      '([\\*_~`|>\[\]()#@:<-])', '\\\1', 'g') end;
$$;

create or replace function public.fl_discord_mask(email text) returns text
language sql immutable as $$
  select case when email is null or position('@' in email) = 0 then null
    else left(split_part(email, '@', 1), 2) || '•••@' || fl_discord_plain(split_part(email, '@', 2), 80) end;
$$;

-- Who someone is, for a message: "Priya (@priya.fits)".
create or replace function public.fl_discord_who(uid uuid) returns text
language sql stable security definer set search_path = public, auth as $$
  select coalesce(
    (select fl_discord_plain(coalesce(nullif(pr.data->>'name', ''), pr.handle), 60) || ' (@' || fl_discord_plain(pr.handle, 40) || ')'
       from profiles pr where pr.id = uid),
    (select fl_discord_plain(coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), split_part(u.email, '@', 1)), 60)
       from auth.users u where u.id = uid),
    'Someone');
$$;

-- Queues one message to a channel's webhook. Does nothing if the channel has no webhook, or has had
-- 30 messages this hour (the 30th says so). Never raises, so it can't break a sign-up or a post.
create or replace function public.fl_discord(ch text, title text, msg text default null,
  link text default null, color int default 1118481, fields jsonb default null, forced boolean default false)
returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare hook text; sent int; e jsonb; txt text := msg;
begin
  select value->'hooks'->>ch into hook from app_keys where name = 'discord';
  if hook is null then return false; end if;
  if not forced then
    insert into discord_sent as d (channel, hour, n) values (ch, date_trunc('hour', now()), 1)
      on conflict on constraint discord_sent_pkey do update set n = d.n + 1 returning d.n into sent;
    if sent > 30 then return false; end if;
    if sent = 30 then
      txt := coalesce(txt || E'\n\n', '') || '_That''s 30 messages this hour, so this channel is paused until the next hour. The back office has everything._';
    end if;
    if random() < 0.02 then delete from discord_sent where discord_sent.hour < now() - interval '2 days'; end if;
  end if;
  e := jsonb_strip_nulls(jsonb_build_object(
    'title', left(title, 250), 'description', left(txt, 3500), 'url', link, 'color', color,
    'fields', fields, 'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')));
  perform net.http_post(
    url := hook,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('username', 'Friday Looks', 'embeds', jsonb_build_array(e),
                               'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb)));
  return true;
exception when others then
  return false;
end $$;

create or replace function public.fl_discord_admin(page text) returns text
language sql immutable as $$ select 'https://fridaylooks.com/admin.html#' || page $$;

-- ---------------------------------------------------------------- 2. what sends what

-- signups: the launch email list and the For brands form.
create or replace function public.fl_discord_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.form = 'brand' then
    perform fl_discord('signups', 'New brand lead: ' || coalesce(fl_discord_plain(new.data->>'brand', 80), 'a brand'),
      concat_ws(E'\n',
        nullif(concat_ws(' · ', fl_discord_plain(new.data->>'name', 80), fl_discord_mask(new.email)), ''),
        fl_discord_plain(new.data->>'message', 400)),
      fl_discord_admin('leads'), 15105570);
  else
    perform fl_discord('signups', 'New launch email',
      fl_discord_mask(new.email) || E'\n' || (select count(*) from signups where form <> 'brand') || ' on the list now',
      fl_discord_admin('waitlist'), 3066993);
  end if;
  return new;
end $$;
drop trigger if exists fl_discord_on_signup on public.signups;
create trigger fl_discord_on_signup after insert on public.signups for each row execute function public.fl_discord_on_signup();

-- access: new accounts waiting, their notes, and people a friend's link let straight in.
create or replace function public.fl_discord_on_access() returns trigger
language plpgsql security definer set search_path = public, auth as $$
declare em text; waiting int;
begin
  select email into em from auth.users where id = new.user_id;
  select count(*) into waiting from access where status = 'pending';
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform fl_discord('access', fl_discord_who(new.user_id) || ' wants in',
        concat_ws(E'\n', fl_discord_mask(em),
          case when new.invited_by is not null then 'From ' || fl_discord_who(new.invited_by) || '''s invite link' end,
          waiting || ' waiting · approve them in the back office'),
        fl_discord_admin('users'), 3447003);
    elsif new.status = 'approved' and new.invited_by is not null then
      perform fl_discord('access', fl_discord_who(new.user_id) || ' joined',
        concat_ws(E'\n', fl_discord_mask(em), 'Got in straight away with ' || fl_discord_who(new.invited_by) || '''s invite link'),
        fl_discord_admin('users'), 3066993);
    end if;
  elsif new.status = 'pending' and new.note is not null and new.note is distinct from old.note then
    perform fl_discord('access', fl_discord_who(new.user_id) || ' left a note',
      fl_discord_plain(new.note, 500) || E'\n' || waiting || ' waiting',
      fl_discord_admin('users'), 3447003);
  end if;
  return new;
end $$;
drop trigger if exists fl_discord_on_access on public.access;
create trigger fl_discord_on_access after insert or update of note on public.access
  for each row execute function public.fl_discord_on_access();

-- moderation and fits: hidden fits, failed checks, review requests, and public fits that passed.
create or replace function public.fl_discord_on_moderation() returns trigger
language plpgsql security definer set search_path = public as $$
declare p posts; was text := case when tg_op = 'UPDATE' then old.status end; cap text;
begin
  select * into p from posts where id = new.post_id;
  if not found then return new; end if;
  cap := fl_discord_plain(p.data->>'caption', 200);
  if new.status = 'flagged' and was is distinct from 'flagged' then
    perform fl_discord('moderation', 'Fit hidden: ' || coalesce(fl_discord_plain(new.reason, 100), 'flagged'),
      concat_ws(E'\n', 'By ' || fl_discord_who(p.owner) || ' · ' || case p.audience when 'public' then 'Everyone' else 'Friends' end,
        case new.source when 'reports' then 'Hidden by 3 reports' when 'ai' then 'Hidden by the automatic check' end,
        case when new.note is not null then 'Why: ' || fl_discord_plain(new.note, 300) end,
        case when cap is not null then 'Caption: ' || cap end,
        'Allow or remove it in the back office'),
      fl_discord_admin('moderation'), 15158332);
  elsif new.status = 'error' and was is distinct from 'error' then
    perform fl_discord('moderation', 'Automatic check failed',
      'A fit by ' || fl_discord_who(p.owner) || ' couldn''t be checked after 4 tries. It stays visible until you look.',
      fl_discord_admin('moderation'), 15105570);
  elsif new.status = 'ok' and was in ('pending', 'error') and p.audience = 'public' then
    perform fl_discord('fits', fl_discord_who(p.owner) || ' shared a fit',
      coalesce(cap, '_No caption_'), null, 15277667);
  end if;
  if tg_op = 'UPDATE' and new.appeal_at is not null and old.appeal_at is null then
    perform fl_discord('moderation', fl_discord_who(p.owner) || ' asked for a review',
      'Their fit was ' || case new.status when 'removed' then 'removed' else 'hidden' end
        || coalesce(' (' || fl_discord_plain(new.reason, 100) || ')', '') || '. Have a look in the back office.',
      fl_discord_admin('moderation'), 15105570);
  end if;
  return new;
end $$;
drop trigger if exists fl_discord_on_moderation on public.moderation;
create trigger fl_discord_on_moderation after insert or update of status, appeal_at on public.moderation
  for each row execute function public.fl_discord_on_moderation();

-- moderation: every report (one per person per fit; a changed reason counts again).
create or replace function public.fl_discord_on_report() returns trigger
language plpgsql security definer set search_path = public as $$
declare o uuid; n int;
begin
  if new.status <> 'open' then return new; end if;
  select owner into o from posts where id = new.post_id;
  select count(*) into n from reports where post_id = new.post_id and status = 'open';
  perform fl_discord('moderation', 'Report: ' || case new.reason
      when 'nudity' then 'nudity or sexual content' when 'minor' then 'involves a minor' when 'harassment' then 'harassment'
      when 'hate' then 'hate' when 'violence' then 'violence' when 'self_harm' then 'self-harm' when 'spam' then 'spam'
      when 'ip' then 'stolen photo or brand' else 'other' end,
    concat_ws(E'\n', 'A fit by ' || fl_discord_who(o) || ', reported by ' || fl_discord_who(new.reporter),
      case when new.note is not null then '"' || fl_discord_plain(new.note, 300) || '"' end,
      n || ' open report' || case when n = 1 then '' else 's' end || case when n >= 3 then ' · hidden until you decide' else '' end),
    fl_discord_admin('moderation'), case when new.reason = 'minor' then 15158332 else 15105570 end);
  return new;
end $$;
drop trigger if exists fl_discord_on_report on public.reports;
create trigger fl_discord_on_report after insert or update of reason, status on public.reports
  for each row execute function public.fl_discord_on_report();

-- stats: the last 24 hours, every morning.
create or replace function public.fl_discord_daily() returns boolean
language plpgsql volatile security definer set search_path = public, auth as $$
declare since timestamptz := now() - interval '24 hours'; f jsonb;
  users_all int; users_new int; waiting int; fits int; shared int; likes int; comments_n int;
  emails int; emails_all int; leads int; reps int; open_mod int; ai int; pro int;
begin
  select count(*), count(*) filter (where created_at >= since) into users_all, users_new from auth.users;
  select count(*) into waiting from access where status = 'pending';
  select count(*), count(*) filter (where audience <> 'private') into fits, shared from posts where created_at >= since;
  select count(*) into likes from reactions where created_at >= since;
  select count(*) into comments_n from comments where created_at >= since;
  select count(*) filter (where form <> 'brand' and created_at >= since), count(*) filter (where form <> 'brand'),
         count(*) filter (where form = 'brand' and created_at >= since)
    into emails, emails_all, leads from signups;
  select count(*) into reps from reports where created_at >= since;
  select count(*) into open_mod from moderation where status in ('flagged', 'error');
  select coalesce(sum(calls), 0) into ai from ai_usage where day >= (since at time zone 'utc')::date;
  select count(*) into pro from subscriptions where comped or status in ('active', 'trialing');
  f := jsonb_build_array(
    jsonb_build_object('name', 'New accounts', 'value', users_new || ' (' || users_all || ' total)', 'inline', true),
    jsonb_build_object('name', 'Waiting to get in', 'value', waiting::text, 'inline', true),
    jsonb_build_object('name', 'Pro', 'value', pro::text, 'inline', true),
    jsonb_build_object('name', 'Fits posted', 'value', fits || ' (' || shared || ' shared)', 'inline', true),
    jsonb_build_object('name', 'Likes', 'value', likes::text, 'inline', true),
    jsonb_build_object('name', 'Comments', 'value', comments_n::text, 'inline', true),
    jsonb_build_object('name', 'Launch emails', 'value', emails || ' (' || emails_all || ' total)', 'inline', true),
    jsonb_build_object('name', 'Brand leads', 'value', leads::text, 'inline', true),
    jsonb_build_object('name', 'AI calls', 'value', ai::text, 'inline', true),
    jsonb_build_object('name', 'Reports', 'value', reps::text, 'inline', true),
    jsonb_build_object('name', 'Waiting for moderation', 'value', open_mod::text, 'inline', true));
  return fl_discord('stats', 'The last 24 hours', null, fl_discord_admin('overview'), 1118481, f, true);
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'fl-discord-daily') then perform cron.unschedule('fl-discord-daily'); end if;
    perform cron.schedule('fl-discord-daily', '0 17 * * *', 'select public.fl_discord_daily()');
  end if;
end $$;

-- ---------------------------------------------------------------- 3. back office

create or replace function public.fl_admin_discord() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare h jsonb;
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  select coalesce(value->'hooks', '{}'::jsonb) into h from app_keys where name = 'discord';
  return (select jsonb_object_agg(c, h ? c) from unnest(fl_discord_channels()) c);
end $$;

-- url null or '' clears the channel. Only Discord webhook addresses are accepted.
create or replace function public.fl_admin_discord_set(channel text, url text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare u text := nullif(btrim(coalesce(url, '')), '');
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  if not channel = any (fl_discord_channels()) then raise exception 'unknown channel' using errcode = '22023'; end if;
  if u is not null and u !~ '^https://(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)/api/webhooks/[0-9]{5,30}/[A-Za-z0-9_-]{20,120}$' then
    raise exception 'That isn''t a Discord webhook address. In Discord: channel settings > Integrations > Webhooks > Copy Webhook URL.' using errcode = '22023';
  end if;
  insert into app_keys (name, value) values ('discord', '{"hooks": {}}'::jsonb) on conflict (name) do nothing;
  update app_keys set value = jsonb_set(value, '{hooks}',
      case when u is null then coalesce(value->'hooks', '{}'::jsonb) - channel
           else coalesce(value->'hooks', '{}'::jsonb) || jsonb_build_object(channel, u) end)
    where name = 'discord';
  if u is not null then
    perform fl_discord(channel, 'Connected', 'Friday Looks will post here. You can change this in the back office, Settings > Discord.',
      fl_discord_admin('settings'), 3066993, null, true);
  end if;
  return fl_admin_discord();
end $$;

create or replace function public.fl_admin_discord_test(channel text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare ok boolean;
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  if channel = 'stats' then ok := fl_discord_daily();
  else ok := fl_discord(channel, 'Test message', 'This is a test from the back office. Real notifications look like this.',
    fl_discord_admin('settings'), 1118481, null, true);
  end if;
  return jsonb_build_object('ok', ok);
end $$;

-- ---------------------------------------------------------------- 4. who can run what

do $$ declare f text; begin
  foreach f in array array['fl_admin_discord()', 'fl_admin_discord_set(text, text)', 'fl_admin_discord_test(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['fl_discord(text, text, text, text, int, jsonb, boolean)', 'fl_discord_daily()', 'fl_discord_who(uuid)',
                           'fl_discord_on_signup()', 'fl_discord_on_access()', 'fl_discord_on_moderation()', 'fl_discord_on_report()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
