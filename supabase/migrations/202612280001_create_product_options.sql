-- The live database may not have the helper from the original schema bootstrap.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- CAN Catalog: fixed-price product options and configurable kit contents.
-- This migration is intentionally additive. Existing products keep their current behavior.

CREATE TABLE public.product_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  option_type text NOT NULL CHECK (option_type IN ('single', 'kit')),
  price numeric(10,2) NOT NULL CHECK (price >= 0),
  discount_type text CHECK (discount_type IN ('amount', 'percent')),
  discount_value numeric(10,2) CHECK (discount_value >= 0),
  customization_fields jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(customization_fields) = 'array'),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_options_discount_consistency CHECK (
    (discount_type IS NULL AND discount_value IS NULL)
    OR (discount_type = 'amount' AND discount_value IS NOT NULL AND discount_value <= price)
    OR (discount_type = 'percent' AND discount_value IS NOT NULL AND discount_value <= 100)
  )
);

CREATE TABLE public.product_option_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  option_id uuid NOT NULL REFERENCES public.product_options(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  min_quantity integer NOT NULL DEFAULT 0 CHECK (min_quantity >= 0),
  max_quantity integer NOT NULL DEFAULT 1 CHECK (max_quantity >= min_quantity),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX product_options_product_idx
  ON public.product_options (product_id, active, sort_order);
CREATE INDEX product_option_items_option_idx
  ON public.product_option_items (option_id, sort_order);

CREATE TRIGGER product_options_set_updated_at
BEFORE UPDATE ON public.product_options
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_option_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public reads active options for published products"
ON public.product_options FOR SELECT TO anon, authenticated
USING (
  active = true
  AND EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_id AND p.published = true
  )
);

CREATE POLICY "Admins manage product options"
ON public.product_options FOR ALL TO authenticated
USING ((SELECT public.is_catalog_admin()))
WITH CHECK ((SELECT public.is_catalog_admin()));

CREATE POLICY "Public reads items for active options"
ON public.product_option_items FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.product_options o
    JOIN public.products p ON p.id = o.product_id
    WHERE o.id = option_id AND o.active = true AND p.published = true
  )
);

CREATE POLICY "Admins manage product option items"
ON public.product_option_items FOR ALL TO authenticated
USING ((SELECT public.is_catalog_admin()))
WITH CHECK ((SELECT public.is_catalog_admin()));

REVOKE ALL PRIVILEGES ON TABLE public.product_options, public.product_option_items
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.product_options, public.product_option_items
TO anon, authenticated;

GRANT INSERT, UPDATE, DELETE ON TABLE public.product_options, public.product_option_items
TO authenticated;
