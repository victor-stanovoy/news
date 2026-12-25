-- SparkNews DISCOVER: anonymous reader posts, checked by an editor BEFORE anyone sees them.
-- Run after feed.sql and feed_feedback.sql. Safe to run again. Nothing about the sender is stored.

create table if not exists public.feed_posts (
  id         uuid primary key default gen_random_uuid(),
  item       text generated always as (substr(replace(id::text, '-', ''), 1, 16)) stored,   -- for likes, comments and reports
  kind       text not null check (kind in ('fact', 'quote', 'thought')),
  topic      text not null check (topic in ('art', 'economics', 'history', 'language', 'literature', 'maths', 'mind', 'nature', 'oddities', 'philosophy', 'science', 'space', 'technology')),
  body       text not null check (char_length(trim(body)) between 10 and 400 and body !~* '(https?://|www\.)'),
  source     text not null default '' check (char_length(source) <= 120 and source !~* '(https?://|www\.)'),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'removed')),
  created_at timestamptz not null default now()
);
create index if not exists feed_posts_status on public.feed_posts (status, created_at);
create index if not exists feed_posts_time on public.feed_posts (created_at);

create or replace function public.feed_posts_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.feed_posts where created_at > now() - interval '1 hour') >= 40
     or (select count(*) from public.feed_posts where status = 'pending') >= 300 then
    raise exception 'Lots of posts are waiting for an editor. Please try again later';
  end if;
  new.status := 'pending';
  new.created_at := now();
  return new;
end $$;
revoke all on function public.feed_posts_guard() from public, anon, authenticated;
drop trigger if exists feed_posts_guard on public.feed_posts;
create trigger feed_posts_guard before insert on public.feed_posts for each row execute function public.feed_posts_guard();

alter table public.feed_posts enable row level security;
revoke all on public.feed_posts from anon, authenticated;
grant insert (kind, topic, body, source) on public.feed_posts to anon, authenticated;
grant select on public.feed_posts to anon, authenticated;
drop policy if exists "feed posts: send" on public.feed_posts;
create policy "feed posts: send" on public.feed_posts for insert to anon, authenticated with check (status = 'pending');
drop policy if exists "feed posts: read approved" on public.feed_posts;
create policy "feed posts: read approved" on public.feed_posts for select to anon using (status = 'approved');
drop policy if exists "feed posts: members and staff read" on public.feed_posts;
create policy "feed posts: members and staff read" on public.feed_posts for select to authenticated using (status = 'approved' or public.community_staff());

create or replace function public.feed_post_act(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.community_staff() then raise exception 'Only editors and admins can do this'; end if;
  if p_status not in ('approved', 'removed') then raise exception 'Unknown action'; end if;
  update public.feed_posts set status = p_status where id = p_id;
end $$;
revoke all on function public.feed_post_act(uuid, text) from public, anon;
grant execute on function public.feed_post_act(uuid, text) to authenticated;
