create table if not exists public.production_batches (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete set null,
  printer_id uuid references public.printers(id) on delete set null,
  profile_id uuid references public.product_production_profiles(id) on delete set null,
  product_name text not null,
  printer_name text not null,
  filament_name text not null,
  produced_at date not null default current_date,
  quantity integer not null check (quantity > 0),
  filament_weight_g numeric(12,3) not null check (filament_weight_g >= 0),
  print_time_minutes numeric(12,2) not null check (print_time_minutes >= 0),
  waste_percent numeric(8,3) not null default 0 check (waste_percent >= 0),
  filament_cost numeric(12,4) not null default 0 check (filament_cost >= 0),
  energy_cost numeric(12,4) not null default 0 check (energy_cost >= 0),
  machine_cost numeric(12,4) not null default 0 check (machine_cost >= 0),
  labor_cost numeric(12,4) not null default 0 check (labor_cost >= 0),
  packaging_cost numeric(12,4) not null default 0 check (packaging_cost >= 0),
  glue_cost numeric(12,4) not null default 0 check (glue_cost >= 0),
  other_cost numeric(12,4) not null default 0 check (other_cost >= 0),
  unit_cost numeric(12,4) not null check (unit_cost >= 0),
  total_cost numeric(14,4) not null check (total_cost >= 0),
  status text not null default 'completed' check (status in ('completed','cancelled')),
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists production_batches_produced_at_idx on public.production_batches (produced_at desc);
create index if not exists production_batches_product_id_idx on public.production_batches (product_id);
create index if not exists production_batches_status_idx on public.production_batches (status);

alter table public.production_batches enable row level security;

drop policy if exists "Admins manage production batches" on public.production_batches;
create policy "Admins manage production batches"
  on public.production_batches
  for all
  to authenticated
  using ((select public.is_catalog_admin()))
  with check ((select public.is_catalog_admin()));

grant select, insert, update, delete on public.production_batches to authenticated;
