-- Configuração de produção extensível para múltiplas impressoras.
-- Migration aditiva: preserva os custos legados e os snapshots já gravados.

CREATE TABLE IF NOT EXISTS public.printers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  model text,
  power_watts numeric(10,2) NOT NULL DEFAULT 0 CHECK (power_watts >= 0),
  kwh_price numeric(12,4) NOT NULL DEFAULT 0 CHECK (kwh_price >= 0),
  machine_hour_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (machine_hour_cost >= 0),
  active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_production_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  printer_id uuid NOT NULL REFERENCES public.printers(id) ON DELETE RESTRICT,
  filament_type_id uuid NOT NULL REFERENCES public.filament_types(id) ON DELETE RESTRICT,
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  waste_percent numeric(7,3) NOT NULL DEFAULT 0 CHECK (waste_percent BETWEEN 0 AND 200),
  packaging_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (packaging_cost >= 0),
  glue_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (glue_cost >= 0),
  other_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
  labor_minutes numeric(10,2) NOT NULL DEFAULT 0 CHECK (labor_minutes >= 0),
  labor_hour_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (labor_hour_cost >= 0),
  active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(product_id, printer_id, effective_from)
);

CREATE INDEX IF NOT EXISTS product_production_profiles_lookup_idx
  ON public.product_production_profiles(product_id, effective_from DESC)
  WHERE active = true AND is_default = true;

CREATE OR REPLACE FUNCTION public.set_default_product_production_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.is_default THEN
    UPDATE public.product_production_profiles
    SET is_default = false
    WHERE product_id = NEW.product_id AND id <> NEW.id AND is_default = true;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_default_product_production_profile() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS product_production_profile_default ON public.product_production_profiles;
CREATE TRIGGER product_production_profile_default
  BEFORE INSERT OR UPDATE OF is_default, product_id
  ON public.product_production_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_default_product_production_profile();

ALTER TABLE public.printers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_production_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage printers" ON public.printers;
CREATE POLICY "Admins manage printers" ON public.printers
  FOR ALL TO authenticated
  USING ((SELECT public.is_catalog_admin()))
  WITH CHECK ((SELECT public.is_catalog_admin()));

DROP POLICY IF EXISTS "Admins manage production profiles" ON public.product_production_profiles;
CREATE POLICY "Admins manage production profiles" ON public.product_production_profiles
  FOR ALL TO authenticated
  USING ((SELECT public.is_catalog_admin()))
  WITH CHECK ((SELECT public.is_catalog_admin()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.printers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_production_profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.snapshot_sale_item_unit_cost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  sale_date date;
  resolved_cost numeric(12,4);
  profile_data record;
  print_data record;
BEGIN
  IF NEW.unit_cost_snapshot IS NOT NULL OR NEW.product_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT s.sold_at::date INTO sale_date
  FROM public.sales AS s
  WHERE s.id = NEW.sale_id;

  SELECT
    pp.waste_percent,
    pp.packaging_cost,
    pp.glue_cost,
    pp.other_cost,
    pp.labor_minutes,
    pp.labor_hour_cost,
    pr.power_watts,
    pr.kwh_price,
    pr.machine_hour_cost,
    ft.spool_price,
    ft.spool_weight_g
  INTO profile_data
  FROM public.product_production_profiles AS pp
  JOIN public.printers AS pr ON pr.id = pp.printer_id
  JOIN public.filament_types AS ft ON ft.id = pp.filament_type_id
  WHERE pp.product_id = NEW.product_id
    AND pp.active = true
    AND pp.is_default = true
    AND pp.effective_from <= COALESCE(sale_date, CURRENT_DATE)
    AND pr.active = true
    AND ft.active = true
  ORDER BY pp.effective_from DESC, pp.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    SELECT
      COALESCE(pd.filament_weight_g, 0) AS grams,
      COALESCE(pd.print_time_hours, 0)
        + COALESCE(pd.print_time_minutes, 0)::numeric / 60 AS print_hours
    INTO print_data
    FROM public.product_print_details AS pd
    WHERE pd.product_id = NEW.product_id
    LIMIT 1;

    IF COALESCE(profile_data.spool_weight_g, 0) > 0
       AND COALESCE(print_data.grams, 0) > 0 THEN
      resolved_cost :=
        (print_data.grams * (1 + profile_data.waste_percent / 100)
          * profile_data.spool_price / profile_data.spool_weight_g)
        + (print_data.print_hours * profile_data.power_watts / 1000
          * profile_data.kwh_price)
        + (print_data.print_hours * profile_data.machine_hour_cost)
        + (profile_data.labor_minutes / 60 * profile_data.labor_hour_cost)
        + profile_data.packaging_cost
        + profile_data.glue_cost
        + profile_data.other_cost;
    END IF;
  END IF;

  -- Compatibilidade: se não houver ficha automática válida, usa a ficha legada.
  IF resolved_cost IS NULL THEN
    SELECT pc.unit_cost INTO resolved_cost
    FROM public.product_cost_versions AS pc
    WHERE pc.product_id = NEW.product_id
      AND pc.effective_from <= COALESCE(sale_date, CURRENT_DATE)
    ORDER BY pc.effective_from DESC
    LIMIT 1;
  END IF;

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
