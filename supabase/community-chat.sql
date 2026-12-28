-- Topic chat rooms (applied to the live project). Run after community.sql.
create table if not exists public.community_chat (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('science','space','nature','maths','technology','mind','history','philosophy','language','literature','art','economics','oddities','sparknews')),
  author_id uuid not null default auth.uid() references public.community_profiles(user_id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists community_chat_topic_time on public.community_chat (topic, created_at desc);
create index if not exists community_chat_author_time on public.community_chat (author_id, created_at desc);
alter table public.community_chat enable row level security;
revoke all on public.community_chat from anon, authenticated;
grant select on public.community_chat to anon, authenticated;
grant insert (topic, body) on public.community_chat to authenticated;
grant delete on public.community_chat to authenticated;
drop policy if exists "community chat: read" on public.community_chat;
create policy "community chat: read" on public.community_chat for select using (not hidden or author_id = auth.uid() or public.community_staff());
drop policy if exists "community chat: write" on public.community_chat;
create policy "community chat: write" on public.community_chat for insert to authenticated with check (author_id = auth.uid() and not hidden and public.community_member());
drop policy if exists "community chat: delete own or staff" on public.community_chat;
create policy "community chat: delete own or staff" on public.community_chat for delete to authenticated using (author_id = auth.uid() or public.community_staff());

create or replace function public.community_chat_guard() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if (select count(*) from public.community_chat where author_id = new.author_id and created_at > now() - interval '1 minute') >= 10 then
    raise exception 'You are sending messages too fast. Please wait a moment.';
  end if;
  new.created_at := now();
  return new;
end $$;
revoke all on function public.community_chat_guard() from public, anon, authenticated;
drop trigger if exists community_chat_guard on public.community_chat;
create trigger community_chat_guard before insert on public.community_chat for each row execute function public.community_chat_guard();

alter table public.community_reports drop constraint if exists community_reports_target_type_check;
alter table public.community_reports add constraint community_reports_target_type_check check (target_type in ('post','story','comment','profile','chat'));
-- The live project's community_report_queue, community_moderate and community_export were also
-- extended to cover chat messages (migration community_topic_chat).
alter publication supabase_realtime add table public.community_chat;
