-- Live tally for admins. Needs analytics.sql and community.sql.
create table if not exists public.site_live (visitor text primary key, seen_at timestamptz not null default now(), member boolean not null default false);
alter table public.site_live enable row level security;
revoke all on public.site_live from anon, authenticated;

create or replace function public.site_ping() returns void language plpgsql security definer set search_path = public as $$
declare
  h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  ua text := coalesce(h->>'user-agent', '');
  ip text := coalesce(h->>'cf-connecting-ip', trim(split_part(h->>'x-forwarded-for', ',', 1)), '');
  s text;
begin
  if ua = '' or ip = '' or ua ~* '(bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|python|curl|wget|httpclient|monitor|uptime)' then return; end if;
  if coalesce(h->>'origin', '') !~ '^https://(www\.)?sparknews\.cc$' then return; end if;
  select salt into s from public.site_salts where day = (now() at time zone 'Europe/Vienna')::date;
  if s is null then return; end if;
  insert into public.site_live (visitor, seen_at, member)
    values (substr(encode(sha256(convert_to(s || '|' || ip || '|' || ua, 'UTF8')), 'hex'), 1, 24), now(), auth.uid() is not null)
    on conflict (visitor) do update set seen_at = now(), member = excluded.member;
  delete from public.site_live where seen_at < now() - interval '10 minutes';
end $$;
revoke all on function public.site_ping() from public;
grant execute on function public.site_ping() to anon, authenticated;

create or replace function public.site_live_count() returns jsonb language plpgsql security definer stable set search_path = public as $$
begin
  if coalesce(public.editor_role() <> 'admin', true) then raise exception 'Only admins can see who is online'; end if;
  return jsonb_build_object(
    'online', (select count(*) from public.site_live where seen_at > now() - interval '2 minutes'),
    'signed_in', (select count(*) from public.site_live where seen_at > now() - interval '2 minutes' and member),
    'members', (select count(*) from public.community_profiles where not banned),
    'joined_today', (select count(*) from public.community_profiles where created_at > now() - interval '1 day'));
end $$;
revoke all on function public.site_live_count() from public, anon;
grant execute on function public.site_live_count() to authenticated;
