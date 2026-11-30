-- Rollback (manual; run only if this migration must be reverted):
-- This migration replaces broad/default grants with an explicit least-privilege matrix.
-- To roll back, restore the prior grants from the preceding migrations:
-- GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories, public.products, public.product_images TO authenticated;
-- GRANT SELECT ON public.categories, public.products, public.product_images TO anon, authenticated;
-- GRANT SELECT ON public.catalog_admins TO authenticated;
-- GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales, public.sale_items, public.can_expenses, public.filament_types, public.product_print_details TO authenticated;
-- GRANT SELECT ON public.site_seasonal_settings TO anon, authenticated;
-- GRANT UPDATE ON public.site_seasonal_settings TO authenticated;
-- GRANT SELECT ON public.audit_logs TO authenticated;
-- GRANT EXECUTE ON FUNCTION public.is_catalog_admin() TO authenticated;
--
-- Explicit least-privilege grants for the CAN Catalog Data API.
-- RLS remains enabled and is still responsible for row-level authorization.

-- Remove inherited/default table privileges before granting only the operations
-- required by the public catalog and the authenticated admin interface.
REVOKE ALL PRIVILEGES ON TABLE
  public.categories,
  public.products,
  public.catalog_admins,
  public.product_images,
  public.filament_types,
  public.product_print_details,
  public.sales,
  public.sale_items,
  public.can_expenses,
  public.site_seasonal_settings,
  public.audit_logs
FROM anon, authenticated;

-- Public catalog: read-only access to published catalog data is further
-- constrained by the existing RLS policies.
GRANT SELECT ON TABLE
  public.categories,
  public.products,
  public.product_images,
  public.site_seasonal_settings
TO anon;

-- Authenticated clients can read public catalog data. RLS decides whether
-- they see published rows or admin-only records.
GRANT SELECT ON TABLE
  public.categories,
  public.products,
  public.product_images,
  public.site_seasonal_settings,
  public.catalog_admins,
  public.filament_types,
  public.product_print_details,
  public.sales,
  public.sale_items,
  public.can_expenses,
  public.audit_logs
TO authenticated;

-- Catalog administration. These grants do not bypass the admin RLS policies.
GRANT INSERT, UPDATE, DELETE ON TABLE
  public.categories,
  public.products,
  public.product_images
TO authenticated;

-- Internal admin workflows.
GRANT INSERT, UPDATE, DELETE ON TABLE
  public.filament_types,
  public.product_print_details,
  public.sales,
  public.sale_items,
  public.can_expenses
TO authenticated;

-- Seasonal configuration is publicly readable and admin-updatable only.
GRANT UPDATE ON TABLE public.site_seasonal_settings TO authenticated;

-- Admin registry and audit log are intentionally read-only through the API.
-- catalog_admins is provisioned out-of-band; audit_logs is written only by
-- the database trigger.

-- No public API role needs sequence access; the schema uses UUID identifiers.
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- Trigger functions are implementation details, not RPC endpoints.
REVOKE ALL PRIVILEGES ON FUNCTION
  public.set_updated_at(),
  public.refresh_product_sales_count(),
  public.calculate_sale_item_line_total(),
  public.calculate_sale_total_before_write(),
  public.sync_sale_total_after_item_write(),
  public.apply_record_authorship(),
  public.write_audit_log()
FROM PUBLIC, anon, authenticated;

-- The RLS policies call this SECURITY DEFINER helper. Only authenticated
-- requests may execute it; the function itself checks auth.uid() against the
-- private admin registry.
REVOKE ALL PRIVILEGES ON FUNCTION public.is_catalog_admin()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_catalog_admin() TO authenticated;

-- Future objects created by the migration owner must not silently inherit
-- broad API privileges. New migrations must explicitly grant what they need.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
