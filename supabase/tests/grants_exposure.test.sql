BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(87);

-- Anonymous visitors: only the public catalog read surface is granted.
SELECT ok(has_table_privilege('anon', 'public.categories', 'SELECT'), 'anon can read categories');
SELECT ok(has_column_privilege('anon', 'public.products', 'name', 'SELECT'), 'anon can read public product fields');
SELECT ok(has_table_privilege('anon', 'public.product_images', 'SELECT'), 'anon can read product media metadata');
SELECT ok(has_table_privilege('anon', 'public.product_options', 'SELECT'), 'anon can read public product options subject to RLS');
SELECT ok(has_table_privilege('anon', 'public.product_option_items', 'SELECT'), 'anon can read public kit items subject to RLS');
SELECT ok(has_table_privilege('anon', 'public.campaigns', 'SELECT'), 'anon can read campaign rows subject to RLS');
SELECT ok(has_table_privilege('anon', 'public.campaign_products', 'SELECT'), 'anon can read campaign-product rows subject to RLS');
SELECT ok(has_column_privilege('anon', 'public.site_seasonal_settings', 'theme', 'SELECT'), 'anon can read public seasonal settings fields');

SELECT ok(NOT has_table_privilege('anon', 'public.sales', 'SELECT'), 'anon has no sales table privilege');
SELECT ok(NOT has_table_privilege('anon', 'public.sale_items', 'SELECT'), 'anon has no sale items table privilege');
SELECT ok(NOT has_table_privilege('anon', 'public.can_expenses', 'SELECT'), 'anon has no expenses table privilege');
SELECT ok(NOT has_table_privilege('anon', 'public.catalog_admins', 'SELECT'), 'anon has no admin registry privilege');
SELECT ok(NOT has_table_privilege('anon', 'public.filament_types', 'SELECT'), 'anon has no filament types privilege');
SELECT ok(NOT has_table_privilege('anon', 'public.product_print_details', 'SELECT'), 'anon has no print details privilege');
SELECT ok(NOT has_table_privilege('anon', 'public.audit_logs', 'SELECT'), 'anon has no audit log privilege');

-- Anonymous storefront access is column-scoped, not table-wide.
SELECT ok(NOT has_table_privilege('anon', 'public.products', 'SELECT'), 'anon has no table-wide products SELECT');
SELECT ok(NOT has_table_privilege('anon', 'public.site_seasonal_settings', 'SELECT'), 'anon has no table-wide seasonal settings SELECT');
SELECT ok(has_column_privilege('anon', 'public.products', 'id', 'SELECT'), 'anon can read public product identity');
SELECT ok(has_column_privilege('anon', 'public.products', 'sales_count', 'SELECT'), 'anon can read public product sales count');
SELECT ok(NOT has_column_privilege('anon', 'public.products', 'created_by', 'SELECT'), 'anon cannot read product creator');
SELECT ok(NOT has_column_privilege('anon', 'public.products', 'updated_by', 'SELECT'), 'anon cannot read product updater');
SELECT ok(has_column_privilege('anon', 'public.site_seasonal_settings', 'theme', 'SELECT'), 'anon can read public seasonal theme');
SELECT ok(has_column_privilege('anon', 'public.site_seasonal_settings', 'customization', 'SELECT'), 'anon can read public seasonal customization');
SELECT ok(NOT has_column_privilege('anon', 'public.site_seasonal_settings', 'updated_by', 'SELECT'), 'anon cannot read seasonal settings updater');
SELECT ok(has_table_privilege('authenticated', 'public.products', 'SELECT'), 'authenticated retains full products SELECT for admin UI');
SELECT ok(has_table_privilege('authenticated', 'public.site_seasonal_settings', 'SELECT'), 'authenticated retains full seasonal settings SELECT for admin UI');

