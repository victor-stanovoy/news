-- SparkNews COMMUNITY: readers write posts and stories, like, comment, follow and save; admins can put a post on the
-- main website. Paste into Supabase > SQL Editor > New query > Run. Safe to run again. Needs supabase/schema.sql first.
--
-- Privacy by design:
--   * joining requires consent (stored with the version and time);
--   * a post only reaches the main website if its author ticked the permission box, and withdrawing it takes it down;
--   * nobody can see who liked, saved or followed what, only the totals;
--   * members can download all their data and delete it themselves.

-- ---------------------------------------------------------------- important repair before anyone new signs up
-- Some older functions checked "editor_role() <> 'admin'" or "not in (...)". For an account with no role that is
-- "unknown", not "true", so the check let ANY signed-in person through (channels, live broadcasts, TV guest invites).
do $$ declare r record; begin
  for r in select oid from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~* 'if public\.editor_role\(\) (<>|not in)' loop
    execute regexp_replace(pg_get_functiondef(r.oid), 'if public\.editor_role\(\) (<>|not in)', 'if coalesce(public.editor_role(), '''') \1', 'gi');
  end loop;
end $$;

-- ---------------------------------------------------------------- tables
create table if not exists public.community_profiles (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  handle         text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name   text not null check (char_length(trim(display_name)) between 1 and 50),
  bio            text check (bio is null or char_length(bio) <= 300),
  avatar_url     text,
  banned         boolean not null default false,
  banned_reason  text,
  follower_count int not null default 0,
  created_at     timestamptz not null default now()
);

create table if not exists public.community_consents (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.community_profiles (user_id) on delete cascade,
  kind       text not null check (kind in ('terms', 'privacy', 'age_14')),
  version    text not null,
  granted_at timestamptz not null default now()
);

create table if not exists public.community_posts (
  id                 uuid primary key default gen_random_uuid(),
  author_id          uuid not null references public.community_profiles (user_id) on delete cascade,
  title              text not null check (char_length(trim(title)) between 1 and 140),
  subtitle           text check (subtitle is null or char_length(subtitle) <= 200),
  body               text not null default '' check (char_length(body) <= 40000),
  cover_url          text,
  status             text not null default 'draft' check (status in ('draft', 'published')),
  allow_main_site    boolean not null default false,
  allow_main_site_at timestamptz,
  hidden             boolean not null default false,
  hidden_reason      text,
  article_id         text,          -- the article on the main website, once an admin has published it there
  site_published_at  timestamptz,   -- empty again when it is taken off the website
  like_count         int not null default 0,
  comment_count      int not null default 0,
  created_at         timestamptz not null default now(),
  published_at       timestamptz,
  updated_at         timestamptz not null default now()
);
create index if not exists community_posts_feed on public.community_posts (status, published_at desc);
create index if not exists community_posts_author on public.community_posts (author_id, created_at desc);

create table if not exists public.community_stories (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null references public.community_profiles (user_id) on delete cascade,
  body          text not null default '' check (char_length(body) <= 500),
  image_url     text,
  theme         smallint not null default 0 check (theme between 0 and 5),
  post_id       uuid references public.community_posts (id) on delete set null,
  hidden        boolean not null default false,
  hidden_reason text,
  like_count    int not null default 0,
  comment_count int not null default 0,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '24 hours',
  check (char_length(trim(body)) > 0 or image_url is not null)
);
create index if not exists community_stories_live on public.community_stories (expires_at);

create table if not exists public.community_comments (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid not null references public.community_profiles (user_id) on delete cascade,
  post_id    uuid references public.community_posts (id) on delete cascade,
  story_id   uuid references public.community_stories (id) on delete cascade,
  parent_id  uuid references public.community_comments (id) on delete cascade,
  body       text not null check (char_length(trim(body)) between 1 and 2000),
  hidden     boolean not null default false,
  like_count int not null default 0,
  created_at timestamptz not null default now(),
  check ((post_id is null) <> (story_id is null))
);
create index if not exists community_comments_post on public.community_comments (post_id, created_at);
create index if not exists community_comments_story on public.community_comments (story_id, created_at);

create table if not exists public.community_post_likes (
  user_id uuid not null references public.community_profiles (user_id) on delete cascade,
  target  uuid not null references public.community_posts (id) on delete cascade,
  primary key (user_id, target)
);
create table if not exists public.community_story_likes (
  user_id uuid not null references public.community_profiles (user_id) on delete cascade,
  target  uuid not null references public.community_stories (id) on delete cascade,
  primary key (user_id, target)
);
create table if not exists public.community_comment_likes (
  user_id uuid not null references public.community_profiles (user_id) on delete cascade,
  target  uuid not null references public.community_comments (id) on delete cascade,
  primary key (user_id, target)
);
create table if not exists public.community_follows (
  user_id uuid not null references public.community_profiles (user_id) on delete cascade,
  target  uuid not null references public.community_profiles (user_id) on delete cascade,
  primary key (user_id, target),
  check (user_id <> target)
);
create table if not exists public.community_saves (
  user_id uuid not null references public.community_profiles (user_id) on delete cascade,
  target  uuid not null references public.community_posts (id) on delete cascade,
  primary key (user_id, target)
);
create table if not exists public.community_reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.community_profiles (user_id) on delete cascade,
  target_type text not null check (target_type in ('post', 'story', 'comment', 'profile')),
  target_id   uuid not null,
  reason      text not null check (char_length(trim(reason)) between 3 and 500),
  status      text not null default 'open' check (status in ('open', 'resolved')),
  created_at  timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);

-- ---------------------------------------------------------------- who is who
create or replace function public.community_member()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.community_profiles where user_id = auth.uid() and not banned)
$$;

create or replace function public.community_staff()
returns boolean language sql security definer stable set search_path = public as $$
  select coalesce(public.editor_role() in ('admin', 'editor'), false)
$$;

-- only pictures uploaded to this site's own community storage may be shown (no tracking pixels from elsewhere)
create or replace function public.community_image_ok(u text)
returns boolean language sql immutable as $$
  select u is null or u ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/community/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'
$$;

-- ---------------------------------------------------------------- guards, limits, counters
create or replace function public.community_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if tg_table_name = 'community_profiles' then
    if not public.community_image_ok(new.avatar_url) then raise exception 'Please upload the picture here instead of linking it'; end if;
    new.handle := lower(new.handle);

  elsif tg_table_name = 'community_posts' then
    if not public.community_image_ok(new.cover_url) then raise exception 'Please upload the cover picture here instead of linking it'; end if;
    if tg_op = 'INSERT' then
      select count(*) into n from public.community_posts where author_id = new.author_id and created_at > now() - interval '1 day';
      if n >= 20 then raise exception 'You have reached today''s limit of 20 posts'; end if;
      new.created_at := now(); new.updated_at := now(); new.published_at := null;
    elsif (new.title, new.subtitle, new.body, new.cover_url, new.status)
          is distinct from (old.title, old.subtitle, old.body, old.cover_url, old.status) then
      -- a blocked member can still delete or unpublish, but not rewrite
      if auth.uid() = old.author_id and not public.community_member()
         and (new.title, new.subtitle, new.body, new.cover_url) is distinct from (old.title, old.subtitle, old.body, old.cover_url) then
        raise exception 'Your account is blocked from writing';
      end if;
      new.updated_at := now();
    end if;
    if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
    if not new.allow_main_site then new.allow_main_site_at := null;
    elsif tg_op = 'INSERT' or not old.allow_main_site then new.allow_main_site_at := now();
    end if;

  elsif tg_table_name = 'community_stories' then
    if not public.community_image_ok(new.image_url) then raise exception 'Please upload the picture here instead of linking it'; end if;
    select count(*) into n from public.community_stories where author_id = new.author_id and created_at > now() - interval '1 day';
    if n >= 20 then raise exception 'You have reached today''s limit of 20 stories'; end if;
    new.created_at := now(); new.expires_at := now() + interval '24 hours';

  elsif tg_table_name = 'community_comments' then
    select count(*) into n from public.community_comments where author_id = new.author_id and created_at > now() - interval '10 minutes';
    if n >= 30 then raise exception 'You are commenting very fast. Please wait a few minutes'; end if;
    new.created_at := now();
    -- replies are one level deep and always belong to the same post or story as their parent
    if new.parent_id is not null and not exists (
         select 1 from public.community_comments c where c.id = new.parent_id and c.parent_id is null
            and c.post_id is not distinct from new.post_id and c.story_id is not distinct from new.story_id) then
      raise exception 'You cannot reply to that comment';
    end if;

  elsif tg_table_name = 'community_reports' then
    select count(*) into n from public.community_reports where reporter_id = new.reporter_id and created_at > now() - interval '1 day';
    if n >= 20 then raise exception 'You have reached today''s limit of reports'; end if;
    new.created_at := now(); new.status := 'open';
  end if;
  return new;
end $$;

drop trigger if exists community_guard on public.community_profiles;
create trigger community_guard before insert or update on public.community_profiles for each row execute function public.community_guard();
drop trigger if exists community_guard on public.community_posts;
create trigger community_guard before insert or update on public.community_posts for each row execute function public.community_guard();
drop trigger if exists community_guard on public.community_stories;
create trigger community_guard before insert on public.community_stories for each row execute function public.community_guard();
drop trigger if exists community_guard on public.community_comments;
create trigger community_guard before insert on public.community_comments for each row execute function public.community_guard();
drop trigger if exists community_guard on public.community_reports;
create trigger community_guard before insert on public.community_reports for each row execute function public.community_guard();

-- totals are kept by the database, so nobody can fake them and nobody needs to see who liked what
create or replace function public.community_count()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record; d int;
begin
  if tg_op = 'INSERT' then r := new; d := 1; else r := old; d := -1; end if;
  if tg_table_name = 'community_post_likes' then update public.community_posts set like_count = like_count + d where id = r.target;
  elsif tg_table_name = 'community_story_likes' then update public.community_stories set like_count = like_count + d where id = r.target;
  elsif tg_table_name = 'community_comment_likes' then update public.community_comments set like_count = like_count + d where id = r.target;
  elsif tg_table_name = 'community_follows' then update public.community_profiles set follower_count = follower_count + d where user_id = r.target;
  elsif tg_table_name = 'community_comments' then
    if r.post_id is not null then update public.community_posts set comment_count = comment_count + d where id = r.post_id;
    else update public.community_stories set comment_count = comment_count + d where id = r.story_id; end if;
  end if;
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['community_post_likes', 'community_story_likes', 'community_comment_likes', 'community_follows', 'community_comments'] loop
    execute format('drop trigger if exists community_count on public.%I', t);
    execute format('create trigger community_count after insert or delete on public.%I for each row execute function public.community_count()', t);
  end loop;
end $$;

-- A post that is deleted, hidden, set back to draft, or whose author withdraws permission leaves the main website too.
create or replace function public.community_takedown()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.article_id is null then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'DELETE' then
    delete from public.articles where id = old.article_id;
    return old;
  end if;
  if new.hidden or new.status <> 'published' or not new.allow_main_site then
    update public.articles set taken_down = true where id = old.article_id and not coalesce(taken_down, false);
    new.site_published_at := null;
  end if;
  return new;
end $$;
drop trigger if exists community_takedown on public.community_posts;
create trigger community_takedown before update of hidden, status, allow_main_site or delete on public.community_posts
  for each row execute function public.community_takedown();

-- ---------------------------------------------------------------- access rules
do $$ declare t text; begin
  foreach t in array array['community_profiles', 'community_consents', 'community_posts', 'community_stories', 'community_comments',
      'community_post_likes', 'community_story_likes', 'community_comment_likes', 'community_follows', 'community_saves', 'community_reports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- profiles: public (without the reason for a ban). Created only by community_join(), which records consent.
grant select (user_id, handle, display_name, bio, avatar_url, follower_count, banned, created_at) on public.community_profiles to anon, authenticated;
grant update (handle, display_name, bio, avatar_url) on public.community_profiles to authenticated;
drop policy if exists "community profiles: read" on public.community_profiles;
create policy "community profiles: read" on public.community_profiles for select to anon, authenticated using (true);
drop policy if exists "community profiles: edit own" on public.community_profiles;
create policy "community profiles: edit own" on public.community_profiles for update to authenticated
  using (user_id = auth.uid() and not banned) with check (user_id = auth.uid());

grant select on public.community_consents to authenticated;
drop policy if exists "community consents: read own" on public.community_consents;
create policy "community consents: read own" on public.community_consents for select to authenticated using (user_id = auth.uid());

-- posts: hidden, article_id and the totals are deliberately not in the insert/update grants
grant select on public.community_posts to anon, authenticated;
grant insert (author_id, title, subtitle, body, cover_url, status, allow_main_site) on public.community_posts to authenticated;
grant update (title, subtitle, body, cover_url, status, allow_main_site) on public.community_posts to authenticated;
grant delete on public.community_posts to authenticated;
drop policy if exists "community posts: read" on public.community_posts;
create policy "community posts: read" on public.community_posts for select to anon, authenticated
  using ((status = 'published' and not hidden) or author_id = auth.uid() or (status = 'published' and public.community_staff()));
drop policy if exists "community posts: write own" on public.community_posts;
create policy "community posts: write own" on public.community_posts for insert to authenticated
  with check (author_id = auth.uid() and public.community_member());
drop policy if exists "community posts: edit own" on public.community_posts;
create policy "community posts: edit own" on public.community_posts for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid() and (public.community_member() or not allow_main_site));
drop policy if exists "community posts: delete own" on public.community_posts;
create policy "community posts: delete own" on public.community_posts for delete to authenticated using (author_id = auth.uid());

grant select, delete on public.community_stories to authenticated, anon;
revoke delete on public.community_stories from anon;
grant insert (author_id, body, image_url, theme, post_id) on public.community_stories to authenticated;
drop policy if exists "community stories: read" on public.community_stories;
create policy "community stories: read" on public.community_stories for select to anon, authenticated
  using ((expires_at > now() and (not hidden or public.community_staff())) or author_id = auth.uid());
drop policy if exists "community stories: write own" on public.community_stories;
create policy "community stories: write own" on public.community_stories for insert to authenticated
  with check (author_id = auth.uid() and public.community_member());
drop policy if exists "community stories: delete own" on public.community_stories;
create policy "community stories: delete own" on public.community_stories for delete to authenticated using (author_id = auth.uid());

-- comments follow the visibility of what they belong to (the sub-queries obey the rules above)
grant select on public.community_comments to anon, authenticated;
grant insert (author_id, post_id, story_id, parent_id, body) on public.community_comments to authenticated;
grant delete on public.community_comments to authenticated;
drop policy if exists "community comments: read" on public.community_comments;
create policy "community comments: read" on public.community_comments for select to anon, authenticated
  using ((not hidden or author_id = auth.uid() or public.community_staff())
         and (exists (select 1 from public.community_posts p where p.id = post_id)
              or exists (select 1 from public.community_stories s where s.id = story_id)));
drop policy if exists "community comments: write" on public.community_comments;
create policy "community comments: write" on public.community_comments for insert to authenticated
  with check (author_id = auth.uid() and public.community_member()
              and (exists (select 1 from public.community_posts p where p.id = post_id and p.status = 'published' and not p.hidden)
                   or exists (select 1 from public.community_stories s where s.id = story_id and s.expires_at > now() and not s.hidden)));
drop policy if exists "community comments: delete own" on public.community_comments;
create policy "community comments: delete own" on public.community_comments for delete to authenticated using (author_id = auth.uid());

-- likes, follows, saves: you only ever see your own rows
do $$ declare r record; begin
  for r in select * from (values
      ('community_post_likes',    'exists (select 1 from public.community_posts x where x.id = target and x.status = ''published'')'),
      ('community_story_likes',   'exists (select 1 from public.community_stories x where x.id = target)'),
      ('community_comment_likes', 'exists (select 1 from public.community_comments x where x.id = target)'),
      ('community_follows',       'true'),
      ('community_saves',         'exists (select 1 from public.community_posts x where x.id = target)')) v(t, visible) loop
    execute format('grant select, insert, delete on public.%I to authenticated', r.t);
    execute format('drop policy if exists "own: read" on public.%I', r.t);
    execute format('create policy "own: read" on public.%I for select to authenticated using (user_id = auth.uid())', r.t);
    execute format('drop policy if exists "own: add" on public.%I', r.t);
    execute format('create policy "own: add" on public.%I for insert to authenticated with check (user_id = auth.uid() and public.community_member() and %s)', r.t, r.visible);
    execute format('drop policy if exists "own: remove" on public.%I', r.t);
    execute format('create policy "own: remove" on public.%I for delete to authenticated using (user_id = auth.uid())', r.t);
  end loop;
end $$;

grant select on public.community_reports to authenticated;
grant insert (reporter_id, target_type, target_id, reason) on public.community_reports to authenticated;
drop policy if exists "community reports: read own" on public.community_reports;
create policy "community reports: read own" on public.community_reports for select to authenticated using (reporter_id = auth.uid());
drop policy if exists "community reports: add" on public.community_reports;
create policy "community reports: add" on public.community_reports for insert to authenticated
  with check (reporter_id = auth.uid() and public.community_member());

-- ---------------------------------------------------------------- joining, your data, leaving
create or replace function public.community_join(p_handle text, p_name text, p_terms boolean, p_privacy boolean, p_age boolean, p_version text)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Please sign in first'; end if;
  if not (coalesce(p_terms, false) and coalesce(p_privacy, false) and coalesce(p_age, false)) then
    raise exception 'Please tick all three boxes to join';
  end if;
  if lower(p_handle) !~ '^[a-z0-9_]{3,24}$' then raise exception 'A username has 3 to 24 letters, numbers or _'; end if;
  if exists (select 1 from public.community_profiles where user_id = uid) then raise exception 'You have already joined'; end if;
  if exists (select 1 from public.community_profiles where handle = lower(p_handle)) then raise exception 'That username is taken'; end if;
  insert into public.community_profiles (user_id, handle, display_name) values (uid, lower(p_handle), trim(p_name));
  insert into public.community_consents (user_id, kind, version)
  select uid, k, left(coalesce(p_version, '?'), 20) from unnest(array['terms', 'privacy', 'age_14']) k;
end $$;

create or replace function public.community_me()
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object(
    'role', public.editor_role(),
    'profile', (select to_jsonb(p) from public.community_profiles p where p.user_id = auth.uid()))
$$;

create or replace function public.community_export()
returns jsonb language plpgsql security definer stable set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Please sign in first'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'email',    (select email from auth.users where id = uid),
    'profile',  (select to_jsonb(p) from public.community_profiles p where user_id = uid),
    'consents', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.community_consents x where user_id = uid),
    'posts',    (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.community_posts x where author_id = uid),
    'stories',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.community_stories x where author_id = uid),
    'comments', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.community_comments x where author_id = uid),
    'liked_posts',    (select coalesce(jsonb_agg(target), '[]') from public.community_post_likes where user_id = uid),
    'liked_stories',  (select coalesce(jsonb_agg(target), '[]') from public.community_story_likes where user_id = uid),
    'liked_comments', (select coalesce(jsonb_agg(target), '[]') from public.community_comment_likes where user_id = uid),
    'following',      (select coalesce(jsonb_agg(target), '[]') from public.community_follows where user_id = uid),
    'saved_posts',    (select coalesce(jsonb_agg(target), '[]') from public.community_saves where user_id = uid),
    'reports_made',   (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.community_reports x where reporter_id = uid));
end $$;

-- Erases everything a member made in the community (also from the main website). The sign-in itself is removed too,
-- unless it is a staff account or something else in this database still needs it.
-- The page deletes the member's uploaded pictures first (Supabase only allows that through the storage API).
create or replace function public.community_delete_me()
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); used boolean := false;
begin
  if uid is null then raise exception 'Please sign in first'; end if;
  delete from public.community_profiles where user_id = uid;   -- everything else follows (cascade)
  if exists (select 1 from public.editors where user_id = uid) then return 'community_deleted'; end if;
  if to_regclass('public.mail_profiles') is not null then
    execute 'select exists (select 1 from public.mail_profiles where id = $1)' into used using uid;
  end if;
  if used then return 'community_deleted'; end if;
  begin
    delete from auth.users where id = uid;
  exception when others then return 'community_deleted';
  end;
  return 'account_deleted';
end $$;

-- expired text-only stories are removed (stories with a picture are removed by their author's page, with the picture)
create or replace function public.community_cleanup()
returns void language sql security definer set search_path = public as $$
  delete from public.community_stories where expires_at < now() and image_url is null
$$;

-- ---------------------------------------------------------------- publishing on the main website (admins)
create or replace function public.community_esc(t text)
returns text language sql immutable as $$
  select replace(replace(replace(replace(replace(t, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;')
$$;

-- links, bold and italic, on text that is ALREADY escaped
create or replace function public.community_inline(t text)
returns text language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(t,
    '\[([^]\n]{1,200})\]\((https?://[^ ()*\n]+)\)', '<a href="\2" target="_blank" rel="noopener noreferrer nofollow ugc">\1</a>', 'g'),
    '\*\*([^*\n]+)\*\*', '<strong>\1</strong>', 'g'),
    '\*([^*\n]+)\*', '<em>\1</em>', 'g')
$$;

-- The small formatting language of posts turned into HTML. Everything is escaped first, so a post can never carry code.
create or replace function public.community_html(p_body text)
returns text language plpgsql immutable set search_path = public as $$
declare b text; out text := ''; m text[];
begin
  foreach b in array regexp_split_to_array(replace(coalesce(p_body, ''), E'\r', ''), E'\n[ \t]*\n') loop
    b := btrim(b, E' \t\n');
    continue when b = '';
    m := regexp_match(b, '^!\[([^]\n]{0,150})\]\(([^ )\n]+)\)$');
    if m is not null and public.community_image_ok(m[2]) then
      out := out || '<figure><img src="' || public.community_esc(m[2]) || '" alt="' || public.community_esc(m[1]) || '"></figure>';
    elsif b ~ '^## [^\n]+$' then
      out := out || '<h2>' || public.community_inline(public.community_esc(substr(b, 4))) || '</h2>';
    elsif b ~ '^(> ?[^\n]*)(\n> ?[^\n]*)*$' then
      out := out || '<blockquote><p>' || replace(public.community_inline(public.community_esc(regexp_replace(b, '(^|\n)> ?', '\1', 'g'))), E'\n', '<br>') || '</p></blockquote>';
    elsif b ~ '^(- [^\n]*)(\n- [^\n]*)*$' then
      out := out || '<ul><li>' || replace(public.community_inline(public.community_esc(regexp_replace(b, '(^|\n)- ', '\1', 'g'))), E'\n', '</li><li>') || '</li></ul>';
    else
      out := out || '<p>' || replace(public.community_inline(public.community_esc(b)), E'\n', '<br>') || '</p>';
    end if;
  end loop;
  return out;
end $$;

create or replace function public.community_promote(p_post uuid, p_category text)
returns text language plpgsql security definer set search_path = public as $$
declare p public.community_posts; d jsonb; base text; who text; hide boolean; html text; s text; aid text;
begin
  if public.editor_role() is distinct from 'admin' then raise exception 'Only admins can publish on the main website'; end if;
  select * into p from public.community_posts where id = p_post for update;
  if p.id is null or p.status <> 'published' or p.hidden then raise exception 'That post is not published in the community'; end if;
  if not p.allow_main_site then raise exception 'The author has not given permission to publish this on the main website'; end if;
  select data into d from public.site_settings where id = 1;
  base := rtrim(coalesce(d ->> 'base_url', ''), '/');
  hide := coalesce((d #>> '{privacy,hide_authors}')::boolean, false) or coalesce((d #>> '{privacy,lockdown}')::boolean, false);
  select display_name into who from public.community_profiles where user_id = p.author_id;
  html := public.community_html(p.body);
  if base ~ '^https://' then
    html := html || '<p><em><a href="' || public.community_esc(base) || '/community/index.html#/p/' || p.id ||
            '">First published in the community. Like and comment there.</a></em></p>';
  end if;

  if p.article_id is not null and exists (select 1 from public.articles where id = p.article_id) then
    update public.articles set title = p.title, subtitle = p.subtitle, content = html, image_url = p.cover_url,
      category = coalesce(nullif(trim(p_category), ''), category), author_name = case when hide then null else who end,
      status = 'published', taken_down = false where id = p.article_id;
    aid := p.article_id;
  else
    s := trim(both '-' from left(regexp_replace(lower(p.title), '[^[:alnum:]]+', '-', 'g'), 80));
    s := coalesce(nullif(s, ''), 'community') || '-' || left(replace(p.id::text, '-', ''), 8);
    insert into public.articles (slug, title, subtitle, content, content_type, category, image_url, author_name, status, published_at)
    values (s, p.title, p.subtitle, html, 'rich', coalesce(nullif(trim(p_category), ''), 'Community'), p.cover_url,
            case when hide then null else who end, 'published', now())
    returning id into aid;
  end if;
  update public.community_posts set article_id = aid, site_published_at = now() where id = p.id;
  return aid;
end $$;

create or replace function public.community_unpromote(p_post uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.editor_role() is distinct from 'admin' then raise exception 'Only admins can change the main website'; end if;
  update public.articles set taken_down = true where id = (select article_id from public.community_posts where id = p_post);
  update public.community_posts set site_published_at = null where id = p_post;
end $$;

-- ---------------------------------------------------------------- moderation (admins and editors)
create or replace function public.community_moderate(p_type text, p_id uuid, p_hide boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.community_staff() then raise exception 'Only editors and admins can moderate'; end if;
  if p_hide and char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Please say why (the author sees this)'; end if;
  if p_type = 'post' then update public.community_posts set hidden = p_hide, hidden_reason = case when p_hide then left(p_reason, 500) end where id = p_id;
  elsif p_type = 'story' then update public.community_stories set hidden = p_hide, hidden_reason = case when p_hide then left(p_reason, 500) end where id = p_id;
  elsif p_type = 'comment' then update public.community_comments set hidden = p_hide where id = p_id;
  elsif p_type = 'profile' then
    if p_hide and exists (select 1 from public.editors where user_id = p_id) then raise exception 'Team members cannot be blocked here'; end if;
    update public.community_profiles set banned = p_hide, banned_reason = case when p_hide then left(p_reason, 500) end where user_id = p_id;
  else raise exception 'Unknown type';
  end if;
  update public.community_reports set status = 'resolved' where target_type = p_type and target_id = p_id;
end $$;

create or replace function public.community_report_queue()
returns table (id uuid, target_type text, target_id uuid, reason text, created_at timestamptz, excerpt text, post_id uuid)
language plpgsql security definer stable set search_path = public as $$
begin
  if not public.community_staff() then raise exception 'Only editors and admins can see reports'; end if;
  return query
    select r.id, r.target_type, r.target_id, r.reason, r.created_at,
      left(case r.target_type
        when 'post' then (select p.title from public.community_posts p where p.id = r.target_id)
        when 'story' then (select s.body from public.community_stories s where s.id = r.target_id)
        when 'comment' then (select c.body from public.community_comments c where c.id = r.target_id)
        else (select '@' || u.handle from public.community_profiles u where u.user_id = r.target_id) end, 200),
      case r.target_type when 'post' then r.target_id
        when 'comment' then (select c.post_id from public.community_comments c where c.id = r.target_id) end
    from public.community_reports r where r.status = 'open' order by r.created_at limit 100;
end $$;

create or replace function public.community_report_close(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.community_staff() then raise exception 'Only editors and admins can close reports'; end if;
  update public.community_reports set status = 'resolved' where id = p_id;
end $$;

-- article categories, for the admin's "publish on the website" menu
create or replace function public.community_categories()
returns setof text language sql security definer stable set search_path = public as $$
  select distinct category from public.articles where public.editor_role() = 'admin' and not coalesce(taken_down, false) order by 1
$$;

revoke execute on function public.community_guard(), public.community_count(), public.community_takedown() from public, anon, authenticated;
revoke execute on function public.community_join(text, text, boolean, boolean, boolean, text), public.community_me(), public.community_export(),
  public.community_delete_me(), public.community_cleanup(), public.community_promote(uuid, text), public.community_unpromote(uuid),
  public.community_moderate(text, uuid, boolean, text), public.community_report_queue(), public.community_report_close(uuid),
  public.community_categories() from public, anon;
grant execute on function public.community_join(text, text, boolean, boolean, boolean, text), public.community_me(), public.community_export(),
  public.community_delete_me(), public.community_cleanup(), public.community_promote(uuid, text), public.community_unpromote(uuid),
  public.community_moderate(text, uuid, boolean, text), public.community_report_queue(), public.community_report_close(uuid),
  public.community_categories() to authenticated;
grant execute on function public.community_member(), public.community_staff() to anon, authenticated;

-- ---------------------------------------------------------------- pictures
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('community', 'community', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "community: members upload to own folder" on storage.objects;
create policy "community: members upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'community' and (storage.foldername(name))[1] = auth.uid()::text and public.community_member());
drop policy if exists "community: list own folder" on storage.objects;
create policy "community: list own folder" on storage.objects for select to authenticated
  using (bucket_id = 'community' and ((storage.foldername(name))[1] = auth.uid()::text or public.community_staff()));
drop policy if exists "community: delete own or moderate" on storage.objects;
create policy "community: delete own or moderate" on storage.objects for delete to authenticated
  using (bucket_id = 'community' and ((storage.foldername(name))[1] = auth.uid()::text or public.community_staff()));
