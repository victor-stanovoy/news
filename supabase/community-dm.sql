-- Direct messages and member-made groups. Run after community.sql and the social migration.
-- NOT yet applied to the live project: the app keeps the public topic chats until it is.
begin;
create table public.dm_threads (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  name text check (name is null or char_length(trim(name)) between 1 and 60),
  pair text unique,
  created_by uuid references public.community_profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create table public.dm_members (
  thread_id uuid not null references public.dm_threads(id) on delete cascade,
  user_id uuid not null references public.community_profiles(user_id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);
create index dm_members_user on public.dm_members (user_id);
create table public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.dm_threads(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.community_profiles(user_id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index dm_messages_thread on public.dm_messages (thread_id, created_at desc);
create index dm_messages_author on public.dm_messages (author_id, created_at desc);
create table public.dm_blocks (
  user_id uuid not null references public.community_profiles(user_id) on delete cascade,
  target uuid not null references public.community_profiles(user_id) on delete cascade,
  primary key (user_id, target)
);
alter table public.dm_threads enable row level security;
alter table public.dm_members enable row level security;
alter table public.dm_messages enable row level security;
alter table public.dm_blocks enable row level security;
revoke all on public.dm_threads, public.dm_members, public.dm_messages, public.dm_blocks from anon, authenticated;
create function public.dm_is_member(p_thread uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.dm_members where thread_id = p_thread and user_id = auth.uid()) $$;
create function public.dm_may(p_user uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select p_user <> auth.uid()
    and exists (select 1 from public.community_profiles where user_id = p_user and not banned)
    and exists (select 1 from public.community_follows where user_id = p_user and target = auth.uid())
    and not exists (select 1 from public.dm_blocks where (user_id = p_user and target = auth.uid()) or (user_id = auth.uid() and target = p_user)) $$;
revoke all on function public.dm_is_member(uuid), public.dm_may(uuid) from public, anon, authenticated;
grant execute on function public.dm_is_member(uuid) to authenticated;
grant select on public.dm_threads, public.dm_members, public.dm_messages, public.dm_blocks to authenticated;
grant insert (thread_id, body) on public.dm_messages to authenticated;
grant delete on public.dm_messages to authenticated;
grant insert (user_id, target), delete on public.dm_blocks to authenticated;
create policy "dm threads: members" on public.dm_threads for select to authenticated using (public.dm_is_member(id));
create policy "dm members: members" on public.dm_members for select to authenticated using (public.dm_is_member(thread_id));
create policy "dm messages: members read" on public.dm_messages for select to authenticated using (public.dm_is_member(thread_id));
create policy "dm messages: members write" on public.dm_messages for insert to authenticated with check (author_id = auth.uid() and public.community_member() and public.dm_is_member(thread_id));
create policy "dm messages: delete own" on public.dm_messages for delete to authenticated using (author_id = auth.uid());
create policy "dm blocks: own" on public.dm_blocks for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create function public.dm_guard() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare t public.dm_threads; other uuid;
begin
  if (select count(*) from public.dm_messages where author_id = new.author_id and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'You are sending messages too fast. Please wait a moment.'; end if;
  select * into t from public.dm_threads where id = new.thread_id;
  if not t.is_group then
    select user_id into other from public.dm_members where thread_id = new.thread_id and user_id <> new.author_id;
    if other is null or exists (select 1 from public.dm_blocks where (user_id = other and target = new.author_id) or (user_id = new.author_id and target = other)) then
      raise exception 'You cannot send messages in this chat'; end if;
  end if;
  new.created_at := now();
  update public.dm_threads set last_at = now() where id = new.thread_id;
  update public.dm_members set last_read_at = now() where thread_id = new.thread_id and user_id = new.author_id;
  return new;
end $$;
revoke all on function public.dm_guard() from public, anon, authenticated;
create trigger dm_guard before insert on public.dm_messages for each row execute function public.dm_guard();
create function public.dm_open(p_user uuid) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare k text; t uuid;
begin
  if not public.community_member() then raise exception 'Please join the community first'; end if;
  k := least(auth.uid()::text, p_user::text) || ':' || greatest(auth.uid()::text, p_user::text);
  select id into t from public.dm_threads where pair = k;
  if t is not null then return t; end if;
  if not public.dm_may(p_user) then raise exception 'You can message people who follow you'; end if;
  insert into public.dm_threads (pair, created_by) values (k, auth.uid()) returning id into t;
  insert into public.dm_members (thread_id, user_id) values (t, auth.uid()), (t, p_user);
  return t;
end $$;
create function public.dm_create_group(p_name text, p_members uuid[]) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare t uuid; u uuid;
begin
  if not public.community_member() then raise exception 'Please join the community first'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 1 then raise exception 'Please give the group a name'; end if;
  if coalesce(array_length(p_members, 1), 0) not between 1 and 49 then raise exception 'Choose between 1 and 49 people'; end if;
  if (select count(*) from public.dm_threads where created_by = auth.uid() and is_group and created_at > now() - interval '1 day') >= 5 then raise exception 'You can create 5 groups a day'; end if;
  insert into public.dm_threads (is_group, name, created_by) values (true, left(trim(p_name), 60), auth.uid()) returning id into t;
  insert into public.dm_members (thread_id, user_id) values (t, auth.uid());
  foreach u in array p_members loop
    if not public.dm_may(u) then raise exception 'You can only add people who follow you'; end if;
    insert into public.dm_members (thread_id, user_id) values (t, u) on conflict do nothing;
  end loop;
  return t;
end $$;
create function public.dm_add(p_thread uuid, p_user uuid) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from public.dm_threads where id = p_thread and is_group and created_by = auth.uid()) then raise exception 'Only the person who made the group can add people'; end if;
  if (select count(*) from public.dm_members where thread_id = p_thread) >= 50 then raise exception 'A group can have 50 people'; end if;
  if not public.dm_may(p_user) then raise exception 'You can only add people who follow you'; end if;
  insert into public.dm_members (thread_id, user_id) values (p_thread, p_user) on conflict do nothing;
end $$;
create function public.dm_leave(p_thread uuid) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  delete from public.dm_members where thread_id = p_thread and user_id = auth.uid()
    and exists (select 1 from public.dm_threads where id = p_thread and is_group);
  delete from public.dm_threads t where t.id = p_thread and t.is_group and not exists (select 1 from public.dm_members where thread_id = t.id);
end $$;
create function public.dm_read(p_thread uuid) returns void language sql security definer set search_path to 'public' as $$
  update public.dm_members set last_read_at = now() where thread_id = p_thread and user_id = auth.uid() $$;
create function public.dm_list() returns table(id uuid, is_group boolean, name text, created_by uuid, last_at timestamptz, preview text, unread int, members jsonb)
language sql stable security definer set search_path to 'public' as $$
  select t.id, t.is_group, t.name, t.created_by, t.last_at,
    (select left(m.body, 80) from public.dm_messages m where m.thread_id = t.id order by m.created_at desc limit 1),
    (select count(*)::int from public.dm_messages m where m.thread_id = t.id and m.created_at > me.last_read_at and m.author_id <> me.user_id),
    (select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'handle', p.handle, 'display_name', p.display_name, 'avatar_url', p.avatar_url)), '[]'::jsonb)
       from public.dm_members x join public.community_profiles p on p.user_id = x.user_id where x.thread_id = t.id and x.user_id <> me.user_id)
  from public.dm_members me join public.dm_threads t on t.id = me.thread_id
  where me.user_id = auth.uid() order by t.last_at desc limit 100 $$;
revoke all on function public.dm_open(uuid), public.dm_create_group(text, uuid[]), public.dm_add(uuid, uuid), public.dm_leave(uuid), public.dm_read(uuid), public.dm_list() from public, anon;
grant execute on function public.dm_open(uuid), public.dm_create_group(text, uuid[]), public.dm_add(uuid, uuid), public.dm_leave(uuid), public.dm_read(uuid), public.dm_list() to authenticated;
alter table public.community_reports drop constraint community_reports_target_type_check;
alter table public.community_reports add constraint community_reports_target_type_check check (target_type in ('post','story','comment','profile','chat','dm'));
do $do$ declare d text; begin
  d := pg_get_functiondef('public.community_report_queue'::regproc);
  d := replace(d, 'when ''chat'' then', 'when ''dm'' then (select x.body from public.dm_messages x where x.id = r.target_id and exists (select 1 from public.dm_members mm where mm.thread_id = x.thread_id and mm.user_id = r.reporter_id))
        when ''chat'' then');
  execute d;
  d := pg_get_functiondef('public.community_moderate'::regproc);
  d := replace(d, 'elsif p_type = ''chat'' then', 'elsif p_type = ''dm'' then delete from public.dm_messages x where x.id = p_id and p_hide and exists (select 1 from public.community_reports r where r.target_type = ''dm'' and r.target_id = p_id);
  elsif p_type = ''chat'' then');
  execute d;
  d := pg_get_functiondef('public.community_export'::regproc);
  d := replace(d, '''exported_at'', now(),', '''exported_at'', now(), ''messages'', (select coalesce(jsonb_agg(to_jsonb(m)), ''[]''::jsonb) from public.dm_messages m where m.author_id = uid),');
  execute d;
end $do$;
alter publication supabase_realtime add table public.dm_messages;
commit;
