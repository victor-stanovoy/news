-- Idempotently seed the published maintenance information page.
-- The live page is stored in public.site_settings.data.custom_pages and is
-- rendered by build.py at /pages/website-maintenance/.
with maintenance_page as (
  select $page{"id":"website-maintenance","slug":"website-maintenance","title":"Website Maintenance","summary":"Information about scheduled SparkNews website maintenance and temporary service interruptions.","content":"<p>SparkNews is carrying out scheduled website maintenance to improve the reliability and performance of the publication.</p><h2>Scheduled maintenance window</h2><p><strong>18 December 2026, 15:30–16:00 (Vienna time, CET).</strong></p><p>During this period, some parts of the website may be temporarily unavailable or may not work as expected. Please try again after the maintenance window.</p><h2>What should visitors do?</h2><p>No action is required. If a page does not load, wait a little and refresh it later. You can return to the <a href=\"/\">SparkNews homepage</a> for the latest notices.</p><h2>Thank you for your patience</h2><p>Thank you for bearing with us while we carry out this work. We appreciate your interest in SparkNews.</p>","status":"published"}$page$::jsonb as page
)
update public.site_settings s
set data = jsonb_set(
  coalesce(s.data, '{}'::jsonb),
  '{custom_pages}',
  (
    select coalesce(jsonb_agg(items.value order by items.position), '[]'::jsonb)
    from (
      select value, ordinality as position
      from jsonb_array_elements(
        coalesce(nullif(s.data->'custom_pages', 'null'::jsonb), '[]'::jsonb)
      ) with ordinality
      where value->>'slug' <> 'website-maintenance'
      union all
      select page, 999999
      from maintenance_page
    ) items
  ),
  true
),
updated_at = now()
where s.id = 1;
