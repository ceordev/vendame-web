-- Plan structure update:
-- - Free: 6 products, 2 variants, 3 images per product
-- - Pro: 35 products, 4 variants, 5 images per product
-- - Plan visibility (is_public), display_order, annual billing (pay 11 months = save 1 month),
--   and promotional pricing/labels (e.g., "Pro Fundador", crossed-out BOB & USD prices, promo duration).

INSERT INTO public.commerce_settings (key, value, description)
VALUES (
  'free_image_limit',
  '3'::jsonb,
  'Cantidad máxima de imágenes por producto en Vendame Gratis.'
)
ON CONFLICT (key) DO UPDATE
SET value = '3'::jsonb,
    description = EXCLUDED.description,
    updated_at = now();

ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS image_limit integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS promo_label text,
  ADD COLUMN IF NOT EXISTS promo_duration_months integer,
  ADD COLUMN IF NOT EXISTS international_base_price numeric,
  ADD COLUMN IF NOT EXISTS annual_enabled boolean NOT NULL DEFAULT true;

-- Update default Vendame Pro plan from 100 -> 35 products, 4 variants, 5 images, clean UTF-8 copy
UPDATE public.subscription_plans
SET product_limit = 35,
    variant_limit = 4,
    image_limit = 5,
    is_public = true,
    annual_enabled = true,
    description = 'Más catálogo, personalización de tienda, puntos de recojo y analítica ampliada.'
WHERE lower(trim(name)) IN ('pro', 'vendame pro', 'véndame pro')
  AND product_limit = 100;

