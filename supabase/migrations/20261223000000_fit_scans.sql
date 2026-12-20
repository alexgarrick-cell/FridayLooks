-- Friday Looks: background fit scans.
-- Run after 20261220000000_pro.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- When you post a fit, the app asks the `ai` function to find the clothes in it. If you close the
-- app before the answer comes back, the function still finishes and keeps the answer here. Next
-- time the app opens it asks again for the same fit and gets the saved answer, without the scan
-- counting a second time. Only the `ai` function (service role) reads or writes this table.

create table if not exists public.fit_scans (
  user_id uuid not null references auth.users (id) on delete cascade,
  post_id text not null,
  status text not null default 'working' check (status in ('working', 'done')),
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
alter table public.fit_scans enable row level security;
revoke all on public.fit_scans from anon, authenticated;

-- A deleted fit takes its saved scan with it.
create or replace function public.fl_on_post_delete_scan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from fit_scans where user_id = old.owner and post_id = old.id;
  return old;
end $$;
drop trigger if exists fl_on_post_delete_scan on public.posts;
create trigger fl_on_post_delete_scan after delete on public.posts for each row execute function public.fl_on_post_delete_scan();
