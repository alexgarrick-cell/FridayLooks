-- Friday Looks database: accounts, fits, closet, friends, and the AI usage cap.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- It is safe to run more than once.
--
-- Every table keeps the app's own record shape in a jsonb column called data,
-- plus a few generated columns that the privacy rules (row level security) use.
-- The rules below are what keep private fits private: the browser can only
-- read and change what these policies allow.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  handle text generated always as (lower(data->>'handle')) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_id_matches check (data->>'id' = id::text),
  constraint profiles_handle_ok check (handle ~ '^[a-z0-9._]{3,20}$')
);
create unique index if not exists profiles_handle_key on public.profiles (handle);

-- Things only the owner ever sees: saved fits, inspiration, hidden ads, plan, weather spot.
create table if not exists public.private_state (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.friendships (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  a uuid generated always as ((data->>'a')::uuid) stored,
  b uuid generated always as ((data->>'b')::uuid) stored,
  status text generated always as (data->>'status') stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_status_ok check (status in ('pending', 'accepted', 'blocked')),
  constraint friendships_not_self check (a <> b)
);
create unique index if not exists friendships_pair_key on public.friendships (least(a, b), greatest(a, b));
create index if not exists friendships_b_idx on public.friendships (b);

create table if not exists public.items (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  share text generated always as (coalesce(data->>'share', 'audience')) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint items_owner_matches check (data->>'ownerId' = owner::text)
);
create index if not exists items_owner_idx on public.items (owner);

create table if not exists public.posts (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  audience text generated always as (data->>'audience') stored,
  img text generated always as (data->>'img') stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint posts_owner_matches check (data->>'authorId' = owner::text),
  constraint posts_audience_ok check (audience in ('private', 'friends', 'public'))
);
create index if not exists posts_owner_idx on public.posts (owner);
create index if not exists posts_img_idx on public.posts (img);

create table if not exists public.tags (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  post_id text generated always as (data->>'postId') stored,
  item_id text generated always as (data->>'itemId') stored,
  vis text generated always as (coalesce(data->>'vis', 'audience')) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tags_post_idx on public.tags (post_id);
create index if not exists tags_item_idx on public.tags (item_id);

create table if not exists public.reactions (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  post_id text generated always as (data->>'postId') stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reactions_owner_matches check (data->>'userId' = owner::text)
);
create index if not exists reactions_post_idx on public.reactions (post_id);

create table if not exists public.comments (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  post_id text generated always as (data->>'postId') stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint comments_owner_matches check (data->>'userId' = owner::text),
  constraint comments_length check (char_length(data->>'text') between 1 and 200)
);
create index if not exists comments_post_idx on public.comments (post_id);

-- owner is the person the notification is for.
create table if not exists public.notifications (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notifications_owner_idx on public.notifications (owner);

-- AI suggestions waiting for the owner to confirm or dismiss.
create table if not exists public.suggestions (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists suggestions_owner_idx on public.suggestions (owner);

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  calls int not null default 0,
  primary key (user_id, day)
);

-- Homepage waitlist and brand inquiries. Anyone can add a row; nobody can read them
-- through the API (read them in the Supabase Table Editor).
create table if not exists public.signups (
  id bigint generated always as identity primary key,
  form text not null default 'waitlist',
  email text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint signups_email_ok check (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$' and char_length(email) <= 200),
  constraint signups_form_ok check (form in ('waitlist', 'waitlist-bottom', 'brand')),
  constraint signups_data_small check (pg_column_size(data) < 4000)
);

-- ---------------------------------------------------------------- helpers
-- security definer so the policies can look across tables without recursion.

create or replace function public.fl_are_friends(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friendships f
    where f.status = 'accepted' and ((f.a = x and f.b = y) or (f.a = y and f.b = x)));
$$;

create or replace function public.fl_blocked(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friendships f
    where f.status = 'blocked' and ((f.a = x and f.b = y) or (f.a = y and f.b = x)));
$$;

create or replace function public.fl_can_view_post(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from posts p where p.id = pid and (
    p.owner = auth.uid()
    or (not fl_blocked(auth.uid(), p.owner) and (
      p.audience = 'public'
      or (p.audience = 'friends' and fl_are_friends(auth.uid(), p.owner))))));
$$;

create or replace function public.fl_owns_post(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from posts p where p.id = pid and p.owner = auth.uid());
$$;

-- A closet item is visible to its owner, to friends if it is shared, and to anyone
-- who can see a fit where it is tagged with a non-private tag.
create or replace function public.fl_can_view_item(iid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from items i where i.id = iid and (
    i.owner = auth.uid()
    or (i.share = 'audience' and not fl_blocked(auth.uid(), i.owner) and (
      fl_are_friends(auth.uid(), i.owner)
      or exists (select 1 from tags t where t.item_id = i.id and t.vis <> 'private' and fl_can_view_post(t.post_id))))));
$$;

-- Storage paths look like <user id>/<file>.jpg. A photo is readable by its owner,
-- or by anyone who can see a fit or closet item that uses it.
create or replace function public.fl_can_view_photo(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(path, '/', 1) = auth.uid()::text
    or exists (select 1 from posts p where p.img = 'sb:' || path and fl_can_view_post(p.id))
    or exists (select 1 from items i where i.data->>'photo' = 'sb:' || path and fl_can_view_item(i.id));
$$;

-- Counts one AI call for the signed-in user and says whether it is allowed today.
create or replace function public.fl_ai_take(daily_limit int default 40) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return false; end if;
  insert into ai_usage (user_id, day, calls) values (auth.uid(), current_date, 1)
    on conflict (user_id, day) do update set calls = ai_usage.calls + 1
    returning calls into n;
  return n <= daily_limit;
end $$;

-- ---------------------------------------------------------------- triggers

create or replace function public.fl_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','private_state','friendships','items','posts','tags','reactions','comments','notifications','suggestions'] loop
    execute format('drop trigger if exists fl_touch on public.%I', t);
    execute format('create trigger fl_touch before update on public.%I for each row execute function public.fl_touch()', t);
  end loop;
end $$;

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
    'defaultAudience', 'private', 'shareWear', false, 'shareOwned', false,
    'showFriends', true, 'allowRequests', true, 'reminderOn', false, 'reminderTime', '08:00',
    'aiSuggest', true, 'productLookup', true, 'onboarded', false))
  on conflict (id) do nothing;
  insert into private_state (id, data) values (new.id, '{}'::jsonb) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists fl_new_user on auth.users;
create trigger fl_new_user after insert on auth.users for each row execute function public.fl_new_user();

-- Only the person who received a request can accept it.
-- (Generated columns aren't filled in yet in a BEFORE trigger, so this reads data directly.)
create or replace function public.fl_friendship_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.data->>'a' is distinct from old.data->>'a' or new.data->>'b' is distinct from old.data->>'b' then
    raise exception 'Friendship people cannot change';
  end if;
  if new.data->>'status' = 'accepted' and old.data->>'status' <> 'accepted' and auth.uid()::text is distinct from new.data->>'b' then
    raise exception 'Only the person who received the request can accept it';
  end if;
  return new;
end $$;
drop trigger if exists fl_friendship_guard on public.friendships;
create trigger fl_friendship_guard before update on public.friendships for each row execute function public.fl_friendship_guard();

-- Notifications are written by the database, so people can't fake them for others.
create or replace function public.fl_notify(recipient uuid, kind text, actor uuid, msg text, pid text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (id, owner, data)
  select 'n' || replace(gen_random_uuid()::text, '-', ''), recipient, jsonb_strip_nulls(jsonb_build_object(
    'type', kind, 'userId', actor, 'text', msg, 'postId', pid,
    'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'read', false))
  where recipient is not null and recipient is distinct from actor;
$$;

create or replace function public.fl_on_friendship() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform fl_notify(new.b, 'request', new.a, 'sent you a friend request', null);
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status = 'pending' then
    perform fl_notify(new.a, 'accepted', new.b, 'accepted your friend request', null);
    update notifications set data = data || '{"read":true}'::jsonb
      where owner = new.b and data->>'type' = 'request' and data->>'userId' = new.a::text;
  end if;
  return new;
end $$;
drop trigger if exists fl_on_friendship on public.friendships;
create trigger fl_on_friendship after insert or update on public.friendships for each row execute function public.fl_on_friendship();

create or replace function public.fl_on_reaction() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform fl_notify((select owner from posts where id = new.post_id), 'like', new.owner, 'liked your fit', new.post_id);
  return new;
end $$;
drop trigger if exists fl_on_reaction on public.reactions;
create trigger fl_on_reaction after insert on public.reactions for each row execute function public.fl_on_reaction();

create or replace function public.fl_on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform fl_notify((select owner from posts where id = new.post_id), 'comment', new.owner,
    'commented on your fit: "' || left(new.data->>'text', 80) || '"', new.post_id);
  return new;
end $$;
drop trigger if exists fl_on_comment on public.comments;
create trigger fl_on_comment after insert on public.comments for each row execute function public.fl_on_comment();

-- Deleting a fit removes everything attached to it, including other people's likes and comments.
create or replace function public.fl_on_post_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from tags where post_id = old.id;
  delete from reactions where post_id = old.id;
  delete from comments where post_id = old.id;
  delete from suggestions where data->>'postId' = old.id;
  delete from notifications where data->>'postId' = old.id;
  return old;
end $$;
drop trigger if exists fl_on_post_delete on public.posts;
create trigger fl_on_post_delete after delete on public.posts for each row execute function public.fl_on_post_delete();

-- ---------------------------------------------------------------- row level security

alter table public.profiles enable row level security;
alter table public.private_state enable row level security;
alter table public.friendships enable row level security;
alter table public.items enable row level security;
alter table public.posts enable row level security;
alter table public.tags enable row level security;
alter table public.reactions enable row level security;
alter table public.comments enable row level security;
alter table public.notifications enable row level security;
alter table public.suggestions enable row level security;
alter table public.ai_usage enable row level security;
alter table public.signups enable row level security;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' and policyname like 'fl_%' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- profiles: everyone signed in can find people; you edit only your own.
create policy fl_read on public.profiles for select to authenticated using (true);
create policy fl_insert on public.profiles for insert to authenticated with check (id = auth.uid());
create policy fl_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy fl_all on public.private_state for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy fl_read on public.friendships for select to authenticated using (a = auth.uid() or b = auth.uid());
create policy fl_insert on public.friendships for insert to authenticated
  with check (owner = auth.uid() and a = auth.uid() and status in ('pending', 'blocked')
    and (status = 'blocked' or coalesce((select (p.data->>'allowRequests')::boolean from profiles p where p.id = b), true)));
create policy fl_update on public.friendships for update to authenticated
  using (a = auth.uid() or b = auth.uid()) with check (a = auth.uid() or b = auth.uid());
create policy fl_delete on public.friendships for delete to authenticated using (a = auth.uid() or b = auth.uid());

create policy fl_read on public.items for select to authenticated using (fl_can_view_item(id));
create policy fl_insert on public.items for insert to authenticated with check (owner = auth.uid());
create policy fl_update on public.items for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy fl_delete on public.items for delete to authenticated using (owner = auth.uid());

create policy fl_read on public.posts for select to authenticated using (fl_can_view_post(id));
create policy fl_insert on public.posts for insert to authenticated with check (owner = auth.uid());
create policy fl_update on public.posts for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy fl_delete on public.posts for delete to authenticated using (owner = auth.uid());

create policy fl_read on public.tags for select to authenticated
  using (owner = auth.uid() or (vis <> 'private' and fl_can_view_post(post_id)));
create policy fl_insert on public.tags for insert to authenticated with check (owner = auth.uid() and fl_owns_post(post_id));
create policy fl_update on public.tags for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid() and fl_owns_post(post_id));
create policy fl_delete on public.tags for delete to authenticated using (owner = auth.uid());

create policy fl_read on public.reactions for select to authenticated using (owner = auth.uid() or fl_can_view_post(post_id));
create policy fl_insert on public.reactions for insert to authenticated with check (owner = auth.uid() and fl_can_view_post(post_id));
create policy fl_delete on public.reactions for delete to authenticated using (owner = auth.uid() or fl_owns_post(post_id));

create policy fl_read on public.comments for select to authenticated using (owner = auth.uid() or fl_can_view_post(post_id));
create policy fl_insert on public.comments for insert to authenticated
  with check (owner = auth.uid() and fl_can_view_post(post_id)
    and (fl_owns_post(post_id) or (select audience from posts where id = post_id) <> 'private'));
create policy fl_update on public.comments for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy fl_delete on public.comments for delete to authenticated using (owner = auth.uid() or fl_owns_post(post_id));

-- You can add reminders for yourself; everything else comes from the triggers above.
create policy fl_read on public.notifications for select to authenticated using (owner = auth.uid());
create policy fl_insert on public.notifications for insert to authenticated with check (owner = auth.uid() and data->>'type' = 'reminder');
create policy fl_update on public.notifications for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy fl_delete on public.notifications for delete to authenticated using (owner = auth.uid());

create policy fl_all on public.suggestions for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

create policy fl_read on public.ai_usage for select to authenticated using (user_id = auth.uid());

create policy fl_insert on public.signups for insert to anon, authenticated with check (true);

-- The app never needs these from the browser.
revoke all on public.ai_usage from anon;
revoke all on public.signups from anon, authenticated;
grant insert on public.signups to anon, authenticated;
revoke all on function public.fl_ai_take(int) from public, anon;
grant execute on function public.fl_ai_take(int) to authenticated;
revoke all on function public.fl_notify(uuid, text, uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- photo storage

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists fl_photos_read on storage.objects;
drop policy if exists fl_photos_insert on storage.objects;
drop policy if exists fl_photos_update on storage.objects;
drop policy if exists fl_photos_delete on storage.objects;
create policy fl_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.fl_can_view_photo(name));
create policy fl_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and split_part(name, '/', 1) = auth.uid()::text);
create policy fl_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'photos' and split_part(name, '/', 1) = auth.uid()::text);
create policy fl_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and split_part(name, '/', 1) = auth.uid()::text);
