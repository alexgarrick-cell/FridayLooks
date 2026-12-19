-- Morning reminders: every 15 minutes, ask the `pro` function to send the reminders that are due.
-- Run once in the SQL Editor after deploying the `pro` function. Safe to run again.
-- (It needs the pg_cron and pg_net extensions, which Supabase includes.)
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('fl-remind') where exists (select 1 from cron.job where jobname = 'fl-remind');
select cron.schedule('fl-remind', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://iurehfludtufjugnqptm.supabase.co/functions/v1/pro',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"action": "remind"}'::jsonb
  )
$$);
