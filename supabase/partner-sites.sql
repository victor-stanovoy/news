-- SparkNews partner websites: their own staff, limited to their own site. Run once in the Supabase SQL Editor,
-- after schema.sql, partners.sql, settings.sql and training.sql. Safe to run again.
--
-- Partner staff are NOT in public.editors, so editor_role() is empty for them and no existing staff rule lets them in.
-- The rules below give them their own partner's stories and design, and nothing else.

create table if not exists public.partner_staff (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  slug       text not null check (slug ~ '^[a-z0-9-]{1,40}$'),
  role       text not null check (role in ('manager', 'editor', 'writer')),
  name       text,
  created_at timestamptz not null default now()
);
alter table public.partner_staff enable row level security;
revoke all on public.partner_staff from anon, authenticated;   -- only through the functions below

alter table public.temp_passwords add column if not exists must_change boolean not null default false;

create or replace function public.partner_exists(p_slug text)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.site_settings s, jsonb_array_elements(coalesce(s.data -> 'partners', '[]'::jsonb)) p
                  where s.id = 1 and p ->> 'slug' = p_slug)
$$;

-- the caller's partner and role; nothing while a temporary password is unchanged, or if the partner was removed
create or replace function public.partner_slug()
returns text language sql security definer stable set search_path = public as $$
  select s.slug from public.partner_staff s
   where s.user_id = auth.uid() and public.partner_exists(s.slug)
     and not exists (select 1 from public.temp_passwords t where t.user_id = s.user_id and t.must_change)
$$;
create or replace function public.partner_role()
returns text language sql security definer stable set search_path = public as $$
  select s.role from public.partner_staff s where s.user_id = auth.uid() and s.slug = public.partner_slug()
$$;
create or replace function public.partner_manages(p_slug text)
returns boolean language sql security definer stable set search_path = public as $$
  select coalesce(public.editor_role() = 'admin', false)
      or coalesce(public.partner_role() = 'manager' and public.partner_slug() = p_slug, false)
$$;

create or replace function public.partner_me()
returns table (slug text, role text, name text, must_change boolean)
language sql security definer stable set search_path = public as $$
  select s.slug, s.role, s.name, coalesce(t.must_change, false)
    from public.partner_staff s left join public.temp_passwords t on t.user_id = s.user_id
   where s.user_id = auth.uid()
$$;

create or replace function public.password_changed()
returns boolean language plpgsql security definer set search_path = public as $$
declare now_hash text; temp_hash text;
begin
  select encrypted_password into now_hash from auth.users where id = auth.uid();
  select hash into temp_hash from public.temp_passwords where user_id = auth.uid();
  if temp_hash is not null and now_hash = temp_hash then return false; end if;
  update public.editors set must_change_password = false where user_id = auth.uid();
  update public.temp_passwords set must_change = false where user_id = auth.uid();
  return true;
end $$;

-- ---------------------------------------------------------------- stories
drop policy if exists "articles: partner read" on public.articles;
create policy "articles: partner read" on public.articles for select to authenticated
  using (partner_label = public.partner_slug() and (public.partner_role() in ('manager', 'editor') or created_by = auth.uid()));
drop policy if exists "articles: partner insert" on public.articles;
create policy "articles: partner insert" on public.articles for insert to authenticated
  with check (partner_label = public.partner_slug() and (public.partner_role() in ('manager', 'editor') or status = 'draft'));
drop policy if exists "articles: partner update" on public.articles;
create policy "articles: partner update" on public.articles for update to authenticated
  using (partner_label = public.partner_slug()
         and (public.partner_role() in ('manager', 'editor') or (created_by = auth.uid() and status = 'draft')))
  with check (partner_label = public.partner_slug() and (public.partner_role() in ('manager', 'editor') or status = 'draft'));

