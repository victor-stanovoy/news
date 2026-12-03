-- SparkNews Policy Book editor: edited / added / removed sections of /policy-book/ (admins only).
-- Run once in the Supabase SQL Editor. Safe to run again. Needs schema.sql first.
-- The original text stays in the repository file policy-book/index.html; the website build lays these rows over it.

create table if not exists public.policy_sections (
  id         text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  group_id   text check (group_id is null or group_id ~ '^[a-z0-9][a-z0-9-]{1,60}$'),   -- only for brand-new sections: which chapter they belong to
  html       text not null default '' check (char_length(html) <= 200000),
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.policy_sections enable row level security;
drop policy if exists "policy: public read" on public.policy_sections;
create policy "policy: public read" on public.policy_sections for select to anon, authenticated using (true);
revoke all on public.policy_sections from anon, authenticated;
grant select on public.policy_sections to anon, authenticated;       -- writing only through the functions below

create or replace function public.policy_save(p_id text, p_group text, p_html text, p_deleted boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.editor_role() is distinct from 'admin' then raise exception 'Only admins can edit the policy book'; end if;
  if coalesce(p_deleted, false) = false and p_html !~* '^\s*<section\M' then raise exception 'A section must start with <section'; end if;
  if p_html ~* '<script' then raise exception 'Scripts are not allowed in the policy book'; end if;
  insert into public.policy_sections (id, group_id, html, deleted, updated_at, updated_by)
  values (p_id, nullif(p_group, ''), coalesce(p_html, ''), coalesce(p_deleted, false), now(), auth.uid())
  on conflict (id) do update set html = excluded.html, deleted = excluded.deleted, group_id = coalesce(excluded.group_id, public.policy_sections.group_id), updated_at = now(), updated_by = auth.uid();
  begin
    if to_regprocedure('public.fire_rebuild()') is not null then execute 'select public.fire_rebuild()'; end if;
  exception when others then null;
  end;
end $$;
revoke execute on function public.policy_save(text, text, text, boolean) from public, anon;
grant execute on function public.policy_save(text, text, text, boolean) to authenticated;

create or replace function public.policy_reset(p_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.editor_role() is distinct from 'admin' then raise exception 'Only admins can edit the policy book'; end if;
  delete from public.policy_sections where id = p_id;
  begin
    if to_regprocedure('public.fire_rebuild()') is not null then execute 'select public.fire_rebuild()'; end if;
  exception when others then null;
  end;
end $$;
revoke execute on function public.policy_reset(text) from public, anon;
grant execute on function public.policy_reset(text) to authenticated;

-- series also appear on the website: rebuild after they change too
create or replace function public.notify_rebuild_any()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is not null then perform public.fire_rebuild(); end if;
  return null;
end $$;
revoke all on function public.notify_rebuild_any() from public, anon, authenticated;
do $$ begin
  if to_regclass('public.article_series') is not null then
    drop trigger if exists article_series_rebuild on public.article_series;
    create trigger article_series_rebuild after insert or update or delete on public.article_series
      for each statement execute function public.notify_rebuild_any();
  end if;
end $$;
