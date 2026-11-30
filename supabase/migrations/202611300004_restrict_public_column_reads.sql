-- Restrict anonymous reads to the exact public catalog fields.
-- Authenticated users retain table-level SELECT, still constrained by RLS.
-- Rollback (manual): GRANT SELECT ON TABLE public.products,
--   public.site_seasonal_settings TO anon;
-- Then remove the column-level grants below if reverting this hardening.

REVOKE SELECT ON TABLE
  public.products,
  public.site_seasonal_settings
FROM anon;

-- Fields selected by CatalogPage and ProductPage. Authorship metadata is
-- deliberately excluded; stock/internal administration fields are not needed
-- by the public storefront.
GRANT SELECT (
  id,
  category_id,
  name,
  slug,
  description,
  price_mode,
  price,
  availability,
  customization_enabled,
  featured,
  published,
  created_at,
  available_colors,
  featured_order,
  sales_count,
  infinitepay_product_url
) ON TABLE public.products TO anon;

-- The public experience only reads the selected theme and customization JSON.
GRANT SELECT (
  id,
  theme,
  customization
) ON TABLE public.site_seasonal_settings TO anon;
