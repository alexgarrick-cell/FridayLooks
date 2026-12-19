-- Friday Looks: let the back office (admin.html) read real waitlist signups and brand leads.
-- Run after 20261223000000_fit_scans.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- The `signups` table stays write-only for visitors. Only people listed in `admins` can read it,
-- and only through the functions below. Make yourself an admin once, after signing up in the app:
--
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'you@example.com'
--   on conflict do nothing;

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

-- Where a lead stands (New, Contacted, In talks, Won, Not a fit). Waitlist rows keep 'new'.
alter table public.signups add column if not exists status text not null default 'new';
alter table public.signups drop constraint if exists signups_status_ok;
alter table public.signups add constraint signups_status_ok check (status in ('new', 'contacted', 'talks', 'won', 'lost'));

-- One waitlist row per email. Joining twice is answered as a success by the site.
delete from public.signups a using public.signups b
  where a.form = 'waitlist' and b.form = 'waitlist' and lower(a.email) = lower(b.email) and a.id > b.id;
create unique index if not exists signups_waitlist_email on public.signups (lower(email)) where form = 'waitlist';

create or replace function public.fl_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

create or replace function public.fl_admin_signups()
returns table (id bigint, form text, email text, data jsonb, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  return query select s.id, s.form, s.email, s.data, s.status, s.created_at from signups s order by s.created_at desc limit 10000;
end $$;

create or replace function public.fl_admin_set_status(signup_id bigint, new_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  update signups set status = new_status where id = signup_id;
end $$;

revoke all on function public.fl_is_admin() from public, anon;
revoke all on function public.fl_admin_signups() from public, anon;
revoke all on function public.fl_admin_set_status(bigint, text) from public, anon;
grant execute on function public.fl_is_admin() to authenticated;
grant execute on function public.fl_admin_signups() to authenticated;
grant execute on function public.fl_admin_set_status(bigint, text) to authenticated;
