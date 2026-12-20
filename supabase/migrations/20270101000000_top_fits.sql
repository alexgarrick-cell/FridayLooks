-- Friday Looks: weekly Top Fits.
-- Run after 20261231000000_invite_only.sql (SQL Editor > New query > paste > Run). Running it again is safe.
--
-- Every Friday a GitHub Action (.github/workflows/top-fits.yml) asks the `pro` function for the week's
-- most-liked fits, turns them into 9:16 slides and sends them to the FridayLooks Discord, ready to post.
--
-- Slides and captions tag people by the TikTok / Instagram usernames they added to their profile (optional),
-- or name them with their FridayLooks username when they didn't add one.
--
-- A fit only counts when all of these are true:
--   * it is set to Everyone (audience 'public')
--   * its owner turned on "Feature my fits" in Settings (profiles.data featureOk = true). Off by default.
--   * its owner is approved (invite-only list) and the fit was posted in the week being counted
-- Likes from the owner on their own fit don't count.
--
--   fl_top_fits(since, until, n)   the ranked list. Only the service role (the `pro` function) can run it.
--   app_keys 'topfits'             the key the Action sends (header x-topfits-key). The Action reads it
--                                  from the database with the SUPABASE_DB_URL secret the backups already use.

create or replace function public.fl_top_fits(since timestamptz, until timestamptz default now(), n int default 5)
returns table (rank int, post_id text, owner uuid, img text, caption text, name text, handle text, tiktok text, instagram text, likes int, posted_at timestamptz)
language sql stable security definer set search_path = public as $$
  with week as (
    select p.id, p.owner, p.data, p.created_at
    from posts p
    join profiles pr on pr.id = p.owner
    join access a on a.user_id = p.owner and a.status = 'approved'
    where p.audience = 'public'
      and coalesce(pr.data->>'featureOk', 'false') = 'true'
      and p.created_at >= since and p.created_at < until
      and coalesce(p.data->>'img', '') <> ''
  ), counted as (
    select w.id, w.owner, w.data, w.created_at,
      (select count(*) from reactions r where r.post_id = w.id and r.owner <> w.owner and r.created_at < until)::int as likes
    from week w
  )
  select (row_number() over (order by c.likes desc, c.created_at asc))::int,
    c.id, c.owner, c.data->>'img', left(coalesce(c.data->>'caption', ''), 200),
    pr.data->>'name', pr.handle,
    case when lower(pr.data->>'tiktok') ~ '^[a-z0-9._]{2,30}$' then lower(pr.data->>'tiktok') end,
    case when lower(pr.data->>'instagram') ~ '^[a-z0-9._]{2,30}$' then lower(pr.data->>'instagram') end,
    c.likes, c.created_at
  from counted c join profiles pr on pr.id = c.owner
  where c.likes > 0
  order by c.likes desc, c.created_at asc
  limit greatest(1, least(coalesce(n, 5), 10));
$$;
revoke all on function public.fl_top_fits(timestamptz, timestamptz, int) from public, anon, authenticated;
grant execute on function public.fl_top_fits(timestamptz, timestamptz, int) to service_role;

insert into public.app_keys (name, value)
values ('topfits', jsonb_build_object('key', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')))
on conflict (name) do nothing;
