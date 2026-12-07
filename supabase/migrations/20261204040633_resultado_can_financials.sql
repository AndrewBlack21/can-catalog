-- Resultado da CAN: custos versionados, snapshots e classificacao financeira.
-- Migration aditiva: nao altera nem remove registros existentes.

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS fee_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  ADD COLUMN IF NOT EXISTS shipping_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0);

ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS unit_cost_snapshot numeric(12,4) CHECK (unit_cost_snapshot IS NULL OR unit_cost_snapshot >= 0);

ALTER TABLE public.can_expenses
  ADD COLUMN IF NOT EXISTS expense_type text NOT NULL DEFAULT 'operational'
  CHECK (expense_type IN ('operational', 'investment'));

CREATE TABLE IF NOT EXISTS public.product_cost_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  effective_from date NOT NULL,
  filament_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (filament_cost >= 0),
  packaging_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (packaging_cost >= 0),
  glue_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (glue_cost >= 0),
  energy_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (energy_cost >= 0),
  other_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
  unit_cost numeric(12,4) GENERATED ALWAYS AS
    (filament_cost + packaging_cost + glue_cost + energy_cost + other_cost) STORED,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(product_id, effective_from)
);

CREATE INDEX IF NOT EXISTS product_cost_versions_lookup_idx
  ON public.product_cost_versions(product_id, effective_from DESC);

ALTER TABLE public.product_cost_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage product cost versions" ON public.product_cost_versions;
CREATE POLICY "Admins manage product cost versions"
  ON public.product_cost_versions
  FOR ALL TO authenticated
  USING ((SELECT public.is_catalog_admin()))
  WITH CHECK ((SELECT public.is_catalog_admin()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_cost_versions TO authenticated;
GRANT UPDATE (fee_amount, shipping_cost) ON public.sales TO authenticated;
GRANT UPDATE (unit_cost_snapshot) ON public.sale_items TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.can_expenses TO authenticated;

CREATE OR REPLACE FUNCTION public.snapshot_sale_item_unit_cost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  sale_date date;
  resolved_cost numeric(12,4);
BEGIN
  IF NEW.unit_cost_snapshot IS NOT NULL OR NEW.product_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT s.sold_at::date INTO sale_date
  FROM public.sales AS s
  WHERE s.id = NEW.sale_id;

  SELECT pc.unit_cost INTO resolved_cost
  FROM public.product_cost_versions AS pc
  WHERE pc.product_id = NEW.product_id
    AND pc.effective_from <= COALESCE(sale_date, CURRENT_DATE)
  ORDER BY pc.effective_from DESC
  LIMIT 1;

  NEW.unit_cost_snapshot := resolved_cost;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.snapshot_sale_item_unit_cost() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sale_items_snapshot_unit_cost ON public.sale_items;
CREATE TRIGGER sale_items_snapshot_unit_cost
  BEFORE INSERT OR UPDATE OF product_id, unit_cost_snapshot
  ON public.sale_items
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_sale_item_unit_cost();
