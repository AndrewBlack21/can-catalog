-- Diferencia custos efetivamente registrados, estimativas e revisões do administrador.
-- Snapshots já existentes são preservados como históricos; nenhum valor financeiro é recalculado.
ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS unit_cost_source text;

UPDATE public.sale_items
SET unit_cost_source = CASE
  WHEN unit_cost_snapshot IS NOT NULL THEN 'historical'
  ELSE 'historical'
END
WHERE unit_cost_source IS NULL;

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