-- whatever a partner's staff send, the story stays on their own website and carries nothing that reaches outside it
create or replace function public.partner_articles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare mine text := public.partner_slug(); u text;
begin
  if auth.uid() is null or public.editor_role() is not null or mine is null then return new; end if;
  if coalesce(new.content_type, 'rich') <> 'rich' then raise exception 'Partner websites can only publish normal articles'; end if;
  -- some of these columns come from optional SQL files; jsonb_populate_record skips the ones this database does not have
  new := jsonb_populate_record(new, jsonb_build_object(
    'partner_label', mine, 'partner_mode', 'hide', 'translations', '{}'::jsonb, 'series_id', null, 'series_order', null,
    'is_live_update', false, 'live_updates', '[]'::jsonb, 'school_only', false, 'author_verified', false,
    'taken_down', case when tg_op = 'UPDATE' then to_jsonb(old) -> 'taken_down' else 'false'::jsonb end,   -- only SparkNews can lift a takedown
    'views', case when tg_op = 'UPDATE' then to_jsonb(old) -> 'views' else '0'::jsonb end));
  if coalesce(new.image_url, '') <> '' and new.image_url !~ '^https://' then raise exception 'Image addresses must start with https://'; end if;
  for u in select jsonb_array_elements_text(coalesce(new.additional_images, '[]'::jsonb)) loop
    if u !~ '^https://' then raise exception 'Image addresses must start with https://'; end if;
  end loop;
  return new;
end $$;
drop trigger if exists articles_partner_guard on public.articles;
create trigger articles_partner_guard before insert or update on public.articles
  for each row execute function public.partner_articles_guard();

drop policy if exists "images: partner upload" on storage.objects;
create policy "images: partner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and public.partner_slug() is not null and lower(name) ~ '\.(png|jpe?g|gif|webp)$');

-- ---------------------------------------------------------------- their staff
create or replace function public.partner_staff_list(p_slug text)
returns table (user_id uuid, email text, role text, name text, must_change boolean, can_reset boolean)
language plpgsql security definer stable set search_path = public as $$
begin
  if not public.partner_manages(p_slug) then raise exception 'Only admins and this website''s manager can see its staff'; end if;
  return query
    select s.user_id, u.email::text, s.role, s.name, coalesce(t.must_change, false),
           -- never for SparkNews team members: their accounts are managed on the Team page
           ((t.user_id is not null or u.last_sign_in_at is null)
             and not exists (select 1 from public.editors e where e.user_id = s.user_id))
      from public.partner_staff s join auth.users u on u.id = s.user_id
      left join public.temp_passwords t on t.user_id = s.user_id
     where s.slug = p_slug order by s.role, u.email;
end $$;

create or replace function public.partner_staff_set(p_slug text, p_email text, p_role text, p_name text default null)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid; cur record; admin boolean := coalesce(public.editor_role() = 'admin', false);
begin
  if not public.partner_manages(p_slug) then raise exception 'Only admins and this website''s manager can manage its staff'; end if;
  if not public.partner_exists(p_slug) then raise exception 'Unknown partner website'; end if;
  if p_role not in ('manager', 'editor', 'writer') then raise exception 'Unknown role'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No account with that email yet. Add them with a temporary password.'; end if;
  select * into cur from public.partner_staff where user_id = uid;
  if cur.user_id is not null and cur.slug <> p_slug then raise exception 'This person already works for another partner website'; end if;
  if not admin and (p_role = 'manager' or cur.role = 'manager') then raise exception 'Only SparkNews admins can appoint or change managers'; end if;
  insert into public.partner_staff (user_id, slug, role, name) values (uid, p_slug, p_role, nullif(trim(p_name), ''))
  on conflict (user_id) do update set role = excluded.role, name = coalesce(excluded.name, public.partner_staff.name);
end $$;

