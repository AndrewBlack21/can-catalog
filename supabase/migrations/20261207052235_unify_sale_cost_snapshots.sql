CREATE OR REPLACE FUNCTION public.snapshot_sale_item_unit_cost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE v_sale_date date;
BEGIN
  IF NEW.product_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.product_id IS NOT DISTINCT FROM OLD.product_id
     AND NEW.unit_cost_snapshot IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT s.sold_at::date INTO v_sale_date
  FROM public.sales s WHERE s.id = NEW.sale_id;

  NEW.unit_cost_snapshot := public.calc_product_unit_cost(NEW.product_id, COALESCE(v_sale_date, CURRENT_DATE));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.snapshot_sale_item_unit_cost() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sale_items_snapshot_unit_cost ON public.sale_items;
CREATE TRIGGER sale_items_snapshot_unit_cost
  BEFORE INSERT OR UPDATE OF product_id, unit_cost_snapshot
  ON public.sale_items
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_sale_item_unit_cost();

CREATE OR REPLACE FUNCTION public.recompute_sale_costs(p_from date, p_to date)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE v_count integer;
BEGIN
  IF NOT (SELECT public.is_catalog_admin()) THEN
    RAISE EXCEPTION 'Apenas administradores podem recalcular custos de vendas';
  END IF;
  UPDATE public.sale_items si
  SET unit_cost_snapshot = NULL
  FROM public.sales s
  WHERE s.id = si.sale_id
    AND s.sold_at::date BETWEEN p_from AND p_to
    AND si.unit_cost_snapshot IS NULL
    AND si.product_id IS NOT NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_sale_costs(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recompute_sale_costs(date, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.recompute_null_sale_costs_after_profile_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.recompute_sale_costs(NEW.effective_from, CURRENT_DATE);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_null_sale_costs_after_profile_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS recompute_null_sale_costs_profile_change ON public.product_production_profiles;
CREATE TRIGGER recompute_null_sale_costs_profile_change
  AFTER INSERT OR UPDATE OF effective_from, waste_percent, packaging_cost, glue_cost, other_cost, labor_minutes, labor_hour_cost, filament_type_id, printer_id
  ON public.product_production_profiles
  FOR EACH ROW EXECUTE FUNCTION public.recompute_null_sale_costs_after_profile_change();

CREATE OR REPLACE FUNCTION public.recompute_null_sale_costs_after_sale_date_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.sale_items
  SET unit_cost_snapshot = NULL
  WHERE sale_id = NEW.id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_null_sale_costs_after_sale_date_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS recompute_sale_costs_when_sale_date_changes ON public.sales;
CREATE TRIGGER recompute_sale_costs_when_sale_date_changes
  AFTER UPDATE OF sold_at ON public.sales
  FOR EACH ROW
  WHEN (OLD.sold_at IS DISTINCT FROM NEW.sold_at)
  EXECUTE FUNCTION public.recompute_null_sale_costs_after_sale_date_change();