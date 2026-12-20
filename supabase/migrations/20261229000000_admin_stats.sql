-- Friday Looks: user accounts and app stats for the back office (admin.html).
-- Run after 20261228000000_default_friends.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- One function, readable only by people in `admins`. It returns every account (email, when it was
-- made, last sign-in, how they sign in, closet size, fits, friends, Pro) plus daily counts for the
-- last 90 days. Nothing here changes data.

create or replace function public.fl_admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare
  since date := current_date - 89;
  out jsonb;
begin
  if not fl_is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;

  with
  it as (select owner, count(*) n, max(updated_at) last from items group by owner),
  po as (select owner, count(*) n, max(updated_at) last,
                count(*) filter (where audience = 'public') pub,
                count(*) filter (where audience = 'friends') fr,
                count(*) filter (where audience = 'private') priv
           from posts group by owner),
  fr as (select u, count(*) n from (select a u from friendships where status = 'accepted'
                                     union all select b from friendships where status = 'accepted') x group by u),
  ai as (select user_id, sum(calls) calls, sum(scans) scans, max(day) last from ai_usage
           where day >= current_date - 29 group by user_id),
  ps as (select id, updated_at last from private_state),
  us as (
    select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null confirmed,
           coalesce((select jsonb_agg(distinct i.provider) from auth.identities i where i.user_id = u.id), '[]'::jsonb) providers,
           p.handle, p.data->>'name' as name,
           coalesce(it.n, 0) items, coalesce(po.n, 0) posts, coalesce(fr.n, 0) friends,
           coalesce(ai.calls, 0) ai_calls_30d, coalesce(ai.scans, 0) scans_30d,
           s.status sub_status, s.plan sub_plan, coalesce(s.comped, false) comped,
           (s.reward_until is not null and s.reward_until > now()) reward,
           (select pi.handle from referrals r join profiles pi on pi.id = r.inviter where r.invitee = u.id) invited_by,
           greatest(u.last_sign_in_at, it.last, po.last, ps.last, ai.last::timestamptz) last_active,
           exists (select 1 from admins a where a.user_id = u.id) is_admin
      from auth.users u
      left join profiles p on p.id = u.id
      left join it on it.owner = u.id
      left join po on po.owner = u.id
      left join fr on fr.u = u.id
      left join ai on ai.user_id = u.id
      left join ps on ps.id = u.id
      left join subscriptions s on s.user_id = u.id
  ),
  days as (select generate_series(since, current_date, interval '1 day')::date d)
  select jsonb_build_object(
    'generated_at', now(),
    'users', coalesce((select jsonb_agg(to_jsonb(us) order by us.created_at desc) from (select * from us order by created_at desc limit 5000) us), '[]'::jsonb),
    'totals', jsonb_build_object(
      'users', (select count(*) from auth.users),
      'items', (select count(*) from items),
      'posts', (select count(*) from posts),
      'posts_public', (select count(*) from posts where audience = 'public'),
      'posts_friends', (select count(*) from posts where audience = 'friends'),
      'posts_private', (select count(*) from posts where audience = 'private'),
      'tags', (select count(*) from tags),
      'reactions', (select count(*) from reactions),
      'comments', (select count(*) from comments),
      'friendships', (select count(*) from friendships where status = 'accepted'),
      'friend_requests', (select count(*) from friendships where status = 'pending'),
      'invites_used', (select coalesce(sum(uses), 0) from invites),
      'referrals', (select count(*) from referrals),
      'referrals_rewarded', (select count(*) from referrals where status <> 'pending'),
      'push_devices', (select count(*) from push_subs),
      'ai_calls_today', (select coalesce(sum(calls), 0) from ai_usage where day = current_date),
      'ai_calls_30d', (select coalesce(sum(calls), 0) from ai_usage where day >= current_date - 29),
      'scans_30d', (select coalesce(sum(scans), 0) from ai_usage where day >= current_date - 29),
      'subs', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from subscriptions group by status) x), '{}'::jsonb),
      'subs_year', (select count(*) from subscriptions where status in ('active', 'trialing', 'past_due') and plan = 'year'),
      'subs_month', (select count(*) from subscriptions where status in ('active', 'trialing', 'past_due') and plan = 'month'),
      'comped', (select count(*) from subscriptions where comped)
    ),
    'daily', (select jsonb_agg(jsonb_build_object(
        'd', d,
        'users', (select count(*) from auth.users where created_at::date = d),
        'posts', (select count(*) from posts where created_at::date = d),
        'items', (select count(*) from items where created_at::date = d),
        'reactions', (select count(*) from reactions where created_at::date = d),
        'comments', (select count(*) from comments where created_at::date = d),
        'ai', (select coalesce(sum(calls), 0) from ai_usage where day = d),
        'active', (select count(distinct x.o) from (
            select owner o from posts where updated_at::date = d
            union select owner from items where updated_at::date = d
            union select user_id from ai_usage where day = d) x)
      ) order by d) from days)
  ) into out;
  return out;
end $$;

revoke all on function public.fl_admin_stats() from public, anon;
grant execute on function public.fl_admin_stats() to authenticated;
