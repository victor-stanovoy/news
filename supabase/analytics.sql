-- Website analytics without cookies. Run once in the Supabase SQL Editor (needs schema.sql).
-- A visitor is a fingerprint of (today's secret salt + IP address + browser). The IP address is never stored,
-- and yesterday's salt is deleted, so visitors cannot be followed from one day to the next.

create table if not exists public.site_salts (day date primary key, salt text not null);
create table if not exists public.site_hits (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  day       date not null,
  visitor   text not null,
  new_visit boolean not null,           -- true when this visitor was not seen in the last 30 minutes
  country   text not null default '',   -- two letters, from the network (Cloudflare), '' when unknown
  path      text not null,
  ref       text not null default '',   -- only the host name of the page that linked here
  device    text not null
);
create index if not exists site_hits_day on public.site_hits (day);
create index if not exists site_hits_visitor on public.site_hits (visitor, at);
alter table public.site_salts enable row level security;   -- no policies: only the functions below can touch them
alter table public.site_hits enable row level security;
revoke all on public.site_salts, public.site_hits from anon, authenticated;

create or replace function public.site_hit(p_path text, p_ref text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  ua text := coalesce(h->>'user-agent', '');
  ip text := coalesce(h->>'cf-connecting-ip', trim(split_part(h->>'x-forwarded-for', ',', 1)), '');
  cc text := upper(coalesce(h->>'cf-ipcountry', ''));
  d date := (now() at time zone 'Europe/Vienna')::date;
  s text; v text; last_at timestamptz;
begin
  -- only real browsers on the real website are counted
  if ua = '' or ip = '' or ua ~* '(bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|python|curl|wget|httpclient|monitor|uptime)' then return; end if;
  if coalesce(h->>'origin', '') !~ '^https://(www\.)?sparknews\.cc$' then return; end if;
  if public.editor_role() is not null then return; end if;
  if p_path is null or p_path !~ '^/' or p_path ~ '^/editor' then return; end if;

  insert into public.site_salts (day, salt) values (d, gen_random_uuid()::text || gen_random_uuid()::text) on conflict (day) do nothing;
  delete from public.site_salts where day < d;
  select salt into s from public.site_salts where day = d;
  v := substr(encode(sha256(convert_to(s || '|' || ip || '|' || ua, 'UTF8')), 'hex'), 1, 24);

  perform pg_advisory_xact_lock(hashtext(v));          -- two tabs opening at once are one visit
  if (select count(*) from public.site_hits where visitor = v and at > now() - interval '1 hour') >= 200 then return; end if;
  select max(at) into last_at from public.site_hits where visitor = v;
  insert into public.site_hits (day, visitor, new_visit, country, path, ref, device) values (
    d, v, last_at is null or last_at < now() - interval '30 minutes',
    case when cc ~ '^[A-Z]{2}$' and cc <> 'XX' then cc else '' end,
    left(split_part(split_part(p_path, '?', 1), '#', 1), 200),
    case when p_ref ~* '^[a-z0-9.-]{3,100}$' and p_ref !~* '(^|\.)sparknews\.cc$' then lower(p_ref) else '' end,
    case when ua ~* '(ipad|tablet)' or (ua ~* 'android' and ua !~* 'mobile') then 'Tablet'
         when ua ~* '(mobi|iphone|android)' then 'Phone' else 'Computer' end);
  if random() < 0.001 then delete from public.site_hits where day < d - 760; end if;   -- keep about two years
end $$;
revoke all on function public.site_hit(text, text) from public;
grant execute on function public.site_hit(text, text) to anon, authenticated;

create or replace function public.site_stats(p_days int default 30)
returns jsonb language plpgsql security definer stable set search_path = public as $$
declare today date := (now() at time zone 'Europe/Vienna')::date; since date;
begin
  if coalesce(public.editor_role() not in ('admin', 'editor'), true) then raise exception 'Only editors and admins can see analytics'; end if;
  since := today - (least(greatest(coalesce(p_days, 30), 1), 760) - 1);
  return (
    with w as (select * from public.site_hits where day >= since),
    days as (select g::date as day from generate_series(since, today, interval '1 day') g),
    daily as (select d.day, count(w.id) as views, count(*) filter (where w.new_visit) as visits, count(distinct w.visitor) as visitors
              from days d left join w on w.day = d.day group by d.day)
    select jsonb_build_object(
      'since', since, 'today', today,
      'totals', (select jsonb_build_object('views', count(*), 'visits', count(*) filter (where new_visit), 'visitors', count(distinct visitor)) from w),
      'now', (select count(distinct visitor) from public.site_hits where at > now() - interval '5 minutes'),
      'daily', (select jsonb_agg(jsonb_build_object('day', day, 'views', views, 'visits', visits, 'visitors', visitors) order by day) from daily),
      'countries', coalesce((select jsonb_agg(x) from (select country as name, count(distinct visitor) as visitors, count(*) as views from w group by 1 order by 2 desc, 3 desc limit 60) x), '[]'),
      'pages', coalesce((select jsonb_agg(x) from (select path as name, count(distinct visitor) as visitors, count(*) as views from w group by 1 order by 3 desc limit 30) x), '[]'),
      'sources', coalesce((select jsonb_agg(x) from (select ref as name, count(distinct visitor) as visitors, count(*) as views from w where new_visit group by 1 order by 2 desc limit 20) x), '[]'),
      'devices', coalesce((select jsonb_agg(x) from (select device as name, count(distinct visitor) as visitors, count(*) as views from w group by 1 order by 2 desc) x), '[]')));
end $$;
revoke all on function public.site_stats(int) from public, anon;
grant execute on function public.site_stats(int) to authenticated;

-- The live tally for admins (table site_live, functions site_ping and site_live_count) is in the migration
-- site_live_tally on the live project; the same SQL is in supabase/live-tally.sql.
