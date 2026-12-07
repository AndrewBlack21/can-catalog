-- Rollback (manual; run only if this migration must be reverted):
-- DROP TRIGGER IF EXISTS sales_recalculate_total_before_write ON public.sales;
-- DROP TRIGGER IF EXISTS sale_items_calculate_line_total_before_write ON public.sale_items;
-- DROP TRIGGER IF EXISTS sale_items_sync_sale_total_after_write ON public.sale_items;
-- DROP FUNCTION IF EXISTS public.calculate_sale_total_before_write();
-- DROP FUNCTION IF EXISTS public.calculate_sale_item_line_total();
-- DROP FUNCTION IF EXISTS public.sync_sale_total_after_item_write();
--
-- Enforce item subtotals and sale totals at the database layer.
-- Existing sales and sale_items rows are normalized by the final UPDATEs below.

CREATE OR REPLACE FUNCTION public.calculate_sale_item_line_total()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.line_total := NEW.quantity * NEW.unit_price;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.calculate_sale_total_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  SELECT COALESCE(SUM(item.line_total), 0)::numeric(12, 2)
    INTO NEW.total_amount
  FROM public.sale_items AS item
  WHERE item.sale_id = NEW.id;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_sale_total_after_item_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  target_sale_id uuid;
  recalculated_total numeric(12, 2);
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.sale_id IS DISTINCT FROM NEW.sale_id THEN
    target_sale_id := OLD.sale_id;

    PERFORM 1
    FROM public.sales
    WHERE id = target_sale_id
    FOR UPDATE;

    SELECT COALESCE(SUM(item.line_total), 0)::numeric(12, 2)
      INTO recalculated_total
    FROM public.sale_items AS item
    WHERE item.sale_id = target_sale_id;

    UPDATE public.sales
    SET total_amount = recalculated_total
    WHERE id = target_sale_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    target_sale_id := OLD.sale_id;
  ELSE
    target_sale_id := NEW.sale_id;
  END IF;

  PERFORM 1
  FROM public.sales
  WHERE id = target_sale_id
  FOR UPDATE;

  SELECT COALESCE(SUM(item.line_total), 0)::numeric(12, 2)
    INTO recalculated_total
  FROM public.sale_items AS item
  WHERE item.sale_id = target_sale_id;

  UPDATE public.sales
  SET total_amount = recalculated_total
  WHERE id = target_sale_id;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sales_recalculate_total_before_write ON public.sales;
CREATE TRIGGER sales_recalculate_total_before_write
BEFORE INSERT OR UPDATE OF total_amount
ON public.sales
FOR EACH ROW
EXECUTE FUNCTION public.calculate_sale_total_before_write();

DROP TRIGGER IF EXISTS sale_items_calculate_line_total_before_write ON public.sale_items;
CREATE TRIGGER sale_items_calculate_line_total_before_write
BEFORE INSERT OR UPDATE OF quantity, unit_price, line_total
ON public.sale_items
FOR EACH ROW
EXECUTE FUNCTION public.calculate_sale_item_line_total();

DROP TRIGGER IF EXISTS sale_items_sync_sale_total_after_write ON public.sale_items;
CREATE TRIGGER sale_items_sync_sale_total_after_write
AFTER INSERT OR UPDATE OR DELETE
ON public.sale_items
FOR EACH ROW
EXECUTE FUNCTION public.sync_sale_total_after_item_write();

-- Normalize any rows that predate these safeguards.
UPDATE public.sale_items
SET line_total = quantity * unit_price
WHERE line_total IS DISTINCT FROM quantity * unit_price;

UPDATE public.sales AS sale
SET total_amount = COALESCE((
  SELECT SUM(item.line_total)
  FROM public.sale_items AS item
  WHERE item.sale_id = sale.id
), 0)::numeric(12, 2)
WHERE sale.total_amount IS DISTINCT FROM COALESCE((
  SELECT SUM(item.line_total)
  FROM public.sale_items AS item
  WHERE item.sale_id = sale.id
), 0)::numeric(12, 2);
