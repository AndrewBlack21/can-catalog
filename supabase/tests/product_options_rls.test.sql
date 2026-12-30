BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

INSERT INTO auth.users (id, aud, role, email, encrypted_password, email_confirmed_at) VALUES
  ('abababab-abab-4bab-8bab-ababababab01', 'authenticated', 'authenticated', 'kit-admin@example.invalid', '', now()),
  ('bcbcbcbc-bcbc-4bcb-8bcb-bcbcbcbcbc02', 'authenticated', 'authenticated', 'kit-user@example.invalid', '', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.catalog_admins (user_id)
VALUES ('abababab-abab-4bab-8bab-ababababab01')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.products (id, name, slug, description, price_mode, price, availability, published) VALUES
  ('cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd03', 'Kit público fixture', 'kit-public-fixture', '', 'fixed', 10, 'available', true),
  ('dededede-dede-4ede-8ede-dedededed004', 'Kit oculto fixture', 'kit-hidden-fixture', '', 'fixed', 10, 'available', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.product_options (id, product_id, name, option_type, price, active, sort_order) VALUES
  ('efefefef-efef-4fef-8fef-efefefefef05', 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd03', 'Kit ativo', 'kit', 50, true, 1),
  ('f0f0f0f0-f0f0-40f0-80f0-f0f0f0f0f006', 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd03', 'Kit inativo', 'kit', 40, false, 2),
  ('10101010-1010-4010-8010-101010101007', 'dededede-dede-4ede-8ede-dedededed004', 'Kit produto oculto', 'kit', 30, true, 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.product_option_items (id, option_id, name, min_quantity, max_quantity, sort_order) VALUES
  ('11111111-1111-4111-8111-111111111108', 'efefefef-efef-4fef-8fef-efefefefef05', 'Peça pública', 0, 2, 1),
  ('12121212-1212-4212-8212-121212121209', 'f0f0f0f0-f0f0-40f0-80f0-f0f0f0f0f006', 'Peça inativa', 0, 2, 1),
  ('13131313-1313-4313-8313-131313131310', '10101010-1010-4010-8010-101010101007', 'Peça produto oculto', 0, 2, 1)
ON CONFLICT (id) DO NOTHING;

SELECT plan(18);

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT is((SELECT count(*)::int FROM public.product_options WHERE id = 'efefefef-efef-4fef-8fef-efefefefef05'), 1, 'anon can read an active option for a published product');
SELECT is((SELECT count(*)::int FROM public.product_options WHERE id = 'f0f0f0f0-f0f0-40f0-80f0-f0f0f0f0f006'), 0, 'anon cannot read an inactive option');
SELECT is((SELECT count(*)::int FROM public.product_options WHERE id = '10101010-1010-4010-8010-101010101007'), 0, 'anon cannot read options for an unpublished product');
SELECT is((SELECT count(*)::int FROM public.product_option_items WHERE id = '11111111-1111-4111-8111-111111111108'), 1, 'anon can read items for an active published option');
SELECT is((SELECT count(*)::int FROM public.product_option_items WHERE id = '12121212-1212-4212-8212-121212121209'), 0, 'anon cannot read items for an inactive option');
SELECT is((SELECT count(*)::int FROM public.product_option_items WHERE id = '13131313-1313-4313-8313-131313131310'), 0, 'anon cannot read items for an unpublished product');
SELECT throws_ok(
  $$INSERT INTO public.product_options (product_id, name, option_type, price) VALUES ('cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd03', 'Blocked', 'single', 1)$$,
  '42501', NULL, 'anon cannot insert product options'
);
SELECT throws_ok(
  $$INSERT INTO public.product_option_items (option_id, name) VALUES ('efefefef-efef-4fef-8fef-efefefefef05', 'Blocked')$$,
  '42501', NULL, 'anon cannot insert kit items'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"bcbcbcbc-bcbc-4bcb-8bcb-bcbcbcbcbc02"}', true);
SELECT is((SELECT count(*)::int FROM public.product_options WHERE id = 'efefefef-efef-4fef-8fef-efefefefef05'), 1, 'non-admin can read the public active option');
SELECT is((SELECT count(*)::int FROM public.product_options WHERE id = 'f0f0f0f0-f0f0-40f0-80f0-f0f0f0f0f006'), 0, 'non-admin cannot read inactive options');
SELECT throws_ok(
  $$INSERT INTO public.product_options (product_id, name, option_type, price) VALUES ('cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd03', 'Blocked', 'single', 1)$$,
  '42501', NULL, 'non-admin cannot insert product options'
);
SELECT throws_ok(
  $$INSERT INTO public.product_option_items (option_id, name) VALUES ('efefefef-efef-4fef-8fef-efefefefef05', 'Blocked')$$,
  '42501', NULL, 'non-admin cannot insert kit items'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"abababab-abab-4bab-8bab-ababababab01"}', true);
SELECT is((SELECT count(*)::int FROM public.product_options WHERE product_id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd03'), 2, 'admin can read active and inactive options');
INSERT INTO public.product_options (id, product_id, name, option_type, price)
VALUES ('14141414-1414-4414-8414-141414141411', 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd03', 'Admin option', 'single', 15);
SELECT is((SELECT count(*)::int FROM public.product_options WHERE id = '14141414-1414-4414-8414-141414141411'), 1, 'admin can create a product option');
INSERT INTO public.product_option_items (option_id, name, min_quantity, max_quantity)
VALUES ('efefefef-efef-4fef-8fef-efefefefef05', 'Admin added item', 0, 1);
SELECT is((SELECT count(*)::int FROM public.product_option_items WHERE option_id = 'efefefef-efef-4fef-8fef-efefefefef05' AND name = 'Admin added item'), 1, 'admin can create kit items');
UPDATE public.product_options SET price = 55 WHERE id = 'efefefef-efef-4fef-8fef-efefefefef05';
SELECT is((SELECT price::numeric FROM public.product_options WHERE id = 'efefefef-efef-4fef-8fef-efefefefef05'), 55::numeric, 'admin can update a product option');
DELETE FROM public.product_options WHERE id = '14141414-1414-4414-8414-141414141411';
SELECT is((SELECT count(*)::int FROM public.product_options WHERE id = '14141414-1414-4414-8414-141414141411'), 0, 'admin can delete a product option');
DELETE FROM public.product_option_items WHERE id = '11111111-1111-4111-8111-111111111108';
SELECT is((SELECT count(*)::int FROM public.product_option_items WHERE id = '11111111-1111-4111-8111-111111111108'), 0, 'admin can delete kit items');

SELECT * FROM finish();
ROLLBACK;
