-- SparkNews DISCOVER: reader suggestions about posts, and the editors' fixes. Run after feed.sql. Safe to run again.
-- Anyone may send a suggestion (no account, nothing about the sender is stored). Only editors and admins can read them.

create table if not exists public.feed_feedback (
  id         uuid primary key default gen_random_uuid(),
  item       text check (item ~ '^[0-9a-f]{16}$'),
  reason     text not null check (reason in ('pic', 'wrong', 'dull', 'offensive', 'broken', 'idea')),
  note       text not null default '' check (char_length(note) <= 500),
  snippet    text not null default '' check (char_length(snippet) <= 200),
  handled    boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists feed_feedback_open on public.feed_feedback (created_at) where not handled;
create index if not exists feed_feedback_time on public.feed_feedback (created_at);

create table if not exists public.feed_overrides (
  item       text primary key check (item ~ '^[0-9a-f]{16}$'),
  action     text not null check (action in ('hide', 'nopic')),
  created_at timestamptz not null default now()
);

-- the form is open to everyone, so cap how much can arrive
create or replace function public.feed_feedback_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.feed_feedback where created_at > now() - interval '1 hour') >= 120 then
    raise exception 'Lots of suggestions are arriving. Please try again later';
  end if;
  new.handled := false;
  new.created_at := now();
  return new;
end $$;
revoke all on function public.feed_feedback_guard() from public, anon, authenticated;
drop trigger if exists feed_feedback_guard on public.feed_feedback;
create trigger feed_feedback_guard before insert on public.feed_feedback for each row execute function public.feed_feedback_guard();

alter table public.feed_feedback enable row level security;
alter table public.feed_overrides enable row level security;
revoke all on public.feed_feedback, public.feed_overrides from anon, authenticated;

grant insert (item, reason, note, snippet) on public.feed_feedback to anon, authenticated;
grant select on public.feed_feedback to authenticated;
drop policy if exists "feed feedback: send" on public.feed_feedback;
create policy "feed feedback: send" on public.feed_feedback for insert to anon, authenticated with check (not handled);
drop policy if exists "feed feedback: staff read" on public.feed_feedback;
create policy "feed feedback: staff read" on public.feed_feedback for select to authenticated using (public.community_staff());

grant select on public.feed_overrides to anon, authenticated;
drop policy if exists "feed overrides: read" on public.feed_overrides;
create policy "feed overrides: read" on public.feed_overrides for select to anon, authenticated using (true);

-- p_action: 'hide' (remove the post), 'nopic' (remove its picture) or 'dismiss'
create or replace function public.feed_act(p_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare v_item text;
begin
  if not public.community_staff() then raise exception 'Only editors and admins can do this'; end if;
  select item into v_item from public.feed_feedback where id = p_id;
  if p_action in ('hide', 'nopic') and v_item is not null then
    insert into public.feed_overrides (item, action) values (v_item, p_action)
    on conflict (item) do update set action = excluded.action where public.feed_overrides.action <> 'hide';
  end if;
  update public.feed_feedback set handled = true where id = p_id;
end $$;
revoke all on function public.feed_act(uuid, text) from public, anon;
grant execute on function public.feed_act(uuid, text) to authenticated;
