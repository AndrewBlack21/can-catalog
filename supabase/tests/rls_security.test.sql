-- CAN Catalog RLS regression tests.
-- Run only against the disposable local Supabase database:
--   supabase db reset --local && supabase test db
-- Never point this test suite at production.
begin;

create extension if not exists pgtap with schema extensions;

-- Stable fixture identities; all data is rolled back at the end.
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at
) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'authenticated', 'authenticated',
   'rls-admin@example.invalid', '', now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'authenticated', 'authenticated',
   'rls-user@example.invalid', '', now())
on conflict (id) do nothing;

insert into public.catalog_admins (user_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1')
on conflict (user_id) do nothing;

insert into public.sales (id, total_amount, notes, created_by)
values ('cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 12.50, 'RLS fixture',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1')
on conflict (id) do nothing;

insert into public.sale_items (
  id, sale_id, product_name, quantity, unit_price, line_total
) values (
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd4',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
  'RLS fixture item', 1, 12.50, 12.50
) on conflict (id) do nothing;

insert into public.can_expenses (
  id, title, category, total_amount, payment_method,
  installments_count, installments_paid, created_by
) values (
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5',
  'RLS fixture expense', 'other', 5.00, 'pix', 1, 1,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
) on conflict (id) do nothing;

insert into public.filament_types (
  id, name, material, color, spool_weight_g, spool_price, active
) values (
  'ffffffff-ffff-4fff-8fff-fffffffffff6',
  'RLS fixture PLA', 'PLA', 'white', 1000, 80, true
) on conflict (id) do nothing;

select plan(30);

-- Anonymous visitors must not read any administrative/financial dataset.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

-- Public roles cannot read internal authorship metadata or use SELECT *.
select throws_ok(
  $q$select created_by from public.products$q$, '42501', NULL,
  'anon cannot read product created_by'
);
select throws_ok(
  $q$select updated_by from public.products$q$, '42501', NULL,
  'anon cannot read product updated_by'
);
select throws_ok(
  $q$select * from public.products$q$, '42501', NULL,
  'anon cannot select all product columns'
);
select throws_ok(
  $q$select updated_by from public.site_seasonal_settings$q$, '42501', NULL,
  'anon cannot read seasonal settings updated_by'
);
select throws_ok(
  $q$select * from public.site_seasonal_settings$q$, '42501', NULL,
  'anon cannot select all seasonal settings columns'
);

select throws_ok(
  $q$select * from public.sales$q$, '42501', NULL,
  'anon has no table privilege to read sales'
);
select throws_ok(
  $q$select * from public.sale_items$q$, '42501', NULL,
  'anon has no table privilege to read sale items'
);
select throws_ok(
  $$select * from public.can_expenses$$, '42501', NULL,
  'anon cannot read can_expenses'
);
select throws_ok(
  $$select * from public.catalog_admins$$, '42501', NULL,
  'anon cannot read catalog_admins'
);
select throws_ok(
  $q$select * from public.filament_types$q$, '42501', NULL,
  'anon has no table privilege to read filament types'
);

-- Anonymous writes are rejected on financial and admin tables.
select throws_ok(
  $$insert into public.sales (total_amount) values (1)$$, '42501', NULL,
  'anon cannot insert sales'
);
select throws_ok(
  $$insert into public.can_expenses
    (title, category, total_amount, payment_method, installments_count, installments_paid)
    values ('blocked', 'other', 1, 'pix', 1, 1)$$, '42501', NULL,
  'anon cannot insert expenses'
);
reset role;

-- A signed-in user without an admin row must see no protected records.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"role":"authenticated","sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2"}',
  true
);

select is((select count(*)::int from public.sales), 0,
  'non-admin cannot read sales rows');
select is((select count(*)::int from public.sale_items), 0,
  'non-admin cannot read sale item rows');
select is((select count(*)::int from public.can_expenses), 0,
  'non-admin cannot read expense rows');
select is((select count(*)::int from public.catalog_admins), 0,
  'non-admin cannot read admin registry rows');
select is((select count(*)::int from public.filament_types), 0,
  'non-admin cannot read filament types');

select throws_ok(
  $$insert into public.sales (total_amount) values (1)$$, '42501', NULL,
  'non-admin cannot insert sales'
);
select throws_ok(
  $$insert into public.sale_items
    (sale_id, product_name, quantity, unit_price, line_total)
    values ('cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 'blocked', 1, 1, 1)$$,
  '42501', NULL, 'non-admin cannot insert sale items'
);
select throws_ok(
  $$insert into public.can_expenses
    (title, category, total_amount, payment_method, installments_count, installments_paid)
    values ('blocked', 'other', 1, 'pix', 1, 1)$$, '42501', NULL,
  'non-admin cannot insert expenses'
);
select throws_ok(
  $$insert into public.filament_types
    (name, material, color, spool_weight_g, spool_price)
    values ('blocked', 'PLA', 'black', 1000, 50)$$, '42501', NULL,
  'non-admin cannot insert filament types'
);
select throws_ok(
  $$insert into public.catalog_admins (user_id)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2')$$, '42501', NULL,
  'non-admin cannot promote itself to admin'
);
reset role;

-- An admin can use the existing sales, expense and filament workflows.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"role":"authenticated","sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"}',
  true
);

select is((select count(*)::int from public.sales
  where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'), 1,
  'admin can read sales');
select is((select count(*)::int from public.sale_items
  where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4'), 1,
  'admin can read sale items');
select is((select count(*)::int from public.can_expenses
  where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5'), 1,
  'admin can read expenses');
select is((select count(*)::int from public.filament_types
  where id = 'ffffffff-ffff-4fff-8fff-fffffffffff6'), 1,
  'admin can read filament types');

insert into public.sales (id, total_amount, notes)
values ('12121212-1212-4212-8212-121212121212', 20, 'Admin workflow test');
select is((select count(*)::int from public.sales
  where id = '12121212-1212-4212-8212-121212121212'), 1,
  'admin can create a sale');

insert into public.can_expenses (
  title, category, total_amount, payment_method,
  installments_count, installments_paid
) values ('Admin workflow test', 'other', 2, 'pix', 1, 1);
select is((select count(*)::int from public.can_expenses
  where title = 'Admin workflow test'), 1,
  'admin can create an expense');

insert into public.filament_types (
  name, material, color, spool_weight_g, spool_price
) values ('Admin workflow test', 'PLA', 'blue', 1000, 75);
select is((select count(*)::int from public.filament_types
  where name = 'Admin workflow test'), 1,
  'admin can create a filament type');

select throws_ok(
  $$insert into public.catalog_admins (user_id)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2')$$, '42501', NULL,
  'even an admin cannot add another admin through the public API'
);

select * from finish();
rollback;
