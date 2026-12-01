-- Verifies that security migrations preserve rows that predate authorship
-- columns and audit triggers. The CI workflow seeds these fixtures before
-- applying migrations 202611300002 through 202611300004.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(26);

-- Existing records survive the migrations and retain their original values.
SELECT is((SELECT count(*)::int FROM public.products WHERE id='11111111-2222-4333-8444-555555555502'), 1, 'pre-existing product is preserved');
SELECT is((SELECT count(*)::int FROM public.sales WHERE id='11111111-2222-4333-8444-555555555503'), 1, 'pre-existing sale is preserved');
SELECT is((SELECT count(*)::int FROM public.sale_items WHERE id='11111111-2222-4333-8444-555555555504'), 1, 'pre-existing sale item is preserved');
SELECT is((SELECT count(*)::int FROM public.can_expenses WHERE id='11111111-2222-4333-8444-555555555505'), 1, 'pre-existing expense is preserved');

SELECT is((SELECT created_by FROM public.sales WHERE id='11111111-2222-4333-8444-555555555503'), '11111111-2222-4333-8444-555555555501'::uuid, 'existing sale creator is preserved');
SELECT is((SELECT created_by FROM public.can_expenses WHERE id='11111111-2222-4333-8444-555555555505'), '11111111-2222-4333-8444-555555555501'::uuid, 'existing expense creator is preserved');
SELECT is((SELECT created_by FROM public.products WHERE id='11111111-2222-4333-8444-555555555502'), NULL::uuid, 'new product authorship column remains null for historical row');
SELECT is((SELECT created_by FROM public.sale_items WHERE id='11111111-2222-4333-8444-555555555504'), NULL::uuid, 'new sale item authorship column remains null for historical row');
SELECT is((SELECT created_by FROM public.catalog_admins WHERE user_id='11111111-2222-4333-8444-555555555501'), NULL::uuid, 'new admin authorship column remains null for historical row');
SELECT is((SELECT updated_by FROM public.site_seasonal_settings WHERE id=1), NULL::uuid, 'new seasonal updater column remains null for historical row');
SELECT is((SELECT updated_by FROM public.sales WHERE id='11111111-2222-4333-8444-555555555503'), NULL::uuid, 'new sale updater column remains null for historical row');
SELECT is((SELECT updated_by FROM public.can_expenses WHERE id='11111111-2222-4333-8444-555555555505'), NULL::uuid, 'new expense updater column remains null for historical row');
SELECT is((SELECT count(*)::int FROM public.audit_logs), 0, 'migration does not fabricate audit events for historical rows');

-- Exercise all audited table families using an existing catalog administrator.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"11111111-2222-4333-8444-555555555501"}', true);

UPDATE public.sales SET notes='Updated by compatibility test' WHERE id='11111111-2222-4333-8444-555555555503';
UPDATE public.products SET description='Updated by compatibility test' WHERE id='11111111-2222-4333-8444-555555555502';
UPDATE public.sale_items SET quantity=3 WHERE id='11111111-2222-4333-8444-555555555504';
UPDATE public.can_expenses SET title='Updated expense fixture' WHERE id='11111111-2222-4333-8444-555555555505';
UPDATE public.site_seasonal_settings SET theme='custom' WHERE id=1;
UPDATE public.catalog_admins SET created_at=created_at WHERE user_id='11111111-2222-4333-8444-555555555501';

RESET ROLE;

SELECT is((SELECT created_by FROM public.sales WHERE id='11111111-2222-4333-8444-555555555503'), '11111111-2222-4333-8444-555555555501'::uuid, 'updating a sale does not replace its original creator');
SELECT is((SELECT updated_by FROM public.sales WHERE id='11111111-2222-4333-8444-555555555503'), '11111111-2222-4333-8444-555555555501'::uuid, 'sale updater is recorded');
SELECT is((SELECT created_by FROM public.products WHERE id='11111111-2222-4333-8444-555555555502'), NULL::uuid, 'updating a historical product does not invent its creator');
SELECT is((SELECT updated_by FROM public.products WHERE id='11111111-2222-4333-8444-555555555502'), '11111111-2222-4333-8444-555555555501'::uuid, 'product updater is recorded');
SELECT is((SELECT created_by FROM public.sale_items WHERE id='11111111-2222-4333-8444-555555555504'), NULL::uuid, 'updating a historical sale item does not invent its creator');
SELECT is((SELECT updated_by FROM public.sale_items WHERE id='11111111-2222-4333-8444-555555555504'), '11111111-2222-4333-8444-555555555501'::uuid, 'sale item updater is recorded');
SELECT is((SELECT created_by FROM public.can_expenses WHERE id='11111111-2222-4333-8444-555555555505'), '11111111-2222-4333-8444-555555555501'::uuid, 'updating an expense preserves its original creator');
SELECT is((SELECT updated_by FROM public.can_expenses WHERE id='11111111-2222-4333-8444-555555555505'), '11111111-2222-4333-8444-555555555501'::uuid, 'expense updater is recorded');
SELECT is((SELECT updated_by FROM public.site_seasonal_settings WHERE id=1), '11111111-2222-4333-8444-555555555501'::uuid, 'seasonal settings updater is recorded');
SELECT is((SELECT created_by FROM public.catalog_admins WHERE user_id='11111111-2222-4333-8444-555555555501'), NULL::uuid, 'updating an admin row preserves its historical null creator');
SELECT ok((SELECT count(*) >= 6 FROM public.audit_logs), 'updates across audited tables create audit records');
SELECT ok(EXISTS (
  SELECT 1 FROM public.audit_logs
  WHERE table_name='products'
    AND record_id='11111111-2222-4333-8444-555555555502'
    AND operation='UPDATE'
    AND old_data->>'description'='Sanitized pre-existing catalog product'
    AND new_data->>'description'='Updated by compatibility test'
), 'audit log stores old and new product snapshots');
SELECT is((SELECT total_amount FROM public.sales WHERE id='11111111-2222-4333-8444-555555555503'), 36.75::numeric, 'existing sale total remains consistent after updating an item');

SELECT * FROM finish();
ROLLBACK;
