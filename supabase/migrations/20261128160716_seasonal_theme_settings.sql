-- Shared seasonal theme settings for the public CAN Group catalog.
-- The public can read the selected palette; only registered catalog admins can change it.

create table if not exists public.site_seasonal_settings (
  id smallint primary key default 1 check (id = 1),
  theme text not null default 'forest-red'
    check (theme in ('forest-red', 'forest-gold', 'winter-blue')),
  updated_at timestamptz not null default now()
);

insert into public.site_seasonal_settings (id, theme)
values (1, 'forest-red')
on conflict (id) do nothing;

alter table public.site_seasonal_settings enable row level security;

grant select on public.site_seasonal_settings to anon, authenticated;
grant update on public.site_seasonal_settings to authenticated;

drop policy if exists "Seasonal settings are readable by visitors"
  on public.site_seasonal_settings;
create policy "Seasonal settings are readable by visitors"
  on public.site_seasonal_settings
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Catalog admins can update seasonal settings"
  on public.site_seasonal_settings;
create policy "Catalog admins can update seasonal settings"
  on public.site_seasonal_settings
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.catalog_admins ca
      where ca.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.catalog_admins ca
      where ca.user_id = (select auth.uid())
    )
  );
