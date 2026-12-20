-- Friday Looks: profile photos and invite rewards.
-- Run after 20261226000000_import_invites.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- 1. Profile photos. A profile can point at a photo in the private `photos` bucket (profiles.data.avatar).
--    Anyone signed in can see it, like the rest of a profile. Without one the app shows the first
--    letter of the name on a color.
-- 2. Invite rewards. When someone joins from your invite link and posts their first fit, you both get
--    a week of free Pro. The rules:
--    - It only counts for a new account (made in the last 3 days when the link is opened), and only
--      once they post their first fit (not an old photo imported from the camera roll). This stops
--      throwaway accounts.
--    - Each person can get the "I was invited" week once (one referral row per invitee).
--    - The person who invites earns at most 4 weeks in total (4 friends). Friends after that still
--      get their own week.
--    - Weeks stack: a new week starts where the last one ends.
--    - Someone already paying (or on a Stripe trial) keeps the weeks saved (reward_banked_days);
--      the `pro` function starts them when the paid plan ends.
--    - Reward weeks never touch the Stripe free trial (trial_used stays as it is).

-- ---------------------------------------------------------------- profile photos

create index if not exists profiles_avatar_idx on public.profiles ((data->>'avatar')) where data ? 'avatar';

-- Same rule as before, plus profile photos (readable by anyone signed in).
create or replace function public.fl_can_view_photo(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(path, '/', 1) = auth.uid()::text
    or exists (select 1 from posts p where p.img = 'sb:' || path and fl_can_view_post(p.id))
    or exists (select 1 from items i where i.data->>'photo' = 'sb:' || path and fl_can_view_item(i.id))
    or exists (select 1 from profiles pr where pr.data ? 'avatar' and pr.data->>'avatar' = 'sb:' || path
               and pr.id::text = split_part(path, '/', 1) and not fl_blocked(auth.uid(), pr.id));
$$;

-- ---------------------------------------------------------------- invite rewards

alter table public.subscriptions add column if not exists reward_until timestamptz;            -- free Pro from invites runs until
alter table public.subscriptions add column if not exists reward_banked_days int not null default 0; -- saved while paying

create table if not exists public.referrals (
  invitee uuid primary key references auth.users (id) on delete cascade, -- one per person
  inviter uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending', -- pending (no fit yet) | rewarded (both got a week) | capped (only the invitee did)
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  constraint referrals_status_ok check (status in ('pending', 'rewarded', 'capped')),
  constraint referrals_not_self check (invitee <> inviter)
);
create index if not exists referrals_inviter_idx on public.referrals (inviter);
alter table public.referrals enable row level security;
revoke all on public.referrals from anon, authenticated;

-- Adds free Pro days to someone. Paying people keep them for later.
create or replace function public.fl_add_reward(uid uuid, days int) returns void
language plpgsql volatile security definer set search_path = public as $$
declare s subscriptions;
begin
  insert into subscriptions (user_id) values (uid) on conflict (user_id) do nothing;
  select * into s from subscriptions where user_id = uid for update;
  if s.comped then return; end if; -- already free forever
  if s.status in ('active', 'trialing', 'past_due') then
    update subscriptions set reward_banked_days = reward_banked_days + days, updated_at = now() where user_id = uid;
  else
    update subscriptions set reward_until = greatest(coalesce(reward_until, now()), now()) + make_interval(days => days), updated_at = now()
      where user_id = uid;
  end if;
end $$;
revoke all on function public.fl_add_reward(uuid, int) from public, anon, authenticated;

-- The invitee's first fit: both get a week (the inviter only while under 4 weeks earned).
create or replace function public.fl_referral_on_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare r referrals; earned int;
begin
  if new.data ? 'importId' then return new; end if; -- old camera roll photos don't count
  select * into r from referrals where invitee = new.owner and status = 'pending' for update;
  if not found then return new; end if;
  perform fl_add_reward(r.invitee, 7);
  perform fl_notify(r.invitee, 'reward', r.inviter, 'invited you, so you got a free week of Pro for posting your first fit', null);
  select count(*) into earned from referrals where inviter = r.inviter and status = 'rewarded';
  if earned < 4 then
    perform fl_add_reward(r.inviter, 7);
    update referrals set status = 'rewarded', rewarded_at = now() where invitee = r.invitee;
    perform fl_notify(r.inviter, 'reward', r.invitee, 'joined from your invite and posted a fit. You both got a free week of Pro', null);
  else
    update referrals set status = 'capped', rewarded_at = now() where invitee = r.invitee;
  end if;
  return new;
end $$;
drop trigger if exists fl_referral_on_post on public.posts;
create trigger fl_referral_on_post after insert on public.posts for each row execute function public.fl_referral_on_post();

-- The sign-up screen can say "join and get a free week of Pro".
create or replace function public.fl_invite_preview(c text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', p.data->>'name', 'handle', p.handle, 'color', p.data->>'color', 'reward', true)
  from invites i join profiles p on p.id = i.owner where i.code = c;
$$;

-- Same as before, and a brand new account opening the link becomes a pending referral.
create or replace function public.fl_use_invite(c text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare me uuid := auth.uid(); o uuid; f record; fid text; now_s text; fresh boolean; had boolean;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select owner into o from invites where code = c;
  if o is null then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if o = me then return jsonb_build_object('ok', false, 'why', 'self', 'friend', o); end if;
  select * into f from friendships where least(a, b) = least(me, o) and greatest(a, b) = greatest(me, o);
  had := found;
  if had and f.status = 'blocked' then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
  select u.created_at > now() - interval '3 days' and not exists (select 1 from posts p where p.owner = me and not p.data ? 'importId')
    into fresh from auth.users u where u.id = me;
  if coalesce(fresh, false) then
    insert into referrals (invitee, inviter) values (me, o) on conflict (invitee) do nothing;
  end if;
  if had and f.status = 'accepted' then return jsonb_build_object('ok', true, 'friend', o, 'already', true); end if;
  if had then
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
revoke all on function public.fl_use_invite(text) from public, anon;
grant execute on function public.fl_use_invite(text) to authenticated;
