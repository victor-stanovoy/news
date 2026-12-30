-- SparkNews team accounts: trainee roles, the required journalism course, and temporary passwords.
-- Run once in the Supabase SQL Editor. Safe to run again. Needs schema.sql (and archive.sql, if you use it) first.
--
-- A trainee, and anyone still on a temporary password, has NO rights in the database: editor_role() returns nothing for
-- them, so every existing rule ("admin", "editor", "writer") refuses them without having to be changed one by one.

alter table public.editors drop constraint if exists editors_role_check;
alter table public.editors add constraint editors_role_check
  check (role in ('admin', 'editor', 'writer', 'admin_trainee', 'editor_trainee', 'writer_trainee'));
alter table public.editors add column if not exists must_change_password boolean not null default false;
alter table public.editors add column if not exists training jsonb not null default '[]'::jsonb;   -- ids of passed lessons
alter table public.editors add column if not exists training_done_at timestamptz;

create or replace function public.editor_role()
returns text language sql security definer stable set search_path = public as $$
  select role from public.editors
   where user_id = auth.uid() and role in ('admin', 'editor', 'writer') and not must_change_password
$$;

-- the staff archive only checked a flag that is on by default: now it also needs a real role
create or replace function public.archive_allowed()
returns boolean language sql security definer stable set search_path = public as $$
  select public.editor_role() is not null
     and coalesce((select (to_jsonb(e) ->> 'archive_access')::boolean from public.editors e where e.user_id = auth.uid()), false)
$$;

-- remembers the temporary password's hash, to know whether it was really changed. No policies: nobody can read it from outside.
create table if not exists public.temp_passwords (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  hash       text not null,
  created_at timestamptz not null default now()
);
alter table public.temp_passwords enable row level security;
revoke all on public.temp_passwords from anon, authenticated;

-- ---------------------------------------------------------------- team page (admins)
create or replace function public.team_set(p_email text, p_role text, p_name text default null)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid; old_role text;
begin
  if public.editor_role() is distinct from 'admin' then raise exception 'Admins only'; end if;
  if p_role not in ('admin', 'editor', 'writer', 'admin_trainee', 'editor_trainee', 'writer_trainee') then
    raise exception 'Unknown role';
  end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No account with that email yet. Add them with a temporary password.'; end if;
  select role into old_role from public.editors where user_id = uid;
  if old_role = 'admin' and p_role <> 'admin' and (select count(*) from public.editors where role = 'admin') <= 1 then
    raise exception 'There must always be at least one admin';
  end if;
  insert into public.editors (user_id, role, name) values (uid, p_role, nullif(trim(p_name), ''))
  on conflict (user_id) do update set role = excluded.role, name = coalesce(excluded.name, public.editors.name);
  -- moving a full member back to trainee means taking the course again
  if old_role in ('admin', 'editor', 'writer') and p_role like '%\_trainee' then
    update public.editors set training = '[]'::jsonb, training_done_at = null where user_id = uid;
  end if;
end $$;

create or replace function public.team_members()
returns table (user_id uuid, email text, role text, name text, must_change_password boolean,
               lessons_done int, training_done_at timestamptz, can_reset boolean)
language plpgsql security definer stable set search_path = public as $$
begin
  if public.editor_role() is distinct from 'admin' then raise exception 'Admins only'; end if;
  return query
    select e.user_id, u.email::text, e.role, e.name, e.must_change_password, jsonb_array_length(e.training),
           e.training_done_at,
           (t.user_id is not null or u.last_sign_in_at is null)
      from public.editors e join auth.users u on u.id = e.user_id
      left join public.temp_passwords t on t.user_id = e.user_id
     order by e.role, u.email;
end $$;
revoke execute on function public.team_members() from public, anon;
grant execute on function public.team_members() to authenticated;

-- ---------------------------------------------------------------- what a signed-in person may do for themselves
create or replace function public.training_pass(p_lesson text, p_finished boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_lesson !~ '^[a-z0-9-]{1,40}$' then raise exception 'Unknown lesson'; end if;
  update public.editors set
    training = case when training ? p_lesson or jsonb_array_length(training) >= 100 then training
                    else training || to_jsonb(p_lesson) end,
    training_done_at = case when p_finished then coalesce(training_done_at, now()) else training_done_at end
  where user_id = auth.uid() and not must_change_password;
end $$;
revoke execute on function public.training_pass(text, boolean) from public, anon;
grant execute on function public.training_pass(text, boolean) to authenticated;

-- only succeeds once the stored password really is different from the temporary one
create or replace function public.password_changed()
returns boolean language plpgsql security definer set search_path = public as $$
declare now_hash text; temp_hash text;
begin
  select encrypted_password into now_hash from auth.users where id = auth.uid();
  select hash into temp_hash from public.temp_passwords where user_id = auth.uid();
  if temp_hash is not null and now_hash = temp_hash then return false; end if;
  update public.editors set must_change_password = false where user_id = auth.uid();
  return true;
end $$;
revoke execute on function public.password_changed() from public, anon;
grant execute on function public.password_changed() to authenticated;

-- ---------------------------------------------------------------- used only by the "team-accounts" function (server key)
create or replace function public.account_lookup(p_email text)
returns table (user_id uuid, can_reset boolean)
language sql security definer stable set search_path = public as $$
  select u.id, (t.user_id is not null or u.last_sign_in_at is null)
    from auth.users u left join public.temp_passwords t on t.user_id = u.id
   where lower(u.email) = lower(trim(p_email))
$$;

create or replace function public.account_provision(p_user uuid, p_role text, p_name text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.editors (user_id, role, name, must_change_password)
    values (p_user, p_role, nullif(trim(p_name), ''), true)
  on conflict (user_id) do update set role = excluded.role, name = coalesce(excluded.name, public.editors.name),
    must_change_password = true;
  insert into public.temp_passwords (user_id, hash)
    select id, encrypted_password from auth.users where id = p_user
  on conflict (user_id) do update set hash = excluded.hash, created_at = now();
end $$;

revoke execute on function public.account_lookup(text), public.account_provision(uuid, text, text) from public, anon, authenticated;
grant execute on function public.account_lookup(text), public.account_provision(uuid, text, text) to service_role;
