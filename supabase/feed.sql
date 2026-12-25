-- SparkNews DISCOVER: likes and comments on the items of the full-screen feed.
-- Paste into Supabase > SQL Editor > New query > Run. Safe to run again. Needs supabase/community.sql first:
-- only community members (who accepted the rules and confirmed their age) can like on the server or comment.

create table if not exists public.feed_likes (
  user_id    uuid not null references public.community_profiles (user_id) on delete cascade,
  item       text not null check (item ~ '^[0-9a-f]{16}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, item)
);
create index if not exists feed_likes_item on public.feed_likes (item);

create table if not exists public.feed_comments (
  id         uuid primary key default gen_random_uuid(),
  item       text not null check (item ~ '^[0-9a-f]{16}$'),
  author_id  uuid not null references public.community_profiles (user_id) on delete cascade,
  body       text not null check (char_length(trim(body)) between 1 and 1000),
  hidden     boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists feed_comments_item on public.feed_comments (item, created_at);
create index if not exists feed_comments_author on public.feed_comments (author_id, created_at);

create table if not exists public.feed_reports (
  reporter_id uuid not null references public.community_profiles (user_id) on delete cascade,
  comment_id  uuid not null references public.feed_comments (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (reporter_id, comment_id)
);
create index if not exists feed_reports_comment on public.feed_reports (comment_id);

create or replace function public.feed_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'feed_comments' then
    if (select count(*) from public.feed_comments where author_id = new.author_id and created_at > now() - interval '10 minutes') >= 20 then
      raise exception 'You are commenting very fast. Please wait a few minutes';
    end if;
    new.hidden := false;
  elsif (select count(*) from public.feed_likes where user_id = new.user_id and created_at > now() - interval '1 day') >= 1000 then
    raise exception 'You have reached today''s limit of likes';
  end if;
  new.created_at := now();
  return new;
end $$;
revoke all on function public.feed_guard() from public, anon, authenticated;
drop trigger if exists feed_guard on public.feed_comments;
create trigger feed_guard before insert on public.feed_comments for each row execute function public.feed_guard();
drop trigger if exists feed_guard on public.feed_likes;
create trigger feed_guard before insert on public.feed_likes for each row execute function public.feed_guard();

alter table public.feed_likes enable row level security;
alter table public.feed_comments enable row level security;
alter table public.feed_reports enable row level security;
revoke all on public.feed_likes, public.feed_comments, public.feed_reports from anon, authenticated;

grant select, insert, delete on public.feed_likes to authenticated;
drop policy if exists "feed likes: read own" on public.feed_likes;
create policy "feed likes: read own" on public.feed_likes for select to authenticated using (user_id = auth.uid());
drop policy if exists "feed likes: add own" on public.feed_likes;
create policy "feed likes: add own" on public.feed_likes for insert to authenticated with check (user_id = auth.uid() and public.community_member());
drop policy if exists "feed likes: remove own" on public.feed_likes;
create policy "feed likes: remove own" on public.feed_likes for delete to authenticated using (user_id = auth.uid());

grant select on public.feed_comments to anon, authenticated;
grant insert (item, author_id, body) on public.feed_comments to authenticated;
grant delete on public.feed_comments to authenticated;
drop policy if exists "feed comments: read" on public.feed_comments;
create policy "feed comments: read" on public.feed_comments for select to anon, authenticated
  using (not hidden or author_id = auth.uid() or public.community_staff());
drop policy if exists "feed comments: write" on public.feed_comments;
create policy "feed comments: write" on public.feed_comments for insert to authenticated with check (author_id = auth.uid() and public.community_member());
drop policy if exists "feed comments: delete own" on public.feed_comments;
create policy "feed comments: delete own" on public.feed_comments for delete to authenticated using (author_id = auth.uid());

grant select, insert on public.feed_reports to authenticated;
drop policy if exists "feed reports: read" on public.feed_reports;
create policy "feed reports: read" on public.feed_reports for select to authenticated using (reporter_id = auth.uid() or public.community_staff());
drop policy if exists "feed reports: add" on public.feed_reports;
create policy "feed reports: add" on public.feed_reports for insert to authenticated with check (reporter_id = auth.uid() and public.community_member());

-- totals only: nobody can see who liked what
create or replace function public.feed_counts()
returns table (item text, likes bigint, comments bigint) language sql security definer stable set search_path = public as $$
  select t.item, sum(t.l)::bigint, sum(t.c)::bigint from (
    select item, 1 as l, 0 as c from public.feed_likes
    union all
    select item, 0, 1 from public.feed_comments where not hidden
  ) t group by t.item order by sum(t.l) + sum(t.c) desc limit 2000
$$;

create or replace function public.feed_moderate(p_id uuid, p_hide boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.community_staff() then raise exception 'Only editors and admins can moderate'; end if;
  update public.feed_comments set hidden = p_hide where id = p_id;
  delete from public.feed_reports where comment_id = p_id;
end $$;

revoke all on function public.feed_counts(), public.feed_moderate(uuid, boolean) from public, anon;
grant execute on function public.feed_counts() to anon, authenticated;
grant execute on function public.feed_moderate(uuid, boolean) to authenticated;
