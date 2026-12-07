CREATE OR REPLACE FUNCTION public.enforce_production_batch_cost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_details jsonb;
  v_costs jsonb;
  v_product_name text;
  v_printer_id uuid;
BEGIN
  -- Preserve frozen cost values when a referenced product/profile was later removed
  -- and the row is only being status-updated (e.g. cancel a historical lot).
  IF TG_OP = 'UPDATE'
     AND NEW.produced_at IS NOT DISTINCT FROM OLD.produced_at
     AND NEW.quantity IS NOT DISTINCT FROM OLD.quantity
     AND NEW.product_id IS NOT DISTINCT FROM OLD.product_id
     AND NEW.profile_id IS NULL THEN
    NEW.unit_cost := OLD.unit_cost;
    NEW.total_cost := OLD.total_cost;
    NEW.filament_weight_g := OLD.filament_weight_g;
    NEW.print_time_minutes := OLD.print_time_minutes;
    NEW.waste_percent := OLD.waste_percent;
    NEW.filament_cost := OLD.filament_cost;
    NEW.energy_cost := OLD.energy_cost;
    NEW.machine_cost := OLD.machine_cost;
    NEW.labor_cost := OLD.labor_cost;
    NEW.packaging_cost := OLD.packaging_cost;
    NEW.glue_cost := OLD.glue_cost;
    NEW.other_cost := OLD.other_cost;
    NEW.product_name := OLD.product_name;
    NEW.printer_name := OLD.printer_name;
    NEW.filament_name := OLD.filament_name;
    NEW.printer_id := OLD.printer_id;
    RETURN NEW;
  END IF;

  IF NEW.product_id IS NULL OR NEW.profile_id IS NULL OR NEW.quantity < 1 THEN
    RAISE EXCEPTION 'Produto, ficha de produção e quantidade válida são obrigatórios para o lote';
  END IF;

  v_details := public.calc_product_unit_cost_details(NEW.product_id, NEW.produced_at, NEW.profile_id);
  IF v_details IS NULL THEN
    RAISE EXCEPTION 'Não há ficha técnica/custo válido para o produto e a data do lote';
  END IF;

  SELECT pp.printer_id INTO v_printer_id
  FROM public.product_production_profiles pp
  WHERE pp.id = NEW.profile_id AND pp.product_id = NEW.product_id;

  v_costs := v_details->'costs';
  SELECT p.name INTO v_product_name FROM public.products p WHERE p.id = NEW.product_id;
  NEW.printer_id := v_printer_id;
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
  NEW.total_cost := NEW.unit_cost * NEW.quantity;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_production_batch_cost() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS production_batches_cost_guard ON public.production_batches;
CREATE TRIGGER production_batches_cost_guard
  BEFORE INSERT OR UPDATE ON public.production_batches
  FOR EACH ROW EXECUTE FUNCTION public.enforce_production_batch_cost();