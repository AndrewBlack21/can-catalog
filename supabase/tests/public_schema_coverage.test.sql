BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(4);

-- Every table in the exposed public schema must have RLS enabled.
SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
  ),
  'every public table has row-level security enabled'
);

-- Table-wide anonymous SELECT is reserved for public catalog lookup tables
-- whose complete row shape is intentionally public. Products and seasonal settings are column-scoped.
SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND has_table_privilege('anon', c.oid, 'SELECT')
      AND c.relname NOT IN ('categories', 'product_images', 'campaigns', 'campaign_products', 'product_options', 'product_option_items')
  ),
  'anon has no unexpected table-wide SELECT grants in public'
);

-- No table in public may grant anonymous write access.
SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND (
        has_table_privilege('anon', c.oid, 'INSERT')
        OR has_table_privilege('anon', c.oid, 'UPDATE')
        OR has_table_privilege('anon', c.oid, 'DELETE')
      )
  ),
  'anon has no table-level write grants in public'
);

-- Even column-level grants must stay inside the explicit storefront allowlist.
SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND has_any_column_privilege('anon', c.oid, 'SELECT')
      AND c.relname NOT IN (
        'categories',
        'product_images',
        'campaigns',
        'campaign_products',
        'product_options',
        'product_option_items',
        'products',
        'site_seasonal_settings'
      )
  ),
  'anon has no column-level SELECT grants outside the public catalog allowlist'
);

SELECT * FROM finish();
ROLLBACK;
