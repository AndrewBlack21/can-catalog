-- Single source of truth for production cost, shared by sale snapshots and production batches.
CREATE OR REPLACE FUNCTION public.calc_product_unit_cost_details(
  p_product_id uuid,
  p_effective_date date,
  p_profile_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_profile record;
  v_print record;
  v_grams numeric;
  v_hours numeric;
  v_filament numeric;
  v_energy numeric;
  v_machine numeric;
  v_labor numeric;
  v_packaging numeric;
  v_glue numeric;
  v_other numeric;
  v_unit numeric;
BEGIN
  SELECT pp.id, pp.product_id, pp.effective_from, pp.waste_percent,
         pp.packaging_cost, pp.glue_cost, pp.other_cost, pp.labor_minutes,
         pp.labor_hour_cost, pr.power_watts, pr.kwh_price,
         pr.machine_hour_cost, ft.spool_price, ft.spool_weight_g,
         ft.name AS filament_name, pr.name AS printer_name,
         pr.brand, pr.model
    INTO v_profile
  FROM public.product_production_profiles pp
  JOIN public.printers pr ON pr.id = pp.printer_id
  JOIN public.filament_types ft ON ft.id = pp.filament_type_id
  WHERE pp.id = p_profile_id
    AND pp.product_id = p_product_id
    AND pp.effective_from <= p_effective_date;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT pd.filament_weight_g,
         COALESCE(pd.print_time_hours, 0) * 60
           + COALESCE(pd.print_time_minutes, 0)
    INTO v_grams, v_hours
  FROM public.product_print_details pd
  WHERE pd.product_id = p_product_id;

  IF v_grams IS NULL OR v_grams <= 0
     OR v_hours IS NULL OR v_hours <= 0
     OR v_profile.spool_weight_g IS NULL OR v_profile.spool_weight_g <= 0
     OR v_profile.spool_price IS NULL OR v_profile.spool_price < 0 THEN
    RETURN NULL;
  END IF;

  v_grams := v_grams * (1 + COALESCE(v_profile.waste_percent, 0) / 100);
  v_hours := v_hours / 60;
  v_filament := v_grams * v_profile.spool_price / v_profile.spool_weight_g;
  v_energy := v_hours * COALESCE(v_profile.power_watts, 0) / 1000 * COALESCE(v_profile.kwh_price, 0);
  v_machine := v_hours * COALESCE(v_profile.machine_hour_cost, 0);
  v_labor := COALESCE(v_profile.labor_minutes, 0) / 60 * COALESCE(v_profile.labor_hour_cost, 0);
  v_packaging := COALESCE(v_profile.packaging_cost, 0);
  v_glue := COALESCE(v_profile.glue_cost, 0);
  v_other := COALESCE(v_profile.other_cost, 0);
  v_unit := v_filament + v_energy + v_machine + v_labor + v_packaging + v_glue + v_other;

  RETURN jsonb_build_object(
    'product_id', p_product_id,
    'profile_id', p_profile_id,
    'effective_from', v_profile.effective_from,
    'filament_weight_g', v_grams,
    'print_time_minutes', v_hours * 60,
    'waste_percent', COALESCE(v_profile.waste_percent, 0),
    'filament_name', v_profile.filament_name,
    'printer_name', concat_ws(' ', v_profile.brand, v_profile.model, v_profile.printer_name),
    'costs', jsonb_build_object(
      'filament', v_filament, 'energy', v_energy, 'machine', v_machine,
      'labor', v_labor, 'packaging', v_packaging, 'glue', v_glue, 'other', v_other
    ),
    'unit_cost', v_unit
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.calc_product_unit_cost(
  p_product_id uuid,
  p_effective_date date
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_profile_id uuid;
  v_details jsonb;
  v_legacy_cost numeric;
BEGIN
  SELECT pp.id INTO v_profile_id
  FROM public.product_production_profiles pp
  WHERE pp.product_id = p_product_id
    AND pp.active = true
    AND pp.is_default = true
    AND pp.effective_from <= p_effective_date
  ORDER BY pp.effective_from DESC, pp.created_at DESC
  LIMIT 1;

  IF v_profile_id IS NOT NULL THEN
    v_details := public.calc_product_unit_cost_details(p_product_id, p_effective_date, v_profile_id);
    IF v_details IS NOT NULL THEN
      RETURN (v_details->>'unit_cost')::numeric;
    END IF;
  END IF;

  SELECT pc.unit_cost INTO v_legacy_cost
  FROM public.product_cost_versions pc
  WHERE pc.product_id = p_product_id
    AND pc.effective_from <= p_effective_date
  ORDER BY pc.effective_from DESC
  LIMIT 1;
  RETURN v_legacy_cost;
END;
$$;

REVOKE ALL ON FUNCTION public.calc_product_unit_cost_details(uuid, date, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.calc_product_unit_cost(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calc_product_unit_cost_details(uuid, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.calc_product_unit_cost(uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_production_batch_cost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_details jsonb;
  v_costs jsonb;
  v_profile record;
  v_product_name text;
  v_total numeric;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.product_id IS NOT DISTINCT FROM OLD.product_id
     AND NEW.profile_id IS NOT DISTINCT FROM OLD.profile_id
     AND NEW.produced_at IS NOT DISTINCT FROM OLD.produced_at
     AND NEW.quantity IS NOT DISTINCT FROM OLD.quantity
     AND (NEW.unit_cost IS DISTINCT FROM OLD.unit_cost OR NEW.total_cost IS DISTINCT FROM OLD.total_cost
       OR NEW.filament_cost IS DISTINCT FROM OLD.filament_cost OR NEW.energy_cost IS DISTINCT FROM OLD.energy_cost
       OR NEW.machine_cost IS DISTINCT FROM OLD.machine_cost OR NEW.labor_cost IS DISTINCT FROM OLD.labor_cost
       OR NEW.packaging_cost IS DISTINCT FROM OLD.packaging_cost OR NEW.glue_cost IS DISTINCT FROM OLD.glue_cost
       OR NEW.other_cost IS DISTINCT FROM OLD.other_cost) THEN
    -- If the historical profile was removed, preserve its frozen values rather than trusting edits.
    IF OLD.profile_id IS NULL THEN
      NEW.unit_cost := OLD.unit_cost;
      NEW.total_cost := OLD.total_cost;
      NEW.filament_cost := OLD.filament_cost;
      NEW.energy_cost := OLD.energy_cost;
      NEW.machine_cost := OLD.machine_cost;
      NEW.labor_cost := OLD.labor_cost;
      NEW.packaging_cost := OLD.packaging_cost;
      NEW.glue_cost := OLD.glue_cost;
      NEW.other_cost := OLD.other_cost;
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.product_id IS NULL OR NEW.profile_id IS NULL OR NEW.quantity < 1 THEN
    RAISE EXCEPTION 'Produto, ficha de produção e quantidade válida são obrigatórios para o lote';
  END IF;

  v_details := public.calc_product_unit_cost_details(NEW.product_id, NEW.produced_at, NEW.profile_id);
  IF v_details IS NULL THEN
    RAISE EXCEPTION 'Não há ficha técnica/custo válido para o produto e a data do lote';
  END IF;

  v_costs := v_details->'costs';
  v_total := (v_details->>'unit_cost')::numeric * NEW.quantity;
  SELECT p.name INTO v_product_name FROM public.products p WHERE p.id = NEW.product_id;

  NEW.product_name := v_product_name;
  NEW.printer_name := v_details->>'printer_name';
  NEW.filament_name := v_details->>'filament_name';
  NEW.filament_weight_g := (v_details->>'filament_weight_g')::numeric;
  NEW.print_time_minutes := (v_details->>'print_time_minutes')::numeric;
  NEW.waste_percent := (v_details->>'waste_percent')::numeric;
  NEW.filament_cost := (v_costs->>'filament')::numeric;
  NEW.energy_cost := (v_costs->>'energy')::numeric;
  NEW.machine_cost := (v_costs->>'machine')::numeric;
  NEW.labor_cost := (v_costs->>'labor')::numeric;
  NEW.packaging_cost := (v_costs->>'packaging')::numeric;
  NEW.glue_cost := (v_costs->>'glue')::numeric;
  NEW.other_cost := (v_costs->>'other')::numeric;
  NEW.unit_cost := (v_details->>'unit_cost')::numeric;
  NEW.total_cost := v_total;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_production_batch_cost() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS production_batches_cost_guard ON public.production_batches;
CREATE TRIGGER production_batches_cost_guard
  BEFORE INSERT OR UPDATE ON public.production_batches
  FOR EACH ROW EXECUTE FUNCTION public.enforce_production_batch_cost();