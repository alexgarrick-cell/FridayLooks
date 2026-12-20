-- Friday Looks: new accounts post fits to Everyone by default.
-- Run after 20261227000000_avatars_referrals.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- Before this, new accounts started on "Just me", so a new person's first fits were hidden from
-- their friends unless they changed it. Now new accounts start on Everyone (public); Friends only
-- and Just me are still a tap away in Settings, the camera and on each fit.
-- Existing accounts and fits keep the setting they have.

-- New account: create a profile and private state.
create or replace function public.fl_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  nm text := coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1));
  base text := lower(regexp_replace(coalesce(nullif(new.raw_user_meta_data->>'handle', ''), split_part(new.email, '@', 1)), '[^a-zA-Z0-9._]', '', 'g'));
  h text;
  colors text[] := array['#F2CC6B','#BFD7EA','#E8C4B8','#D9CFF2','#CFE3C8','#F2DDB0','#F5C8D5','#C9D4D9'];
begin
  base := left(base, 16);
  if char_length(base) < 3 then base := base || 'fit'; end if;
  h := base;
  while exists (select 1 from profiles where handle = h) loop
    h := left(base, 16) || (floor(random() * 9000) + 1000)::int;
  end loop;
  insert into profiles (id, data) values (new.id, jsonb_build_object(
    'id', new.id, 'name', left(nm, 30), 'handle', h, 'bio', '',
    'color', colors[1 + floor(random() * 8)::int],
    'defaultAudience', 'public', 'shareWear', false, 'shareOwned', false,
    'showFriends', true, 'allowRequests', true, 'reminderOn', false, 'reminderTime', '08:00',
    'aiSuggest', true, 'productLookup', true, 'onboarded', false))
  on conflict (id) do nothing;
  insert into private_state (id, data) values (new.id, '{}'::jsonb) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists fl_new_user on auth.users;
create trigger fl_new_user after insert on auth.users for each row execute function public.fl_new_user();
