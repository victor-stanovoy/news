-- SparkNews: SCHOOL ACCESS. Run once in the Supabase SQL Editor. Safe to run again.
-- Articles and archive items marked "School only" are never published on the website and cannot be read with the public key.
-- A reader proves they own an allowed school email address (a 6-digit code is emailed to them), and only then does the database hand over the text.
-- Which addresses are allowed is set in the editor: Settings > School access.

alter table public.articles add column if not exists school_only boolean not null default false;
do $$ begin
  if not has_table_privilege('anon', 'public.articles', 'select') then execute 'grant select (school_only) on public.articles to anon'; end if;
end $$;

-- The public policy no longer shows school-only articles to the world (staff still see them through their own policy).
drop policy if exists "articles: public reads live ones" on public.articles;
create policy "articles: public reads live ones" on public.articles for select to anon, authenticated
  using (coalesce(taken_down, false) = false and not coalesce(school_only, false)
         and (status = 'published' or (status = 'scheduled' and scheduled_publish_at <= now())));

-- Archive items get a third kind of visibility: 'school'.
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.archive_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%scope%' loop
    execute format('alter table public.archive_items drop constraint %I', c);
  end loop;
end $$;
alter table public.archive_items add constraint archive_items_scope_check check (scope in ('public', 'staff', 'school'));

-- One-time codes and sessions. Only the server functions can touch these (no access for the public key).
create table if not exists public.school_codes (
  email        text primary key,
  code_hash    text not null,
  expires_at   timestamptz not null,
  attempts     int not null default 0,
  window_start timestamptz not null default now(),
  sent_count   int not null default 1
);
create table if not exists public.school_sessions (
  token_hash text primary key,
  email      text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table public.school_codes enable row level security;
alter table public.school_sessions enable row level security;
revoke all on public.school_codes, public.school_sessions from anon, authenticated;

create or replace function public.school_email(p_token text)
returns text language sql security definer stable set search_path = public, extensions as $$
  select email from public.school_sessions
   where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and expires_at > now()
$$;

-- Headlines and summaries of school-only articles, so the website can show them with a "school only" lock (never the text).
create or replace function public.school_teasers()
returns setof jsonb language sql security definer stable set search_path = public as $$
  select to_jsonb(a) - 'content' - 'additional_images' - 'translations' - 'live_updates'
    from public.articles a
   where a.school_only and coalesce(a.taken_down, false) = false
     and (a.status = 'published' or (a.status = 'scheduled' and a.scheduled_publish_at <= now()))
$$;

create or replace function public.school_article(p_token text, p_slug text)
returns jsonb language plpgsql security definer stable set search_path = public, extensions as $$
declare r jsonb;
begin
  if public.school_email(p_token) is null then return null; end if;
  select jsonb_build_object('content', a.content, 'extra', coalesce(a.additional_images, '[]')) into r
    from public.articles a
   where a.slug = p_slug and a.school_only and coalesce(a.taken_down, false) = false and a.status in ('published', 'scheduled');
  return r;
end $$;

create or replace function public.school_archive(p_token text)
returns table (id uuid, title text, description text, url text, kind text, year int, tags text)
language plpgsql security definer stable set search_path = public, extensions as $$
begin
  if public.school_email(p_token) is null then return; end if;
  return query select i.id, i.title, i.description, i.url, i.kind, i.year, i.tags from public.archive_items i where i.scope = 'school' order by i.year desc nulls last, i.created_at desc;
end $$;

grant execute on function public.school_email(text), public.school_teasers(), public.school_article(text, text), public.school_archive(text) to anon, authenticated;