SELECT ok(NOT has_table_privilege('anon', 'public.products', 'INSERT'), 'anon cannot insert products');
SELECT ok(NOT has_table_privilege('anon', 'public.products', 'UPDATE'), 'anon cannot update products');
SELECT ok(NOT has_table_privilege('anon', 'public.product_images', 'DELETE'), 'anon cannot delete product media');
SELECT ok(NOT has_table_privilege('anon', 'public.product_options', 'INSERT'), 'anon cannot insert product options');
SELECT ok(NOT has_table_privilege('anon', 'public.product_options', 'UPDATE'), 'anon cannot update product options');
SELECT ok(NOT has_table_privilege('anon', 'public.product_options', 'DELETE'), 'anon cannot delete product options');
SELECT ok(NOT has_table_privilege('anon', 'public.product_option_items', 'INSERT'), 'anon cannot insert kit items');
SELECT ok(NOT has_table_privilege('anon', 'public.product_option_items', 'UPDATE'), 'anon cannot update kit items');
SELECT ok(NOT has_table_privilege('anon', 'public.product_option_items', 'DELETE'), 'anon cannot delete kit items');
SELECT ok(NOT has_table_privilege('anon', 'public.site_seasonal_settings', 'UPDATE'), 'anon cannot change seasonal settings');
SELECT ok(NOT has_table_privilege('anon', 'public.sales', 'INSERT'), 'anon cannot insert sales');
SELECT ok(NOT has_table_privilege('anon', 'public.can_expenses', 'INSERT'), 'anon cannot insert expenses');
SELECT ok(NOT has_table_privilege('anon', 'public.campaigns', 'INSERT'), 'anon cannot insert campaigns');
SELECT ok(NOT has_table_privilege('anon', 'public.campaigns', 'UPDATE'), 'anon cannot update campaigns');
SELECT ok(NOT has_table_privilege('anon', 'public.campaigns', 'DELETE'), 'anon cannot delete campaigns');
SELECT ok(NOT has_table_privilege('anon', 'public.campaign_products', 'INSERT'), 'anon cannot add campaign products');
SELECT ok(NOT has_table_privilege('anon', 'public.campaign_products', 'UPDATE'), 'anon cannot update campaign products');
SELECT ok(NOT has_table_privilege('anon', 'public.campaign_products', 'DELETE'), 'anon cannot delete campaign products');
SELECT ok(NOT has_function_privilege('anon', 'public.is_catalog_admin()', 'EXECUTE'), 'anon cannot execute the admin authorization helper');

-- Authenticated role: table privileges support the admin UI, while RLS still
-- limits actual rows to catalog admins.
SELECT ok(has_table_privilege('authenticated', 'public.catalog_admins', 'SELECT'), 'authenticated can query its admin registry row');
SELECT ok(NOT has_table_privilege('authenticated', 'public.catalog_admins', 'INSERT'), 'authenticated cannot create admin registry entries');
SELECT ok(NOT has_table_privilege('authenticated', 'public.catalog_admins', 'UPDATE'), 'authenticated cannot modify admin registry entries');
SELECT ok(has_table_privilege('authenticated', 'public.audit_logs', 'SELECT'), 'authenticated can query audit logs subject to RLS');
SELECT ok(NOT has_table_privilege('authenticated', 'public.audit_logs', 'INSERT'), 'authenticated cannot insert audit log rows');
SELECT ok(NOT has_table_privilege('authenticated', 'public.audit_logs', 'UPDATE'), 'authenticated cannot modify audit log rows');
SELECT ok(NOT has_table_privilege('authenticated', 'public.audit_logs', 'DELETE'), 'authenticated cannot delete audit log rows');

