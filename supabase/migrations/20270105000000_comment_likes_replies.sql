-- Friday Looks: comments work like other photo apps. Anyone who can see a fit can like a
-- comment and reply to it.
--
--   comments.data.parentId     a reply points at the comment it answers (always a top-level one)
--   comment_likes              one row per person per comment, in the app's data shape
--
-- Notifications: a reply tells the person you replied to; a like tells the comment's writer.
-- Deleting a comment takes its replies and likes with it. Run once in the SQL Editor; safe to run again.

-- ---------------------------------------------------------------- 1. replies

create or replace function public.fl_comment_guard() returns trigger
language plpgsql security definer set search_path = public as $$
-- (Generated columns such as post_id aren't filled in yet in a before trigger, so read data.)
declare par text := nullif(new.data->>'parentId', '');
begin
  if tg_op = 'UPDATE' and par is distinct from nullif(old.data->>'parentId', '') then
    raise exception 'A reply can''t be moved' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and par is not null and not exists (
    select 1 from comments c where c.id = par and c.post_id = new.data->>'postId' and nullif(c.data->>'parentId', '') is null) then
    raise exception 'That comment isn''t on this fit' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists fl_comment_guard on public.comments;
create trigger fl_comment_guard before insert or update on public.comments for each row execute function public.fl_comment_guard();

-- A new comment tells the fit's owner; a reply tells the person it answers instead when that's
-- the owner, so nobody gets two notifications for one reply.
create or replace function public.fl_on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  post_owner uuid := (select owner from posts where id = new.post_id);
  par uuid := (select owner from comments where id = nullif(new.data->>'parentId', ''));
  txt text := left(new.data->>'text', 80);
begin
  if par is not null then
    perform fl_notify(par, 'reply', new.owner, 'replied to your comment: "' || txt || '"', new.post_id);
  end if;
  if post_owner is distinct from par then
    perform fl_notify(post_owner, 'comment', new.owner, 'commented on your fit: "' || txt || '"', new.post_id);
  end if;
  return new;
end $$;
drop trigger if exists fl_on_comment on public.comments;
create trigger fl_on_comment after insert on public.comments for each row execute function public.fl_on_comment();

-- ---------------------------------------------------------------- 2. comment likes

create table if not exists public.comment_likes (
  id text primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  comment_id text generated always as (data->>'commentId') stored,
  post_id text generated always as (data->>'postId') stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint comment_likes_owner_matches check (data->>'userId' = owner::text),
  constraint comment_likes_id check (id = (data->>'commentId') || ':' || (data->>'userId'))
);
create index if not exists comment_likes_comment_idx on public.comment_likes (comment_id);
create index if not exists comment_likes_post_idx on public.comment_likes (post_id);
drop trigger if exists fl_touch on public.comment_likes;
create trigger fl_touch before update on public.comment_likes for each row execute function public.fl_touch();

alter table public.comment_likes enable row level security;
drop policy if exists fl_read on public.comment_likes;
drop policy if exists fl_insert on public.comment_likes;
drop policy if exists fl_delete on public.comment_likes;
drop policy if exists fl_approved_only on public.comment_likes;
-- Anyone who can see the fit sees its comment likes, and can like a comment on it.
create policy fl_read on public.comment_likes for select to authenticated
  using (owner = auth.uid() or fl_can_view_post(post_id));
create policy fl_insert on public.comment_likes for insert to authenticated
  with check (owner = auth.uid() and fl_can_view_post(post_id)
    and exists (select 1 from comments c where c.id = comment_id and c.post_id = comment_likes.post_id));
-- Your own like, or any like on your fit (so deleting a comment on your fit can clear them).
create policy fl_delete on public.comment_likes for delete to authenticated
  using (owner = auth.uid() or fl_owns_post(post_id));
create policy fl_approved_only on public.comment_likes as restrictive for all to authenticated
  using (public.fl_approved()) with check (public.fl_approved());
revoke all on public.comment_likes from anon;

create or replace function public.fl_on_comment_like() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform fl_notify((select owner from comments where id = new.comment_id), 'comment-like', new.owner,
    'liked your comment: "' || left((select data->>'text' from comments where id = new.comment_id), 80) || '"', new.post_id);
  return new;
end $$;
drop trigger if exists fl_on_comment_like on public.comment_likes;
create trigger fl_on_comment_like after insert on public.comment_likes for each row execute function public.fl_on_comment_like();

-- ---------------------------------------------------------------- 3. clean-up

-- A deleted comment takes its replies and their likes with it, whoever wrote them.
create or replace function public.fl_on_comment_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from comment_likes where comment_id = old.id;
  delete from comments where data->>'parentId' = old.id;
  return old;
end $$;
drop trigger if exists fl_on_comment_delete on public.comments;
create trigger fl_on_comment_delete after delete on public.comments for each row execute function public.fl_on_comment_delete();

-- Deleting a fit already deletes its comments (fl_on_post_delete); this clears their likes too.
create or replace function public.fl_on_post_delete_comment_likes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from comment_likes where post_id = old.id;
  return old;
end $$;
drop trigger if exists fl_on_post_delete_comment_likes on public.posts;
create trigger fl_on_post_delete_comment_likes after delete on public.posts for each row execute function public.fl_on_post_delete_comment_likes();

do $$ declare f text; begin
  foreach f in array array['fl_comment_guard()', 'fl_on_comment()', 'fl_on_comment_like()',
                           'fl_on_comment_delete()', 'fl_on_post_delete_comment_likes()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
