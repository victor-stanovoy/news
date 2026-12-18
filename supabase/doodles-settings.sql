-- Add the Doodles workspace to the admin settings persistence allowlist.
-- Safe to run repeatedly. Existing site settings are preserved.
create or replace function public.settings_save(p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare clean jsonb;
begin
  if public.editor_role() is distinct from 'admin' then raise exception 'Only admins can change settings'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Settings must be an object'; end if;
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into clean
  from jsonb_each(p_data) as t(k, v)
  where k = any (array[
    'site_name','logo_left','logo_right','tagline','language','base_url','footer_text','nav_max','nav_order',
    'home_category_sections','most_read_count','breaking_max_age_days','ticker','live','newsletter','seo','privacy',
    'polls','partners','editorial','announcements','maintenance','ui_language','theme','security','listen','about_page',
    'official_languages','portfolio','site_i18n','school_access','ads','community_promo','eggs','custom_pages','doodles'
  ]);
  update public.site_settings
  set data = coalesce(data, '{}'::jsonb) || clean, updated_at = now(), updated_by = auth.uid()
  where id = 1;
  begin
    if to_regprocedure('public.fire_rebuild()') is not null then execute 'select public.fire_rebuild()'; end if;
  exception when others then null;
  end;
end $$;
revoke execute on function public.settings_save(jsonb) from public, anon;
grant execute on function public.settings_save(jsonb) to authenticated;
