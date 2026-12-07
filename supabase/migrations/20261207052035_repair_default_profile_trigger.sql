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
    WHERE product_id = NEW.product_id
      AND effective_from = NEW.effective_from
      AND id <> NEW.id
      AND is_default = true;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_default_product_production_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS product_production_profile_default ON public.product_production_profiles;
CREATE TRIGGER product_production_profile_default
  BEFORE INSERT OR UPDATE OF is_default, product_id, effective_from
  ON public.product_production_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_default_product_production_profile();