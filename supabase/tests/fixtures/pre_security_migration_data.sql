-- Sanitized rows representing records that already existed before the
-- audit/authorship/grant migrations. Never use production customer data here.
INSERT INTO auth.users (
  id, aud, role, email, encrypted_password,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES (
  '11111111-2222-4333-8444-555555555501',
  'authenticated', 'authenticated', 'migration-admin@example.invalid', '',
  '{}'::jsonb, '{}'::jsonb, now(), now()
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.catalog_admins (user_id)
VALUES ('11111111-2222-4333-8444-555555555501')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.products (
  id, name, slug, description, price_mode, price, availability, published
) VALUES (
  '11111111-2222-4333-8444-555555555502',
  'Migration compatibility fixture', 'migration-compatibility-fixture',
  'Sanitized pre-existing catalog product', 'fixed', 12.25, 'available', true
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sales (id, total_amount, notes, created_by)
VALUES (
  '11111111-2222-4333-8444-555555555503',
  0, 'Pre-existing sale fixture',
  '11111111-2222-4333-8444-555555555501'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sale_items (
  id, sale_id, product_id, product_name, quantity, unit_price, line_total
) VALUES (
  '11111111-2222-4333-8444-555555555504',
  '11111111-2222-4333-8444-555555555503',
  '11111111-2222-4333-8444-555555555502',
  'Migration compatibility fixture', 2, 12.25, 24.50
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.can_expenses (
  id, title, category, description, supplier, purchase_date,
  total_amount, payment_method, installments_count, installments_paid,
  created_by
) VALUES (
  '11111111-2222-4333-8444-555555555505',
  'Pre-existing expense fixture', 'materials',
  'Sanitized migration test data', 'Fixture supplier', current_date,
  85.00, 'pix', 1, 1,
  '11111111-2222-4333-8444-555555555501'
) ON CONFLICT (id) DO NOTHING;
