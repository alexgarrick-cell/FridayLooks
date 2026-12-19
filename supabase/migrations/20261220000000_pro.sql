-- Friday Looks Pro: payments (Stripe), daily scan limits and morning push reminders.
-- Run after 20261219000000_fridaylooks.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- Nothing here can be written from the browser. The `pro` and `ai` Edge Functions write
-- these tables with the service role, after checking who is signed in or, for payments,
-- that the message really came from Stripe.

-- ---------------------------------------------------------------- subscriptions

-- One row per person who has ever started a checkout. Stripe is the source of truth;
-- the `pro` function copies the subscription here whenever Stripe reports a change.
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  customer_id text unique,          -- Stripe customer (cus_...)
  subscription_id text,             -- latest Stripe subscription (sub_...)
  status text not null default 'none', -- Stripe status: trialing, active, past_due, canceled, unpaid, incomplete...
  plan text,                        -- month | year
  period_end timestamptz,           -- renews (or ends) at
  trial_end timestamptz,
  cancel_at_period_end boolean not null default false,
  trial_used boolean not null default false, -- one free trial per person
  comped boolean not null default false,     -- Pro for free, set by hand in the Table Editor
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
drop policy if exists fl_read on public.subscriptions;
create policy fl_read on public.subscriptions for select to authenticated using (user_id = auth.uid());
revoke all on public.subscriptions from anon;
revoke insert, update, delete on public.subscriptions from authenticated;

-- ---------------------------------------------------------------- AI usage

-- Fit scans (AI clothing detection) are counted on their own: the free plan gets a few a day.
alter table public.ai_usage add column if not exists scans int not null default 0;

-- Counts one AI call for a person if they are under their limits. Returns
-- {ok, why: 'daily' | 'scans' | null, calls, scans} with the counts before this call.
-- scan_limit null means unlimited scans. Only the Edge Functions (service role) call it.
create or replace function public.fl_ai_use(uid uuid, is_scan boolean, daily_limit int, scan_limit int)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare n int := 0; s int := 0;
begin
  select calls, scans into n, s from ai_usage where user_id = uid and day = current_date for update;
  n := coalesce(n, 0); s := coalesce(s, 0);
  if n >= daily_limit then return jsonb_build_object('ok', false, 'why', 'daily', 'calls', n, 'scans', s); end if;
  if is_scan and scan_limit is not null and s >= scan_limit then
    return jsonb_build_object('ok', false, 'why', 'scans', 'calls', n, 'scans', s);
  end if;
  insert into ai_usage (user_id, day, calls, scans) values (uid, current_date, 1, case when is_scan then 1 else 0 end)
    on conflict (user_id, day) do update set calls = ai_usage.calls + 1, scans = ai_usage.scans + case when is_scan then 1 else 0 end;
  return jsonb_build_object('ok', true, 'why', null, 'calls', n, 'scans', s);
end $$;
revoke all on function public.fl_ai_use(uuid, boolean, int, int) from public, anon, authenticated;
grant execute on function public.fl_ai_use(uuid, boolean, int, int) to service_role;

-- ---------------------------------------------------------------- push reminders

-- Browsers that agreed to get the morning reminder (Web Push).
create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  keys jsonb not null,              -- {p256dh, auth} from the browser
  tz text not null default 'UTC',   -- the person's time zone, for "8 AM where you are"
  last_sent date,                   -- local date of the last reminder, so it goes once a day
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user_idx on public.push_subs (user_id);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;

-- Keys the server makes for itself (the Web Push signing key). Never readable from the browser.
create table if not exists public.app_keys (
  name text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.app_keys enable row level security;
revoke all on public.app_keys from anon, authenticated;
