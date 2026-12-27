-- Profiles like Instagram: banner, link and accent colour; pinned posts; comments pinned by the author of the post or story.
-- Safe to run more than once.
alter table public.community_profiles add column if not exists banner_url text;
alter table public.community_profiles add column if not exists link text;
alter table public.community_profiles add column if not exists accent smallint;
alter table public.community_profiles drop constraint if exists community_profiles_extras_check;
alter table public.community_profiles add constraint community_profiles_extras_check check (
  public.community_image_ok(banner_url)
  and (link is null or (char_length(link) <= 200 and link ~ '^https://[^[:space:]<>"'']+$'))
  and (accent is null or accent between 0 and 7));
grant update (banner_url, link, accent) on public.community_profiles to authenticated;
grant select (banner_url, link, accent) on public.community_profiles to anon, authenticated;   -- this table is read column by column

-- the new columns below have no insert or update grant: only these two functions can set them
alter table public.community_posts add column if not exists pinned_at timestamptz;
alter table public.community_comments add column if not exists pinned boolean not null default false;

create or replace function public.community_pin_post(p_id uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.community_posts where id = p_id and author_id = auth.uid()) then
    raise exception 'You can only pin your own posts'; end if;
  if p_on and (select count(*) from public.community_posts where author_id = auth.uid() and pinned_at is not null and id <> p_id) >= 3 then
    raise exception 'You can pin up to 3 posts. Unpin one first'; end if;
  update public.community_posts set pinned_at = case when p_on then now() end where id = p_id;
end $$;

create or replace function public.community_pin_comment(p_id uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare c public.community_comments;
begin
  select * into c from public.community_comments where id = p_id;
  if c.id is null or not exists (
       select 1 from public.community_posts where id = c.post_id and author_id = auth.uid()
       union all select 1 from public.community_stories where id = c.story_id and author_id = auth.uid()) then
    raise exception 'Only the author of the post can pin comments'; end if;
  if p_on and c.hidden then raise exception 'A hidden comment cannot be pinned'; end if;
  if p_on and (select count(*) from public.community_comments x where x.pinned and x.id <> p_id
       and x.post_id is not distinct from c.post_id and x.story_id is not distinct from c.story_id) >= 3 then
    raise exception 'You can pin up to 3 comments. Unpin one first'; end if;
  update public.community_comments set pinned = p_on where id = p_id;
end $$;

revoke all on function public.community_pin_post(uuid, boolean), public.community_pin_comment(uuid, boolean) from public, anon;
grant execute on function public.community_pin_post(uuid, boolean), public.community_pin_comment(uuid, boolean) to authenticated;
