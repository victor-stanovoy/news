-- SparkNews COMMUNITY, part 2: post types (article, note, photo, link, question) and the "Community promotion" setting.
-- Paste into Supabase > SQL Editor > New query > Run. Safe to run again. Needs supabase/community.sql first.

alter table public.community_posts add column if not exists kind text not null default 'article';
alter table public.community_posts add column if not exists link_url text;
alter table public.community_posts drop constraint if exists community_posts_kind_check;
alter table public.community_posts add constraint community_posts_kind_check check (kind in ('article', 'note', 'photo', 'link', 'question'));
alter table public.community_posts drop constraint if exists community_posts_link_check;
alter table public.community_posts add constraint community_posts_link_check
  check (link_url is null or (char_length(link_url) <= 500 and link_url ~ '^https://[^[:space:]<>"'']+$'));
create index if not exists community_posts_kind on public.community_posts (kind, published_at desc);

grant insert (kind, link_url) on public.community_posts to authenticated;
grant update (link_url) on public.community_posts to authenticated;

-- type rules: notes are short, links need a link, and only longer-form posts can go to the main website
create or replace function public.community_kind_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.kind is distinct from old.kind then raise exception 'The type of a post cannot be changed'; end if;
  if new.kind in ('note', 'link') and char_length(new.body) > 600 then raise exception 'Notes and links are limited to 600 characters'; end if;
  if new.kind = 'link' and new.link_url is null then raise exception 'Please add the link you want to share'; end if;
  if new.kind <> 'link' then new.link_url := null; end if;
  if new.kind in ('note', 'link') and new.allow_main_site then raise exception 'Notes and links stay in the community. Write an article to publish on the main website'; end if;
  return new;
end $$;
drop trigger if exists community_kind_guard on public.community_posts;
create trigger community_kind_guard before insert or update on public.community_posts for each row execute function public.community_kind_guard();
revoke execute on function public.community_kind_guard() from public, anon, authenticated;

-- let the Settings panel save "community_promo" (adds the key to the allowed list without touching anything else)
do $$ declare def text; begin
  select pg_get_functiondef('public.settings_save(jsonb)'::regprocedure) into def;
  if def not like '%community_promo%' then
    def := replace(def, '''ads'',', '''ads'',''community_promo'',');
    if def not like '%community_promo%' then def := replace(def, '''ads''', '''ads'',''community_promo'''); end if;
    if def not like '%community_promo%' then raise exception 'Could not add community_promo to settings_save'; end if;
    execute def;
  end if;
end $$;
