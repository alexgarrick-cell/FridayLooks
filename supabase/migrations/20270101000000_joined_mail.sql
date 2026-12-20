-- Friday Looks: "You're on the list" email for the homepage waiting list.
-- Run in the SQL editor (New query > paste > Run). Running it again is safe.
--
-- The `mail` Edge Function calls this right after someone joins. It returns true once per email,
-- and only within 15 minutes of joining, so the public "joined" action can't be used to send mail
-- to anyone who didn't just sign up, or to send it twice.

create or replace function public.fl_mark_joined_mail(e text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  update signups set data = data || jsonb_build_object('joined_mail_at', now())
   where form = 'waitlist' and lower(email) = lower(trim(e))
     and created_at > now() - interval '15 minutes'
     and not (data ? 'joined_mail_at');
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.fl_mark_joined_mail(text) from public, anon, authenticated;
grant execute on function public.fl_mark_joined_mail(text) to service_role;
