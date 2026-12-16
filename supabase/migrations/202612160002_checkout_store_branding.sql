-- Include Pro store branding (logo + colors) in get_store_checkout_options so
-- the checkout modal reflects the store's theme consistently from both product and cart.

CREATE OR REPLACE FUNCTION public.get_store_checkout_options(p_store_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_store record;
  v_pickup_points jsonb := '[]'::jsonb;
  v_completed integer := 0;
  v_qr_active boolean := false;
  v_is_pro boolean := false;
BEGIN
  SELECT s.id, s.name, s.city, s.country_code, s.currency_code, s.shipping_scope, s.shipping_countries,
         s.business_mode, s.physical_address, s.payment_recipient_name, s.payment_recipient_verified,
         s.accepted_payment_methods, s.delivery_options, s.direct_confirmation_enabled,
         s.payment_qr_url, s.payment_qr_expires_at, s.payment_bank_accounts,
         s.logo_url, s.brand_primary_color, s.brand_accent_color, s.brand_emphasis_color
  INTO v_store
  FROM public.stores s
  WHERE s.id = p_store_id AND s.status = 'active';

  IF NOT FOUND THEN RAISE EXCEPTION 'Store not found'; END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.seller_subscriptions sub
    JOIN public.subscription_plans pl ON pl.id = sub.plan_id
    WHERE sub.store_id = p_store_id
      AND sub.status = 'active'
      AND sub.starts_at <= now()
      AND sub.ends_at + interval '10 days' > now()
      AND pl.active = true
  ) INTO v_is_pro;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', pp.id,
        'name', pp.name,
        'city', pp.city,
        'address', pp.address,
        'instructions', pp.instructions
      )
      ORDER BY pp.created_at ASC
    ),
    '[]'::jsonb
  ) INTO v_pickup_points
  FROM public.store_pickup_points pp
  WHERE pp.store_id = p_store_id AND pp.is_active = true;

  SELECT count(*)::integer INTO v_completed
  FROM public.orders
  WHERE store_id = p_store_id AND status = 'completed';

  v_qr_active := v_store.payment_qr_url IS NOT NULL
    AND (v_store.payment_qr_expires_at IS NULL OR v_store.payment_qr_expires_at >= now());

  RETURN jsonb_build_object(
    'store_id', v_store.id,
    'store_name', v_store.name,
    'city', v_store.city,
    'country_code', coalesce(v_store.country_code, 'BO'),
    'currency_code', coalesce(v_store.currency_code, 'BOB'),
    'shipping_scope', coalesce(v_store.shipping_scope, 'national'),
    'shipping_countries', coalesce(v_store.shipping_countries, ARRAY[coalesce(v_store.country_code, 'BO')]),
    'business_mode', coalesce(v_store.business_mode, 'virtual'),
    'physical_address', v_store.physical_address,
    'recipient_name', v_store.payment_recipient_name,
    'recipient_verified', coalesce(v_store.payment_recipient_verified, false),
    'accepted_payment_methods', coalesce(v_store.accepted_payment_methods, ARRAY['qr', 'bank_transfer', 'cash']::text[]),
    'delivery_options', coalesce(v_store.delivery_options, ARRAY['carrier', 'local_delivery', 'pickup']::text[]),
    'direct_confirmation_enabled', (coalesce(v_store.direct_confirmation_enabled, false) AND v_completed >= 10),
    'has_qr', v_qr_active,
    'has_bank_accounts', (jsonb_typeof(coalesce(v_store.payment_bank_accounts, '[]'::jsonb)) = 'array' AND jsonb_array_length(coalesce(v_store.payment_bank_accounts, '[]'::jsonb)) > 0),
    'pickup_points', v_pickup_points,
    'logo_url', CASE WHEN v_is_pro THEN v_store.logo_url ELSE NULL END,
    'brand_primary_color', CASE WHEN v_is_pro THEN v_store.brand_primary_color ELSE NULL END,
    'brand_accent_color', CASE WHEN v_is_pro THEN v_store.brand_accent_color ELSE NULL END,
    'brand_emphasis_color', CASE WHEN v_is_pro THEN v_store.brand_emphasis_color ELSE NULL END
  );
END;
$$;
