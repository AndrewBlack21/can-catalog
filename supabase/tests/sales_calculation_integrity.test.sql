-- Regression tests for sales and sale_items calculation integrity.
-- Run only against the disposable local Supabase database.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at
) VALUES
  ('abababab-abab-4bab-8bab-ababababab01', 'authenticated', 'authenticated',
   'sales-integrity-one@example.invalid', '', now()),
  ('abababab-abab-4bab-8bab-ababababab02', 'authenticated', 'authenticated',
   'sales-integrity-two@example.invalid', '', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.catalog_admins (user_id)
VALUES ('abababab-abab-4bab-8bab-ababababab01')
ON CONFLICT (user_id) DO NOTHING;

SELECT plan(10);

-- A caller-supplied sale total is ignored; an empty sale starts at zero.
INSERT INTO public.sales (id, total_amount, created_by)
VALUES (
  'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01',
  999,
  'abababab-abab-4bab-8bab-ababababab01'
);

SELECT is(
  (SELECT total_amount FROM public.sales
   WHERE id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01'),
  0::numeric,
  'new sale total is derived from its items'
);

-- Item line_total is calculated by the database, not trusted from the client.
INSERT INTO public.sale_items (
  id, sale_id, product_name, quantity, unit_price, line_total
) VALUES (
  'dededede-dede-4ded-8ded-dedededed001',
  'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01',
  'Integrity item A', 2, 12.50, 1
);

SELECT is(
  (SELECT line_total FROM public.sale_items
   WHERE id = 'dededede-dede-4ded-8ded-dedededed001'),
  25::numeric,
  'line_total is quantity multiplied by unit_price'
);
SELECT is(
  (SELECT total_amount FROM public.sales
   WHERE id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01'),
  25::numeric,
  'sale total updates after inserting an item'
);

UPDATE public.sale_items
SET quantity = 3, unit_price = 10, line_total = 1
WHERE id = 'dededede-dede-4ded-8ded-dedededed001';

SELECT is(
  (SELECT line_total FROM public.sale_items
   WHERE id = 'dededede-dede-4ded-8ded-dedededed001'),
  30::numeric,
  'line_total is recalculated after quantity or price changes'
);
SELECT is(
  (SELECT total_amount FROM public.sales
   WHERE id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01'),
  30::numeric,
  'sale total updates after editing an item'
);

INSERT INTO public.sale_items (
  id, sale_id, product_name, quantity, unit_price, line_total
) VALUES (
  'dededede-dede-4ded-8ded-dedededed002',
  'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01',
  'Integrity item B', 1, 5, 0
);

SELECT is(
  (SELECT total_amount FROM public.sales
   WHERE id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01'),
  35::numeric,
  'sale total sums all item subtotals'
);

-- Direct edits to sales.total_amount cannot override the item sum.
UPDATE public.sales
SET total_amount = 500
WHERE id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01';

SELECT is(
  (SELECT total_amount FROM public.sales
   WHERE id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01'),
  35::numeric,
  'direct total_amount updates are recalculated from items'
);

-- Moving an item recalculates both the old and new sale.
INSERT INTO public.sales (id, total_amount, created_by)
VALUES (
  'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd02',
  0,
  'abababab-abab-4bab-8bab-ababababab01'
);

UPDATE public.sale_items
SET sale_id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd02'
WHERE id = 'dededede-dede-4ded-8ded-dedededed002';

SELECT is(
  (SELECT total_amount FROM public.sales
   WHERE id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01'),
  30::numeric,
  'moving an item recalculates the original sale'
);
SELECT is(
  (SELECT total_amount FROM public.sales
   WHERE id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd02'),
  5::numeric,
  'moving an item recalculates the destination sale'
);

DELETE FROM public.sale_items
WHERE id = 'dededede-dede-4ded-8ded-dedededed002';

SELECT is(
  (SELECT total_amount FROM public.sales
   WHERE id = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd02'),
  0::numeric,
  'deleting an item recalculates its sale total'
);

SELECT * FROM finish();
ROLLBACK;
