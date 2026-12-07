-- Diferencia custos efetivamente registrados, estimativas e revisões do administrador.
-- Snapshots já existentes são preservados como históricos; nenhum valor financeiro é recalculado.
ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS unit_cost_source text;

-- This is a schema/data migration, not a user action. Suppress only the audit
-- triggers affected by the backfill; keep the other sale-item triggers enabled
-- so their integrity rules continue to run.
ALTER TABLE public.sale_items DISABLE TRIGGER audit_sale_items;
ALTER TABLE public.sales DISABLE TRIGGER audit_sales;

UPDATE public.sale_items
SET unit_cost_source = 'historical'
WHERE unit_cost_source IS NULL;

ALTER TABLE public.sales ENABLE TRIGGER audit_sales;
ALTER TABLE public.sale_items ENABLE TRIGGER audit_sale_items;

ALTER TABLE public.sale_items
  ALTER COLUMN unit_cost_source SET DEFAULT 'historical',
  ALTER COLUMN unit_cost_source SET NOT NULL;

ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS unit_cost_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS unit_cost_confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.sale_items
  DROP CONSTRAINT IF EXISTS sale_items_unit_cost_source_check;

ALTER TABLE public.sale_items
  ADD CONSTRAINT sale_items_unit_cost_source_check
  CHECK (unit_cost_source IN ('historical', 'estimated', 'confirmed'));