SELECT ok(has_table_privilege('authenticated', 'public.sales', 'SELECT'), 'authenticated has sales read privilege');
SELECT ok(has_table_privilege('authenticated', 'public.sales', 'INSERT'), 'authenticated has sales insert privilege');
SELECT ok(has_table_privilege('authenticated', 'public.sales', 'UPDATE'), 'authenticated has sales update privilege');
SELECT ok(has_table_privilege('authenticated', 'public.sales', 'DELETE'), 'authenticated has sales delete privilege');
SELECT ok(has_table_privilege('authenticated', 'public.sale_items', 'SELECT'), 'authenticated has sale items read privilege');
SELECT ok(has_table_privilege('authenticated', 'public.sale_items', 'INSERT'), 'authenticated has sale items insert privilege');
SELECT ok(has_table_privilege('authenticated', 'public.can_expenses', 'SELECT'), 'authenticated has expenses read privilege');
SELECT ok(has_table_privilege('authenticated', 'public.can_expenses', 'INSERT'), 'authenticated has expenses insert privilege');
SELECT ok(has_table_privilege('authenticated', 'public.filament_types', 'SELECT'), 'authenticated has filament types read privilege');
SELECT ok(has_table_privilege('authenticated', 'public.filament_types', 'INSERT'), 'authenticated has filament types insert privilege');
SELECT ok(has_table_privilege('authenticated', 'public.product_print_details', 'SELECT'), 'authenticated has print details read privilege');
SELECT ok(has_table_privilege('authenticated', 'public.product_print_details', 'INSERT'), 'authenticated has print details insert privilege');
SELECT ok(has_table_privilege('authenticated', 'public.products', 'INSERT'), 'authenticated has product insert privilege');
SELECT ok(has_table_privilege('authenticated', 'public.product_images', 'INSERT'), 'authenticated has product media insert privilege');
SELECT ok(has_table_privilege('authenticated', 'public.product_options', 'SELECT'), 'authenticated can read product options');
SELECT ok(has_table_privilege('authenticated', 'public.product_options', 'INSERT'), 'authenticated can insert product options');
SELECT ok(has_table_privilege('authenticated', 'public.product_options', 'UPDATE'), 'authenticated can update product options');
SELECT ok(has_table_privilege('authenticated', 'public.product_options', 'DELETE'), 'authenticated can delete product options');
SELECT ok(has_table_privilege('authenticated', 'public.product_option_items', 'SELECT'), 'authenticated can read kit items');
SELECT ok(has_table_privilege('authenticated', 'public.product_option_items', 'INSERT'), 'authenticated can insert kit items');
SELECT ok(has_table_privilege('authenticated', 'public.product_option_items', 'UPDATE'), 'authenticated can update kit items');
SELECT ok(has_table_privilege('authenticated', 'public.product_option_items', 'DELETE'), 'authenticated can delete kit items');
SELECT ok(has_table_privilege('authenticated', 'public.campaigns', 'INSERT'), 'authenticated has campaign insert privilege');
SELECT ok(has_table_privilege('authenticated', 'public.campaign_products', 'INSERT'), 'authenticated has campaign-product insert privilege');
SELECT ok(has_table_privilege('authenticated', 'public.site_seasonal_settings', 'SELECT'), 'authenticated can read seasonal settings');
SELECT ok(has_table_privilege('authenticated', 'public.site_seasonal_settings', 'UPDATE'), 'authenticated has seasonal update privilege');
SELECT ok(NOT has_table_privilege('authenticated', 'public.site_seasonal_settings', 'INSERT'), 'authenticated cannot create extra seasonal settings rows');
SELECT ok(has_function_privilege('authenticated', 'public.is_catalog_admin()', 'EXECUTE'), 'authenticated can execute the admin authorization helper');

-- Trigger functions must not be exposed as callable PostgREST RPC functions.
SELECT ok(NOT has_function_privilege('anon', 'public.set_updated_at()', 'EXECUTE'), 'anon cannot execute set_updated_at');
SELECT ok(NOT has_function_privilege('authenticated', 'public.refresh_product_sales_count()', 'EXECUTE'), 'authenticated cannot execute refresh_product_sales_count');
SELECT ok(NOT has_function_privilege('authenticated', 'public.calculate_sale_item_line_total()', 'EXECUTE'), 'authenticated cannot execute calculate_sale_item_line_total');
SELECT ok(NOT has_function_privilege('authenticated', 'public.calculate_sale_total_before_write()', 'EXECUTE'), 'authenticated cannot execute calculate_sale_total_before_write');
SELECT ok(NOT has_function_privilege('authenticated', 'public.sync_sale_total_after_item_write()', 'EXECUTE'), 'authenticated cannot execute sync_sale_total_after_item_write');
SELECT ok(NOT has_function_privilege('authenticated', 'public.apply_record_authorship()', 'EXECUTE'), 'authenticated cannot execute apply_record_authorship');
SELECT ok(NOT has_function_privilege('authenticated', 'public.write_audit_log()', 'EXECUTE'), 'authenticated cannot execute write_audit_log');

SELECT * FROM finish();
ROLLBACK;