-- Effective image limit per store (Pro + 10-day grace -> plan.image_limit, else free_image_limit)
CREATE OR REPLACE FUNCTION public.effective_store_image_limit(p_store_id uuid)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT coalesce(
    (SELECT greatest(1, least(10, coalesce(p.image_limit, 5)))
     FROM public.seller_subscriptions s
     JOIN public.subscription_plans p ON p.id = s.plan_id
     WHERE s.store_id = p_store_id
       AND s.status = 'active'
       AND s.starts_at <= now()
       AND s.ends_at + interval '10 days' > now()
       AND p.active = true
     ORDER BY s.ends_at DESC LIMIT 1),
    (SELECT greatest(1, least(10, (c.value #>> '{}')::integer))
     FROM public.commerce_settings c WHERE c.key = 'free_image_limit'),
    3
  );
$$;

GRANT EXECUTE ON FUNCTION public.effective_store_image_limit(uuid) TO authenticated;

-- Include image_limit in get_my_product_quota()
CREATE OR REPLACE FUNCTION public.get_my_product_quota()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_store_id uuid;
  v_limit integer;
  v_variant_limit integer;
  v_image_limit integer;
  v_used integer;
  v_source text;
BEGIN
  SELECT store_row.id INTO v_store_id
  FROM public.stores store_row
  WHERE store_row.owner_id = auth.uid();

  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'No se encontró la tienda del vendedor';
  END IF;

  v_limit := public.effective_store_product_limit(v_store_id);
  v_variant_limit := public.effective_store_variant_limit(v_store_id);
  v_image_limit := public.effective_store_image_limit(v_store_id);

  SELECT count(*) INTO v_used
  FROM public.products product_row
  WHERE product_row.store_id = v_store_id
    AND product_row.is_visible = true;

  IF EXISTS (
    SELECT 1 FROM public.store_product_limit_overrides override_row
    WHERE override_row.store_id = v_store_id
      AND (override_row.expires_at IS NULL OR override_row.expires_at > now())
  ) THEN
    v_source := 'override';
  ELSIF EXISTS (
    SELECT 1
    FROM public.seller_subscriptions subscription_row
    JOIN public.subscription_plans plan_row ON plan_row.id = subscription_row.plan_id
    WHERE subscription_row.store_id = v_store_id
      AND subscription_row.status = 'active'
      AND subscription_row.starts_at <= now()
      AND subscription_row.ends_at + interval '10 days' > now()
      AND plan_row.active = true
  ) THEN
    v_source := 'subscription';
  ELSE
    v_source := 'free';
  END IF;

  RETURN jsonb_build_object(
    'store_id', v_store_id,
    'limit', v_limit,
    'variant_limit', v_variant_limit,
    'image_limit', v_image_limit,
    'used', v_used,
    'remaining', greatest(0, v_limit - v_used),
    'source', v_source
  );
END;
$$;

-- Include visibility, image/variant limits, annual pricing (11x = save 1 month) and promos in public offer
CREATE OR REPLACE FUNCTION public.get_public_storefront_offer()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT jsonb_build_object(
    'downloads', public.get_app_downloads(),
    'free_limits', jsonb_build_object(
      'product_limit', coalesce((SELECT (value #>> '{}')::integer FROM public.commerce_settings WHERE key = 'free_product_limit'), 6),
      'variant_limit', coalesce((SELECT (value #>> '{}')::integer FROM public.commerce_settings WHERE key = 'free_variant_limit'), 2),
      'image_limit', coalesce((SELECT (value #>> '{}')::integer FROM public.commerce_settings WHERE key = 'free_image_limit'), 3)
    ),
    'plans', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'description', coalesce(p.description, ''),
          'price', p.price,
          'base_price', p.base_price,
          'discount_type', coalesce(p.discount_type, 'none'),
          'discount_value', coalesce(p.discount_value, 0),
          'interval_months', p.interval_months,
          'product_limit', p.product_limit,
          'variant_limit', coalesce(p.variant_limit, 4),
          'image_limit', coalesce(p.image_limit, 5),
          'currency', 'BOB',
          'international_price', p.international_price,
          'international_base_price', p.international_base_price,
          'promo_label', p.promo_label,
          'promo_duration_months', p.promo_duration_months,
          'annual_enabled', coalesce(p.annual_enabled, true),
          'annual_price', CASE WHEN coalesce(p.annual_enabled, true) AND p.interval_months = 1 THEN round(p.price * 11, 2) ELSE NULL END,
          'annual_base_price', CASE WHEN coalesce(p.annual_enabled, true) AND p.interval_months = 1 THEN round(coalesce(p.base_price, p.price) * 12, 2) ELSE NULL END,
          'annual_international_price', CASE WHEN coalesce(p.annual_enabled, true) AND p.interval_months = 1 AND p.international_price IS NOT NULL THEN round(p.international_price * 11, 2) ELSE NULL END,
          'annual_international_base_price', CASE WHEN coalesce(p.annual_enabled, true) AND p.interval_months = 1 AND p.international_price IS NOT NULL THEN round(coalesce(p.international_base_price, p.international_price) * 12, 2) ELSE NULL END,
          'can_checkout', p.price > 0
        )
        ORDER BY p.display_order ASC, p.interval_months ASC, p.price ASC, p.id ASC
      )
      FROM public.subscription_plans p
      WHERE p.active = true
        AND coalesce(p.is_public, true) = true
    ), '[]'::jsonb)
  );
$$;

-- Admin: get/set Free plan limits (products, variants, images)
CREATE OR REPLACE FUNCTION public.admin_get_free_plan_limits()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_products integer;
  v_variants integer;
  v_images integer;
BEGIN
  PERFORM public.admin_require();
  SELECT (value #>> '{}')::integer INTO v_products FROM public.commerce_settings WHERE key = 'free_product_limit';
  SELECT (value #>> '{}')::integer INTO v_variants FROM public.commerce_settings WHERE key = 'free_variant_limit';
  SELECT (value #>> '{}')::integer INTO v_images FROM public.commerce_settings WHERE key = 'free_image_limit';
  RETURN jsonb_build_object(
    'product_limit', greatest(1, least(10000, coalesce(v_products, 6))),
    'variant_limit', greatest(1, least(20, coalesce(v_variants, 2))),
    'image_limit', greatest(1, least(10, coalesce(v_images, 3)))
  );
END;
$$;

DROP FUNCTION IF EXISTS public.admin_set_free_plan_limits(integer, integer);

CREATE OR REPLACE FUNCTION public.admin_set_free_plan_limits(
  p_product_limit integer,
  p_variant_limit integer,
  p_image_limit integer DEFAULT 3
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  PERFORM public.admin_require();
  IF p_product_limit IS NULL OR p_product_limit < 1 OR p_product_limit > 10000 THEN
    RAISE EXCEPTION 'Indica un límite entero entre 1 y 10000 productos.';
  END IF;
  IF p_variant_limit IS NULL OR p_variant_limit < 1 OR p_variant_limit > 20 THEN
    RAISE EXCEPTION 'Indica un límite entero entre 1 y 20 variantes.';
  END IF;
  IF p_image_limit IS NULL OR p_image_limit < 1 OR p_image_limit > 10 THEN
    RAISE EXCEPTION 'Indica un límite entero entre 1 y 10 imágenes.';
  END IF;

  INSERT INTO public.commerce_settings (key, value, description, updated_by, updated_at)
  VALUES
    ('free_product_limit', to_jsonb(p_product_limit), 'Cantidad de productos activos permitidos en Vendame Gratis.', auth.uid(), now()),
    ('free_variant_limit', to_jsonb(p_variant_limit), 'Límite gratuito de variantes por producto.', auth.uid(), now()),
    ('free_image_limit', to_jsonb(p_image_limit), 'Cantidad máxima de imágenes por producto en Vendame Gratis.', auth.uid(), now())
  ON CONFLICT (key) DO UPDATE
  SET value = EXCLUDED.value,
      updated_by = auth.uid(),
      updated_at = now();

  INSERT INTO public.admin_audit_log (actor_id, action, details)
  VALUES (
    auth.uid(),
    'free_plan_limits_update',
    jsonb_build_object(
      'product_limit', p_product_limit,
      'variant_limit', p_variant_limit,
      'image_limit', p_image_limit
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_free_plan_limits(integer, integer, integer) TO authenticated;

-- Admin: update plan limits, visibility, annual billing, and promo fields
DROP FUNCTION IF EXISTS public.admin_set_plan_limits(uuid, integer, integer, text);

CREATE OR REPLACE FUNCTION public.admin_set_plan_limits(
  p_plan_id uuid,
  p_product_limit integer,
  p_variant_limit integer,
  p_notes text,
  p_image_limit integer DEFAULT 5,
  p_is_public boolean DEFAULT true,
  p_annual_enabled boolean DEFAULT true,
  p_promo_label text DEFAULT NULL,
  p_promo_duration_months integer DEFAULT NULL,
  p_international_base_price numeric DEFAULT NULL,
  p_display_order integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_promo text := nullif(left(btrim(coalesce(p_promo_label, '')), 60), '');
BEGIN
  PERFORM public.admin_require();
  IF p_plan_id IS NULL THEN
    RAISE EXCEPTION 'Plan inválido.';
  END IF;
  IF p_product_limit IS NULL OR p_product_limit < 1 OR p_product_limit > 10000 THEN
    RAISE EXCEPTION 'Indica un límite entero entre 1 y 10000 productos.';
  END IF;
  IF p_variant_limit IS NULL OR p_variant_limit < 1 OR p_variant_limit > 20 THEN
    RAISE EXCEPTION 'Indica un límite entero entre 1 y 20 variantes.';
  END IF;
  IF p_image_limit IS NULL OR p_image_limit < 1 OR p_image_limit > 10 THEN
    RAISE EXCEPTION 'Indica un límite entero entre 1 y 10 imágenes.';
  END IF;
  IF char_length(trim(coalesce(p_notes, ''))) < 5 THEN
    RAISE EXCEPTION 'Indica un motivo de al menos 5 caracteres.';
  END IF;

  UPDATE public.subscription_plans
  SET product_limit = p_product_limit,
      variant_limit = p_variant_limit,
      image_limit = p_image_limit,
      is_public = coalesce(p_is_public, true),
      annual_enabled = coalesce(p_annual_enabled, true),
      promo_label = v_promo,
      promo_duration_months = CASE WHEN p_promo_duration_months IS NOT NULL AND p_promo_duration_months > 0 THEN p_promo_duration_months ELSE NULL END,
      international_base_price = CASE WHEN p_international_base_price IS NOT NULL AND p_international_base_price > 0 THEN p_international_base_price ELSE NULL END,
      display_order = coalesce(p_display_order, 0)
  WHERE id = p_plan_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el plan seleccionado.';
  END IF;

  INSERT INTO public.admin_audit_log (actor_id, action, entity_id, details)
  VALUES (
    auth.uid(),
    'plan_limits_update',
    p_plan_id,
    jsonb_build_object(
      'product_limit', p_product_limit,
      'variant_limit', p_variant_limit,
      'image_limit', p_image_limit,
      'is_public', coalesce(p_is_public, true),
      'annual_enabled', coalesce(p_annual_enabled, true),
      'promo_label', v_promo,
      'promo_duration_months', p_promo_duration_months,
      'international_base_price', p_international_base_price,
      'display_order', coalesce(p_display_order, 0),
      'notes', trim(p_notes)
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_plan_limits(uuid, integer, integer, text, integer, boolean, boolean, text, integer, numeric, integer) TO authenticated;
