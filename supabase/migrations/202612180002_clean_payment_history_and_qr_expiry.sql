-- Exclude technical pre-QR failures (failed with qr_id IS NULL) from user payment history.
CREATE OR REPLACE FUNCTION public.get_my_subscription_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_store record;
  v_sub record;
  v_state text := 'never';
  v_grace_ends timestamptz := NULL;
  v_days_left integer := 0;
  v_grace_days_left integer := 0;
  v_free_limit integer := 6;
  v_limit integer := 6;
  v_variant_limit integer := 2;
  v_used integer := 0;
  v_total_products integer := 0;
  v_payments jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, name, status
  INTO v_store
  FROM public.stores
  WHERE owner_id = v_uid
  LIMIT 1;

  IF v_store.id IS NULL THEN
    RETURN jsonb_build_object(
      'has_store', false,
      'state', 'never',
      'payments', '[]'::jsonb
    );
  END IF;

  PERFORM public.enforce_expired_pro_product_limits(v_store.id);

  SELECT coalesce(
    (SELECT greatest(1, least(10000, (c.value #>> '{}')::integer))
     FROM public.commerce_settings c WHERE c.key = 'free_product_limit'),
    6
  ) INTO v_free_limit;

  SELECT
    s.id,
    s.status,
    s.starts_at,
    s.ends_at,
    s.price_snapshot,
    p.name AS plan_name,
    p.price AS plan_price,
    coalesce(p.interval_months, 1) AS interval_months,
    p.product_limit AS plan_product_limit,
    coalesce(p.variant_limit, 4) AS plan_variant_limit
  INTO v_sub
  FROM public.seller_subscriptions s
  LEFT JOIN public.subscription_plans p ON p.id = s.plan_id
  WHERE s.store_id = v_store.id
  ORDER BY s.ends_at DESC
  LIMIT 1;

  IF v_sub.id IS NOT NULL THEN
    v_grace_ends := v_sub.ends_at + interval '10 days';
    IF v_sub.status = 'active' AND v_sub.ends_at > now() THEN
      v_state := 'active';
      v_days_left := greatest(0, ceil(extract(epoch FROM (v_sub.ends_at - now())) / 86400.0)::integer);
      v_grace_days_left := 10;
    ELSIF v_sub.status = 'active' AND v_grace_ends > now() THEN
      v_state := 'grace';
      v_days_left := 0;
      v_grace_days_left := greatest(1, ceil(extract(epoch FROM (v_grace_ends - now())) / 86400.0)::integer);
    ELSE
      v_state := 'expired';
      v_days_left := 0;
      v_grace_days_left := 0;
    END IF;
  END IF;

  v_limit := public.effective_store_product_limit(v_store.id);
  v_variant_limit := public.effective_store_variant_limit(v_store.id);

  SELECT count(*)::integer INTO v_used
  FROM public.products
  WHERE store_id = v_store.id AND is_visible = true;

  SELECT count(*)::integer INTO v_total_products
  FROM public.products
  WHERE store_id = v_store.id;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', sp.id,
        'plan_name', coalesce(sp.plan_name, 'Véndame Pro'),
        'amount', sp.amount,
        'currency', coalesce(sp.currency, 'BOB'),
        'interval_months', coalesce(sp.interval_months, 1),
        'status', sp.status,
        'provider', coalesce(sp.provider, 'bnb'),
        'voucher_id', sp.voucher_id,
        'period_start', sp.period_start,
        'period_end', sp.period_end,
        'paid_at', sp.paid_at,
        'created_at', sp.created_at
      )
      ORDER BY sp.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_payments
  FROM (
    SELECT *
    FROM public.subscription_payments
    WHERE store_id = v_store.id
      AND NOT (status = 'failed' AND qr_id IS NULL)
    ORDER BY created_at DESC
    LIMIT 25
  ) sp;

  RETURN jsonb_build_object(
    'has_store', true,
    'store_id', v_store.id,
    'store_name', v_store.name,
    'store_status', v_store.status,
    'state', v_state,
    'grace_days_total', 10,
    'plan_name', coalesce(v_sub.plan_name, 'Plan Gratis'),
    'price', coalesce(v_sub.price_snapshot, v_sub.plan_price),
    'interval_months', coalesce(v_sub.interval_months, 1),
    'starts_at', v_sub.starts_at,
    'ends_at', v_sub.ends_at,
    'grace_ends_at', v_grace_ends,
    'days_remaining', v_days_left,
    'grace_days_remaining', v_grace_days_left,
    'quota', jsonb_build_object(
      'used', v_used,
      'total_products', v_total_products,
      'hidden_products', greatest(0, v_total_products - v_used),
      'limit', v_limit,
      'variant_limit', v_variant_limit,
      'free_limit', v_free_limit
    ),
    'payments', v_payments
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_subscription_overview() TO authenticated;
