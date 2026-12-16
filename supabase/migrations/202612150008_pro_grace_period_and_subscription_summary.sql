-- 10-day renewal grace period for Vendame Pro subscriptions, automatic hiding
-- of oldest excess products after grace expires (keeping most recent free-limit
-- products visible), and rich subscription overview + payment history RPC.

CREATE OR REPLACE FUNCTION public.effective_store_product_limit(p_store_id uuid)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT coalesce(
    (SELECT o.product_limit FROM public.store_product_limit_overrides o
     WHERE o.store_id = p_store_id AND (o.expires_at IS NULL OR o.expires_at > now())),
    (SELECT p.product_limit FROM public.seller_subscriptions s
     JOIN public.subscription_plans p ON p.id = s.plan_id
     WHERE s.store_id = p_store_id
       AND s.status = 'active'
       AND s.starts_at <= now()
       AND s.ends_at + interval '10 days' > now()
       AND p.active = true
     ORDER BY s.ends_at DESC LIMIT 1),
    (SELECT greatest(1, least(10000, (c.value #>> '{}')::integer))
     FROM public.commerce_settings c WHERE c.key = 'free_product_limit'),
    6
  );
$$;

CREATE OR REPLACE FUNCTION public.effective_store_variant_limit(p_store_id uuid)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT coalesce(
    (SELECT greatest(1, least(20, coalesce(p.variant_limit, 4)))
     FROM public.seller_subscriptions s
     JOIN public.subscription_plans p ON p.id = s.plan_id
     WHERE s.store_id = p_store_id
       AND s.status = 'active'
       AND s.starts_at <= now()
       AND s.ends_at + interval '10 days' > now()
       AND p.active = true
     ORDER BY s.ends_at DESC LIMIT 1),
    (SELECT greatest(1, least(20, (c.value #>> '{}')::integer))
     FROM public.commerce_settings c WHERE c.key = 'free_variant_limit'),
    2
  );
$$;

CREATE OR REPLACE FUNCTION public.get_my_seller_pro_access()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_store_id uuid;
  v_plan public.subscription_plans%rowtype;
  v_subscription public.seller_subscriptions%rowtype;
  v_in_grace boolean := false;
  v_has_access boolean := false;
  v_had_pro boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT store_row.id
  INTO v_store_id
  FROM public.stores store_row
  WHERE store_row.owner_id = auth.uid()
    AND store_row.status = 'active'
  LIMIT 1;

  SELECT plan_row.*
  INTO v_plan
  FROM public.subscription_plans plan_row
  WHERE plan_row.active = true
  ORDER BY plan_row.created_at DESC
  LIMIT 1;

  IF v_store_id IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM public.seller_subscriptions s WHERE s.store_id = v_store_id
    ) INTO v_had_pro;

    SELECT subscription_row.*
    INTO v_subscription
    FROM public.seller_subscriptions subscription_row
    JOIN public.subscription_plans plan_row
      ON plan_row.id = subscription_row.plan_id
    WHERE subscription_row.store_id = v_store_id
      AND subscription_row.status = 'active'
      AND subscription_row.starts_at <= now()
      AND subscription_row.ends_at + interval '10 days' > now()
      AND plan_row.active = true
    ORDER BY subscription_row.ends_at DESC
    LIMIT 1;

    IF v_subscription.id IS NOT NULL THEN
      v_has_access := true;
      v_in_grace := v_subscription.ends_at <= now();
      SELECT plan_row.*
      INTO v_plan
      FROM public.subscription_plans plan_row
      WHERE plan_row.id = v_subscription.plan_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'has_active_subscription', v_has_access,
    'in_grace_period', v_in_grace,
    'had_pro_before', v_had_pro,
    'plan_name', coalesce(v_plan.name, 'Véndame Pro'),
    'price', v_plan.price,
    'interval_months', coalesce(v_plan.interval_months, 1),
    'product_limit', v_plan.product_limit,
    'starts_at', v_subscription.starts_at,
    'ends_at', v_subscription.ends_at,
    'grace_ends_at', CASE WHEN v_subscription.ends_at IS NOT NULL THEN v_subscription.ends_at + interval '10 days' ELSE NULL END
  );
END;
$$;

-- Hide oldest excess products (keeping only the most recent free_limit products
-- visible) once a store's 10-day grace period after Pro expiration has passed.
CREATE OR REPLACE FUNCTION public.enforce_expired_pro_product_limits(
  p_store_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_free_limit integer;
  v_store record;
  v_hidden_total integer := 0;
  v_hidden_now integer := 0;
BEGIN
  SELECT coalesce(
    (SELECT greatest(1, least(10000, (c.value #>> '{}')::integer))
     FROM public.commerce_settings c WHERE c.key = 'free_product_limit'),
    6
  ) INTO v_free_limit;

  FOR v_store IN
    SELECT s.id
    FROM public.stores s
    WHERE (p_store_id IS NULL OR s.id = p_store_id)
      AND EXISTS (
        SELECT 1 FROM public.seller_subscriptions sub WHERE sub.store_id = s.id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.seller_subscriptions sub
        JOIN public.subscription_plans pl ON pl.id = sub.plan_id
        WHERE sub.store_id = s.id
          AND sub.status = 'active'
          AND sub.starts_at <= now()
          AND sub.ends_at + interval '10 days' > now()
          AND pl.active = true
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.store_product_limit_overrides ov
        WHERE ov.store_id = s.id
          AND (ov.expires_at IS NULL OR ov.expires_at > now())
      )
  LOOP
    WITH ranked AS (
      SELECT id,
             row_number() OVER (ORDER BY created_at DESC, id DESC) AS rn
      FROM public.products
      WHERE store_id = v_store.id
        AND is_visible = true
    )
    UPDATE public.products p
    SET is_visible = false,
        updated_at = now()
    FROM ranked r
    WHERE p.id = r.id
      AND r.rn > v_free_limit;

    GET DIAGNOSTICS v_hidden_now = ROW_COUNT;
    v_hidden_total := v_hidden_total + v_hidden_now;
  END LOOP;

  RETURN v_hidden_total;
END;
$$;

-- Rich overview for "Mi suscripción" (current state, grace countdown, quota, payment history)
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

  -- Enforce post-grace product hiding if 10-day renewal window already elapsed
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
