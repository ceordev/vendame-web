-- Support both monthly (1) and annual (12) QR checkout in begin_subscription_payment
-- and settle_mesadepagos_subscription, reusing open QRs per (store, plan, interval, amount).

DROP FUNCTION IF EXISTS public.begin_subscription_payment(uuid, text, uuid, text);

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
    AND plan_id = v_plan.id
    AND interval_months = v_months
    AND amount = v_amount
    AND status IN ('initializing', 'pending')
    AND expires_at > now()
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_pay.id IS NOT NULL THEN
    IF v_pay.environment <> p_environment THEN
      RAISE EXCEPTION 'Existe un QR abierto en otro ambiente';
    END IF;
    RETURN to_jsonb(v_pay) || jsonb_build_object('created', false);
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

CREATE OR REPLACE FUNCTION public.settle_mesadepagos_subscription(
  p_id uuid,
  p_reference text,
  p_amount numeric,
  p_currency text,
  p_source_bank text DEFAULT NULL::text,
  p_paid_at text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_pay public.subscription_payments;
  v_sub public.seller_subscriptions;
  v_income uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_months integer;
  v_ref text := trim(coalesce(p_reference, ''));
BEGIN
  SELECT * INTO STRICT v_pay
  FROM public.subscription_payments
  WHERE id = p_id
  FOR UPDATE;

  IF v_pay.status = 'paid' THEN
    RETURN to_jsonb(v_pay);
  END IF;

  IF p_amount IS DISTINCT FROM v_pay.amount
    OR upper(trim(coalesce(p_currency, ''))) IS DISTINCT FROM upper(trim(v_pay.currency))
    OR length(v_ref) < 1
    OR v_pay.qr_id IS NULL THEN
    RAISE EXCEPTION 'Los datos del pago no coinciden con el cobro';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('bnb-subscription:' || v_pay.store_id, 0));
  PERFORM 1 FROM public.stores WHERE id = v_pay.store_id FOR UPDATE;

  IF v_pay.environment <> 'production'
    OR NOT EXISTS (
      SELECT 1 FROM public.stores
      WHERE id = v_pay.store_id
        AND status = 'active'
        AND owner_id = v_pay.buyer_id
    )
    OR NOT EXISTS (
      SELECT 1 FROM public.subscription_plans
      WHERE id = v_pay.plan_id
        AND active
    ) THEN
    UPDATE public.subscription_payments
    SET status = 'review',
        voucher_id = v_ref,
        paid_at = now(),
        source_bank = p_source_bank,
        bank_paid_at = p_paid_at,
        last_error = CASE
          WHEN environment <> 'production' THEN 'Pago de prueba (sandbox): sin ingreso ni membresía real'
          ELSE 'Pago recibido: tienda requiere revisión administrativa'
        END
    WHERE id = p_id
    RETURNING * INTO v_pay;

    RETURN to_jsonb(v_pay);
  END IF;

  SELECT * INTO v_sub
  FROM public.seller_subscriptions
  WHERE store_id = v_pay.store_id
  FOR UPDATE;

  v_months := greatest(1, coalesce(v_pay.interval_months, 1));

  v_start := CASE
    WHEN v_sub.status = 'active'
      AND v_sub.plan_id = v_pay.plan_id
      AND v_sub.starts_at <= now()
      AND v_sub.ends_at > now()
    THEN v_sub.ends_at
    ELSE now()
  END;

  v_end := ((v_start AT TIME ZONE 'America/La_Paz') + make_interval(months => v_months)) AT TIME ZONE 'America/La_Paz';

  INSERT INTO public.seller_subscriptions (
    store_id,
    plan_id,
    status,
    starts_at,
    ends_at,
    price_snapshot,
    base_price_snapshot,
    discount_type,
    discount_value,
    reference,
    notes
  )
  VALUES (
    v_pay.store_id,
    v_pay.plan_id,
    'active',
    now(),
    v_end,
    v_pay.amount,
    v_pay.base_price,
    v_pay.discount_type,
    v_pay.discount_value,
    'mesadepagos:' || v_ref,
    'Pago QR Mesa de Pagos verificado'
  )
  ON CONFLICT (store_id) DO UPDATE
  SET plan_id = excluded.plan_id,
      status = 'active',
      starts_at = CASE
        WHEN v_start > now() THEN public.seller_subscriptions.starts_at
        ELSE excluded.starts_at
      END,
      ends_at = excluded.ends_at,
      price_snapshot = excluded.price_snapshot,
      base_price_snapshot = excluded.base_price_snapshot,
      discount_type = excluded.discount_type,
      discount_value = excluded.discount_value,
      reference = excluded.reference,
      notes = excluded.notes,
      updated_at = now()
  RETURNING * INTO v_sub;

  INSERT INTO public.platform_income_items (
    channel,
    title,
    store_id,
    subscription_id,
    amount,
    status,
    period_start,
    period_end,
    paid_at,
    payment_reference,
    notes,
    created_by
  )
  VALUES (
    'subscription',
    v_pay.plan_name,
    v_pay.store_id,
    v_sub.id,
    v_pay.amount,
    'paid',
    v_start,
    v_end,
    now(),
    'mesadepagos:' || v_ref,
    'Pago QR Mesa de Pagos verificado; cobro ' || v_pay.id,
    v_pay.buyer_id
  )
  RETURNING id INTO v_income;

  UPDATE public.subscription_payments
  SET status = 'paid',
      voucher_id = v_ref,
      paid_at = now(),
      source_bank = p_source_bank,
      bank_paid_at = p_paid_at,
      subscription_id = v_sub.id,
      income_id = v_income,
      period_start = v_start,
      period_end = v_end,
      last_error = NULL
  WHERE id = p_id
  RETURNING * INTO v_pay;

  INSERT INTO public.admin_audit_log (actor_id, action, entity_id, details)
  VALUES (
    v_pay.buyer_id,
    'subscription_mesadepagos_paid',
    v_sub.id,
    jsonb_build_object(
      'payment_id', p_id,
      'voucher_id', v_ref,
      'amount', v_pay.amount,
      'currency', v_pay.currency,
      'interval_months', v_months,
      'period_start', v_start,
      'period_end', v_end,
      'plan_name', v_pay.plan_name
    )
  );

  RETURN to_jsonb(v_pay);
END
$function$;
