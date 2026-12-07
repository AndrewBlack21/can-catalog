-- Allow the admin to save fully customized themes in addition to presets.
alter table public.site_seasonal_settings
  drop constraint if exists site_seasonal_settings_theme_check;

alter table public.site_seasonal_settings
  add constraint site_seasonal_settings_theme_check
  check (theme in ('forest-red', 'forest-gold', 'winter-blue', 'custom'));