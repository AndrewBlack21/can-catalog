BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(7);

INSERT INTO auth.users (id, aud, role, email, encrypted_password, email_confirmed_at)
VALUES
  ('a1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'campaign-admin@example.invalid', '', now()),
  ('b1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'campaign-user@example.invalid', '', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.catalog_admins (user_id)
VALUES ('a1111111-1111-4111-8111-111111111111')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.products (id, name, slug, description, price_mode, price, availability, published)
VALUES
  ('c1111111-1111-4111-8111-111111111111', 'Campaign public product', 'campaign-public-fixture', '', 'fixed', 10, 'available', true),
  ('d1111111-1111-4111-8111-111111111111', 'Campaign private product', 'campaign-private-fixture', '', 'fixed', 10, 'available', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.campaigns (id, name, slug, headline, starts_at, ends_at, is_active)
VALUES
  ('e1111111-1111-4111-8111-111111111111', 'Active fixture', 'natal', 'Active campaign', now() - interval '1 day', now() + interval '1 day', true),
  ('f1111111-1111-4111-8111-111111111111', 'Inactive fixture', 'black-friday', 'Inactive campaign', now() - interval '2 days', now() - interval '1 day', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.campaign_products (campaign_id, product_id)
VALUES
  ('e1111111-1111-4111-8111-111111111111', 'c1111111-1111-4111-8111-111111111111'),
  ('e1111111-1111-4111-8111-111111111111', 'd1111111-1111-4111-8111-111111111111'),
  ('f1111111-1111-4111-8111-111111111111', 'c1111111-1111-4111-8111-111111111111')
ON CONFLICT DO NOTHING;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.role', 'anon', true);
SELECT is((SELECT count(*)::int FROM public.campaigns WHERE id = 'e1111111-1111-4111-8111-111111111111'), 1, 'anon can read an active campaign');
SELECT is((SELECT count(*)::int FROM public.campaigns WHERE id = 'f1111111-1111-4111-8111-111111111111'), 0, 'anon cannot read an out-of-window campaign');
SELECT is((SELECT count(*)::int FROM public.campaign_products WHERE campaign_id = 'e1111111-1111-4111-8111-111111111111'), 1, 'anon sees only published products in active campaigns');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"b1111111-1111-4111-8111-111111111111"}', true);
SELECT is((SELECT count(*)::int FROM public.campaigns WHERE id = 'e1111111-1111-4111-8111-111111111111'), 1, 'non-admin authenticated user sees active campaigns only');
SELECT throws_ok(
  $$INSERT INTO public.campaigns (name, slug, headline, starts_at, ends_at) VALUES ('Forbidden', 'natal', 'Forbidden', now(), now() + interval '1 day')$$,
  '42501', NULL, 'non-admin cannot create a campaign'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"a1111111-1111-4111-8111-111111111111"}', true);
INSERT INTO public.campaigns (name, slug, headline, starts_at, ends_at)
VALUES ('Admin-created fixture', 'dia-das-maes', 'Admin campaign', now(), now() + interval '1 day');
SELECT is((SELECT count(*)::int FROM public.campaigns WHERE name = 'Admin-created fixture'), 1, 'catalog admin can create a campaign');
INSERT INTO public.campaign_products (campaign_id, product_id)
SELECT id, 'c1111111-1111-4111-8111-111111111111'
FROM public.campaigns WHERE name = 'Admin-created fixture';
SELECT is((SELECT count(*)::int FROM public.campaign_products cp JOIN public.campaigns c ON c.id=cp.campaign_id WHERE c.name='Admin-created fixture'), 1, 'catalog admin can attach a product to a campaign');

SELECT * FROM finish();
ROLLBACK;
