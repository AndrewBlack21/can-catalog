-- Rollback (manual; run only if this migration must be reverted):
-- This migration replaces broad/default grants with an explicit least-privilege matrix.
-- To roll back, restore the prior grants from the preceding migrations:
-- GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories, public.products, public.product_images, public.campaigns, public.campaign_products TO authenticated;
-- GRANT SELECT ON public.categories, public.products, public.product_images, public.campaigns, public.campaign_products TO anon, authenticated;
-- GRANT SELECT ON public.catalog_admins TO authenticated;
-- GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales, public.sale_items, public.can_expenses, public.filament_types, public.product_print_details TO authenticated;
-- GRANT SELECT ON public.site_seasonal_settings TO anon, authenticated;
-- GRANT UPDATE ON public.site_seasonal_settings TO authenticated;
-- GRANT SELECT ON public.audit_logs TO authenticated;
-- GRANT EXECUTE ON FUNCTION public.is_catalog_admin() TO authenticated;
--
-- Explicit least-privilege grants for the CAN Catalog Data API.
-- RLS remains enabled and is still responsible for row-level authorization.

REVOKE ALL PRIVILEGES ON TABLE
  public.categories, public.products, public.catalog_admins,
  public.product_images, public.filament_types, public.product_print_details,
  public.sales, public.sale_items, public.can_expenses,
  public.site_seasonal_settings, public.campaigns, public.campaign_products,
  public.audit_logs
FROM anon, authenticated;

GRANT SELECT ON TABLE
  public.categories, public.products, public.product_images,
  public.site_seasonal_settings, public.campaigns, public.campaign_products
TO anon;

GRANT SELECT ON TABLE
  public.categories, public.products, public.product_images,
  public.site_seasonal_settings, public.catalog_admins,
  public.filament_types, public.product_print_details, public.sales,
  public.sale_items, public.can_expenses, public.campaigns,
  public.campaign_products, public.audit_logs
TO authenticated;

GRANT INSERT, UPDATE, DELETE ON TABLE
  public.categories, public.products, public.product_images,
  public.campaigns, public.campaign_products
TO authenticated;

GRANT INSERT, UPDATE, DELETE ON TABLE
  public.filament_types, public.product_print_details, public.sales,
  public.sale_items, public.can_expenses
TO authenticated;

GRANT UPDATE ON TABLE public.site_seasonal_settings TO authenticated;

REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

REVOKE ALL PRIVILEGES ON FUNCTION
  public.refresh_product_sales_count(),
  public.calculate_sale_item_line_total(),
  public.calculate_sale_total_before_write(),
  public.sync_sale_total_after_item_write(),
  public.apply_record_authorship(),
  public.write_audit_log()
FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regprocedure('public.set_updated_at()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated';
  END IF;
END
$$;

-- Invoker-scoped authorization avoids bypassing catalog_admins RLS.
CREATE OR REPLACE FUNCTION public.is_catalog_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.catalog_admins AS admin
    WHERE admin.user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL PRIVILEGES ON FUNCTION public.is_catalog_admin()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_catalog_admin() TO authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
