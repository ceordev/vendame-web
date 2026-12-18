-- Replace any existing open QR when switching billing cycles/plans (respecting
-- subscription_one_open_qr), and show only completed/review payments in history.

CREATE OR REPLACE FUNCTION public.begin_subscription_payment(
  p_plan_id uuid,
  p_environment text,
  p_buyer_id uuid,
  p_provider text DEFAULT 'bnb',
  p_interval_months integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_store public.stores;
  v_plan public.subscription_plans;
  v_pay public.subscription_payments;
  v_day date := (now() AT TIME ZONE 'America/La_Paz')::date;
  v_provider text := coalesce(nullif(trim(p_provider), ''), 'bnb');
  v_months integer := CASE WHEN p_interval_months = 12 THEN 12 ELSE 1 END;
  v_amount numeric;
  v_base numeric;
BEGIN
  IF p_buyer_id IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión' USING errcode = '42501';
  END IF;

  SELECT * INTO v_store
  FROM public.stores
  WHERE owner_id = p_buyer_id
    AND status = 'active'
  LIMIT 1;

  IF v_store.id IS NULL THEN
    RAISE EXCEPTION 'Necesitas una tienda activa para contratar Pro';
  END IF;

  SELECT * INTO v_plan
  FROM public.subscription_plans
  WHERE id = p_plan_id
    AND active
    AND interval_months = 1
    AND lower(trim(name)) IN ('pro', 'vendame pro', 'véndame pro');

  IF v_plan.id IS NULL OR v_plan.price <= 0 THEN
    RAISE EXCEPTION 'El plan no está disponible';
  END IF;

  IF v_months = 12 THEN
    IF NOT coalesce(v_plan.annual_enabled, false) THEN
      RAISE EXCEPTION 'El plan anual no está disponible';
    END IF;
    v_amount := v_plan.price * 11;
    v_base := coalesce(v_plan.base_price, v_plan.price) * 11;
  ELSE
    v_amount := v_plan.price;
    v_base := coalesce(v_plan.base_price, v_plan.price);
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('bnb-subscription:' || v_store.id, 0));

  SELECT * INTO v_pay
  FROM public.subscription_payments
  WHERE store_id = v_store.id
    AND status IN ('initializing', 'pending')
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_pay.id IS NOT NULL THEN
    IF v_pay.plan_id = v_plan.id
      AND v_pay.interval_months = v_months
      AND v_pay.amount = v_amount
      AND v_pay.environment = p_environment
      AND v_pay.expires_at > now() THEN
      RETURN to_jsonb(v_pay) || jsonb_build_object('created', false);
    END IF;

    -- Close the previous open QR so the user can generate a new one (e.g. switched Monthly <-> Annual).
    UPDATE public.subscription_payments
    SET status = 'expired'
    WHERE store_id = v_store.id
      AND status IN ('initializing', 'pending');
  END IF;

  IF (
    SELECT count(*)
    FROM public.subscription_payments
    WHERE store_id = v_store.id
      AND created_at > now() - interval '1 hour'
  ) >= 10 THEN
    RAISE EXCEPTION 'Alcanzaste el límite de intentos. Intenta más tarde';
  END IF;

  INSERT INTO public.subscription_payments (
    store_id,
    buyer_id,
    plan_id,
    plan_name,
    amount,
    interval_months,
    base_price,
    discount_type,
    discount_value,
    provider,
    environment,
    generation_date,
    expires_at
  )
  VALUES (
    v_store.id,
    p_buyer_id,
    v_plan.id,
    v_plan.name,
    v_amount,
    v_months,
    v_base,
    v_plan.discount_type,
    v_plan.discount_value,
    v_provider,
    p_environment,
    v_day,
    now() + interval '24 hours'
  )
  RETURNING * INTO v_pay;

  RETURN to_jsonb(v_pay) || jsonb_build_object('created', true);
END
$function$;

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
      AND status IN ('paid', 'review')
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
