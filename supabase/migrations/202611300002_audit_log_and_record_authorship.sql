-- Rollback (manual; run only if this migration must be reverted):
-- DROP TRIGGER IF EXISTS audit_catalog_admins ON public.catalog_admins;
-- DROP TRIGGER IF EXISTS audit_site_seasonal_settings ON public.site_seasonal_settings;
-- DROP TRIGGER IF EXISTS audit_products ON public.products;
-- DROP TRIGGER IF EXISTS audit_can_expenses ON public.can_expenses;
-- DROP TRIGGER IF EXISTS audit_sale_items ON public.sale_items;
-- DROP TRIGGER IF EXISTS audit_sales ON public.sales;
-- DROP TRIGGER IF EXISTS authorship_catalog_admins ON public.catalog_admins;
-- DROP TRIGGER IF EXISTS authorship_site_seasonal_settings ON public.site_seasonal_settings;
-- DROP TRIGGER IF EXISTS authorship_products ON public.products;
-- DROP TRIGGER IF EXISTS authorship_can_expenses ON public.can_expenses;
-- DROP TRIGGER IF EXISTS authorship_sale_items ON public.sale_items;
-- DROP TRIGGER IF EXISTS authorship_sales ON public.sales;
-- DROP FUNCTION IF EXISTS public.write_audit_log();
-- DROP FUNCTION IF EXISTS public.apply_record_authorship();
-- DROP TABLE IF EXISTS public.audit_logs;
--
-- Append-only audit trail and automatic record authorship.

ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;\nALTER TABLE public.sales ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.can_expenses ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.site_seasonal_settings ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.catalog_admins ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  table_name text NOT NULL,
  record_id text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_table_record_idx ON public.audit_logs(table_name, record_id);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM anon, authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;
DROP POLICY IF EXISTS "Admins read audit logs" ON public.audit_logs;
CREATE POLICY "Admins read audit logs" ON public.audit_logs FOR SELECT TO authenticated USING ((SELECT public.is_catalog_admin()));

CREATE OR REPLACE FUNCTION public.apply_record_authorship()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE uid uuid := (SELECT auth.uid());
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF TG_TABLE_NAME <> 'catalog_admins' AND TG_TABLE_NAME <> 'site_seasonal_settings' THEN
      IF NEW.created_by IS NULL THEN NEW.created_by := uid; END IF;
    END IF;
    IF TG_TABLE_NAME = 'catalog_admins' AND NEW.created_by IS NULL THEN NEW.created_by := uid; END IF;
    IF TG_TABLE_NAME = 'site_seasonal_settings' THEN NEW.updated_by := uid; NEW.updated_at := now(); END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF TG_TABLE_NAME IN ('sales','sale_items','can_expenses','products') THEN
      NEW.created_by := OLD.created_by;
      NEW.updated_by := uid;
      NEW.updated_at := now();
    ELSIF TG_TABLE_NAME = 'site_seasonal_settings' THEN
      NEW.updated_by := uid;
      NEW.updated_at := now();
    ELSIF TG_TABLE_NAME = 'catalog_admins' THEN
      NEW.created_by := OLD.created_by;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.write_audit_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  actor uuid := (SELECT auth.uid());
  old_row jsonb;
  new_row jsonb;
  row_key text;
BEGIN
  IF TG_OP = 'DELETE' THEN old_row := to_jsonb(OLD); row_key := CASE WHEN TG_TABLE_NAME = 'catalog_admins' THEN OLD.user_id::text ELSE OLD.id::text END;
  ELSIF TG_TABLE_NAME = 'catalog_admins' THEN
    IF TG_OP = 'UPDATE' THEN old_row := to_jsonb(OLD); new_row := to_jsonb(NEW); END IF;
    row_key := NEW.user_id::text;
  ELSE
    IF TG_OP = 'UPDATE' THEN old_row := to_jsonb(OLD); END IF;
    new_row := to_jsonb(NEW);
    row_key := NEW.id::text;
  END IF;
  IF TG_OP = 'INSERT' THEN new_row := to_jsonb(NEW); END IF;
  INSERT INTO public.audit_logs(actor_id, table_name, record_id, operation, old_data, new_data)
  VALUES(actor, TG_TABLE_NAME, row_key, TG_OP, old_row, new_row);
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.write_audit_log() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_record_authorship() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['sales','sale_items','can_expenses','products','site_seasonal_settings','catalog_admins'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS authorship_%I ON public.%I', tbl, tbl);
    EXECUTE format('CREATE TRIGGER authorship_%I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.apply_record_authorship()', tbl, tbl);
    EXECUTE format('DROP TRIGGER IF EXISTS audit_%I ON public.%I', tbl, tbl);
    EXECUTE format('CREATE TRIGGER audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.write_audit_log()', tbl, tbl);
  END LOOP;
END $$;
