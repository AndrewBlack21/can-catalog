-- Reconcile campaign tables that exist in the deployed CAN Catalog schema
-- but were missing from the repository's local migration chain.
-- Safe for the deployed schema: CREATE TABLE IF NOT EXISTS leaves existing
-- rows and table definitions untouched; policies are recreated identically.

CREATE TABLE IF NOT EXISTS public.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  slug text NOT NULL CHECK (slug IN ('black-friday', 'natal', 'dia-das-maes', 'dia-dos-pais')),
  headline text NOT NULL CHECK (char_length(trim(headline)) BETWEEN 1 AND 160),
  subtitle text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  priority integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  banner_path text,
  theme_colors jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT campaigns_valid_period CHECK (ends_at > starts_at),
  CONSTRAINT campaigns_theme_colors_object CHECK (jsonb_typeof(theme_colors) = 'object')
);

CREATE TABLE IF NOT EXISTS public.campaign_products (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  promo_price numeric CHECK (promo_price IS NULL OR promo_price >= 0),
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (campaign_id, product_id)
);

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage campaigns" ON public.campaigns;
CREATE POLICY "Admins manage campaigns"
  ON public.campaigns FOR ALL TO authenticated
  USING ((SELECT public.is_catalog_admin()))
  WITH CHECK ((SELECT public.is_catalog_admin()));

DROP POLICY IF EXISTS "Public reads currently active campaigns" ON public.campaigns;
CREATE POLICY "Public reads currently active campaigns"
  ON public.campaigns FOR SELECT TO anon, authenticated
  USING (is_active = true AND now() >= starts_at AND now() <= ends_at);

DROP POLICY IF EXISTS "Admins manage campaign products" ON public.campaign_products;
CREATE POLICY "Admins manage campaign products"
  ON public.campaign_products FOR ALL TO authenticated
  USING ((SELECT public.is_catalog_admin()))
  WITH CHECK ((SELECT public.is_catalog_admin()));

DROP POLICY IF EXISTS "Public reads products from active campaigns" ON public.campaign_products;
CREATE POLICY "Public reads products from active campaigns"
  ON public.campaign_products FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.campaigns AS campaign
      JOIN public.products AS product ON product.id = campaign_products.product_id
      WHERE campaign.id = campaign_products.campaign_id
        AND campaign.is_active = true
        AND now() >= campaign.starts_at
        AND now() <= campaign.ends_at
        AND product.published = true
    )
  );