create or replace function public.partner_staff_remove(p_slug text, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.partner_manages(p_slug) then raise exception 'Only admins and this website''s manager can manage its staff'; end if;
  if coalesce(public.editor_role() <> 'admin', true)
     and exists (select 1 from public.partner_staff where user_id = p_user and role = 'manager') then
    raise exception 'Only SparkNews admins can remove a manager';
  end if;
  delete from public.partner_staff where user_id = p_user and slug = p_slug;
end $$;

-- used only by the team-accounts function (server key)
create or replace function public.account_provision_partner(p_user uuid, p_slug text, p_role text, p_name text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.partner_staff (user_id, slug, role, name) values (p_user, p_slug, p_role, nullif(trim(p_name), ''))
  on conflict (user_id) do update set role = excluded.role, name = coalesce(excluded.name, public.partner_staff.name);
  insert into public.temp_passwords (user_id, hash, must_change)
    select id, encrypted_password, true from auth.users where id = p_user
  on conflict (user_id) do update set hash = excluded.hash, must_change = true, created_at = now();
end $$;

-- ---------------------------------------------------------------- their design
-- Saves one partner's entry. Managers can change how it looks and reads; the address, access and main-site behaviour are admin only.
create or replace function public.partner_site_save(p_slug text, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare keys text[] := array['tagline','about','footer','contact','accent','logo','font','header','welcome','notice','menu','pages',
                             'sections','home_sections','social','content','powered'];
        clean jsonb;
begin
  if not public.partner_manages(p_slug) then raise exception 'Only admins and this website''s manager can change it'; end if;
  if not public.partner_exists(p_slug) then raise exception 'Unknown partner website'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data) > 200000 then raise exception 'Too much content'; end if;
  if public.editor_role() = 'admin' then keys := keys || array['name','url','main','protect']; end if;
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into clean from jsonb_each(p_data) as t(k, v) where k = any (keys);
  update public.site_settings set updated_at = now(), updated_by = auth.uid(),
    data = jsonb_set(data, '{partners}', (select jsonb_agg(case when p ->> 'slug' = p_slug then p || clean else p end order by n)
                                            from jsonb_array_elements(data -> 'partners') with ordinality as x(p, n)))
   where id = 1;
  begin
    if to_regprocedure('public.fire_rebuild()') is not null then execute 'select public.fire_rebuild()'; end if;
  exception when others then null; end;
end $$;

create or replace function public.partner_site_add(p_slug text, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.editor_role() is distinct from 'admin' then raise exception 'Admins only'; end if;
  if p_slug !~ '^[a-z0-9][a-z0-9-]{0,39}$' then raise exception 'The address may use small letters, numbers and dashes'; end if;
  if public.partner_exists(p_slug) then raise exception 'That address is taken'; end if;
  update public.site_settings set updated_at = now(), updated_by = auth.uid(),
    data = jsonb_set(coalesce(data, '{}'::jsonb), '{partners}', coalesce(data -> 'partners', '[]'::jsonb)
             || jsonb_build_object('slug', p_slug, 'name', left(coalesce(nullif(trim(p_name), ''), p_slug), 80), 'url', '', 'main', 'hide'))
   where id = 1;
end $$;

create or replace function public.partner_site_remove(p_slug text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.editor_role() is distinct from 'admin' then raise exception 'Admins only'; end if;
  update public.site_settings set updated_at = now(), updated_by = auth.uid(),
    data = jsonb_set(data, '{partners}', (select coalesce(jsonb_agg(p order by n), '[]'::jsonb)
                                            from jsonb_array_elements(data -> 'partners') with ordinality as x(p, n) where p ->> 'slug' <> p_slug))
   where id = 1;
  delete from public.partner_staff where slug = p_slug;
  delete from public.partner_secrets where slug = p_slug;
end $$;

revoke execute on function public.partner_me(), public.partner_staff_list(text), public.partner_staff_set(text, text, text, text),
  public.partner_staff_remove(text, uuid), public.partner_site_save(text, jsonb), public.partner_site_add(text, text),
  public.partner_site_remove(text), public.password_changed() from public, anon;
grant execute on function public.partner_me(), public.partner_staff_list(text), public.partner_staff_set(text, text, text, text),
  public.partner_staff_remove(text, uuid), public.partner_site_save(text, jsonb), public.partner_site_add(text, text),
  public.partner_site_remove(text), public.password_changed() to authenticated;
revoke execute on function public.account_provision_partner(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.account_provision_partner(uuid, text, text, text) to service_role;
