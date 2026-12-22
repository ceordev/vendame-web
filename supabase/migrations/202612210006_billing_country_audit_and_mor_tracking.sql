-- Track billing_country, card_country, ip_country, and managed_payments_enabled
-- on every subscription sale (initial and recurring renewals) for tax auditability.

ALTER TABLE public.subscription_payments
  ADD COLUMN IF NOT EXISTS ip_country text,
  ADD COLUMN IF NOT EXISTS billing_country text,
  ADD COLUMN IF NOT EXISTS card_country text;

ALTER TABLE public.seller_subscriptions
  ADD COLUMN IF NOT EXISTS managed_payments_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.platform_income_items
  ADD COLUMN IF NOT EXISTS managed_payments_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS billing_country text,
  ADD COLUMN IF NOT EXISTS card_country text;

CREATE INDEX IF NOT EXISTS subscription_payments_tax_audit_idx
  ON public.subscription_payments (provider, managed_payments_enabled, billing_country, card_country)
  WHERE status = 'paid';

-- Update settle_subscription_payment to record billing_country, card_country, and managed_payments_enabled
DROP FUNCTION IF EXISTS public.settle_subscription_payment(uuid, text, text, numeric, text, text, text, text, text, timestamptz, timestamptz, boolean);

CREATE OR REPLACE FUNCTION public.settle_subscription_payment(
  p_id uuid,
  p_provider text,
  p_reference text,
  p_amount numeric,
  p_currency text,
  p_source_label text DEFAULT NULL::text,
  p_paid_at text DEFAULT NULL::text,
  p_external_subscription_id text DEFAULT NULL::text,
  p_external_customer_id text DEFAULT NULL::text,
  p_period_start timestamptz DEFAULT NULL::timestamptz,
  p_period_end timestamptz DEFAULT NULL::timestamptz,
  p_auto_renew boolean DEFAULT false,
  p_billing_country text DEFAULT NULL::text,
  p_card_country text DEFAULT NULL::text,
  p_managed_payments_enabled boolean DEFAULT NULL::boolean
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
  v_provider text := coalesce(nullif(trim(p_provider), ''), 'stripe');
  v_currency text := upper(trim(coalesce(p_currency, '')));
  v_label text := coalesce(nullif(trim(p_source_label), ''), v_provider);
  v_billing_country text := nullif(upper(trim(coalesce(p_billing_country, ''))), '');
  v_card_country text := nullif(upper(trim(coalesce(p_card_country, ''))), '');
  v_mor boolean;
BEGIN
  SELECT * INTO STRICT v_pay
  FROM public.subscription_payments
  WHERE id = p_id
  FOR UPDATE;

  v_mor := coalesce(p_managed_payments_enabled, v_pay.managed_payments_enabled, false);

  IF v_pay.status = 'paid' THEN
    -- Still enrich audit country fields if webhook arrived after polling check
    IF (v_billing_country IS NOT NULL AND v_pay.billing_country IS NULL)
      OR (v_card_country IS NOT NULL AND v_pay.card_country IS NULL) THEN
      UPDATE public.subscription_payments
      SET billing_country = coalesce(billing_country, v_billing_country),
          card_country = coalesce(card_country, v_card_country),
          managed_payments_enabled = v_mor
      WHERE id = p_id
      RETURNING * INTO v_pay;

      IF v_pay.income_id IS NOT NULL THEN
        UPDATE public.platform_income_items
        SET billing_country = coalesce(billing_country, v_billing_country),
            card_country = coalesce(card_country, v_card_country),
            managed_payments_enabled = v_mor
        WHERE id = v_pay.income_id;
      END IF;
    END IF;
    RETURN to_jsonb(v_pay);
  END IF;

  IF length(v_ref) < 1
    OR v_currency IS DISTINCT FROM upper(trim(v_pay.currency))
    OR p_amount IS NULL
    OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Los datos del pago no coinciden con el cobro';
  END IF;

  IF v_provider = 'mesadepagos' THEN
    IF p_amount IS DISTINCT FROM v_pay.amount OR v_pay.qr_id IS NULL THEN
      RAISE EXCEPTION 'Los datos del pago no coinciden con el cobro';
    END IF;
  ELSIF p_amount < round(v_pay.amount * 0.99, 2) THEN
    RAISE EXCEPTION 'El monto pagado es menor al esperado';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('subscription-billing:' || v_pay.store_id::text, 0));
  PERFORM 1 FROM public.stores WHERE id = v_pay.store_id FOR UPDATE;

  IF p_external_customer_id IS NOT NULL AND length(trim(p_external_customer_id)) > 0 THEN
    INSERT INTO public.billing_customers (store_id, provider, environment, external_customer_id)
    VALUES (v_pay.store_id, v_provider, v_pay.environment, trim(p_external_customer_id))
    ON CONFLICT (store_id, provider, environment) DO UPDATE
    SET external_customer_id = excluded.external_customer_id,
        updated_at = now();
  END IF;

  IF NOT EXISTS (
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
        source_bank = v_label,
        bank_paid_at = p_paid_at,
        external_subscription_id = coalesce(nullif(trim(p_external_subscription_id), ''), external_subscription_id),
        external_customer_id = coalesce(nullif(trim(p_external_customer_id), ''), external_customer_id),
        billing_country = coalesce(v_billing_country, billing_country),
        card_country = coalesce(v_card_country, card_country),
        managed_payments_enabled = v_mor,
        last_error = 'Pago recibido: tienda o plan requiere revisión administrativa'
    WHERE id = p_id
    RETURNING * INTO v_pay;

    RETURN to_jsonb(v_pay);
  END IF;

  SELECT * INTO v_sub
  FROM public.seller_subscriptions
  WHERE store_id = v_pay.store_id
  FOR UPDATE;

  v_months := greatest(1, coalesce(v_pay.interval_months, 1));

  v_start := coalesce(
    p_period_start,
    CASE
      WHEN v_sub.status = 'active'
        AND v_sub.plan_id = v_pay.plan_id
        AND v_sub.starts_at <= now()
        AND v_sub.ends_at > now()
      THEN v_sub.ends_at
      ELSE now()
    END
  );

  v_end := coalesce(
    p_period_end,
    ((v_start AT TIME ZONE 'America/La_Paz') + make_interval(months => v_months)) AT TIME ZONE 'America/La_Paz'
  );

  IF v_sub.status = 'active' AND v_sub.ends_at IS NOT NULL AND v_sub.ends_at > v_end THEN
    v_end := ((v_sub.ends_at AT TIME ZONE 'America/La_Paz') + make_interval(months => v_months)) AT TIME ZONE 'America/La_Paz';
  END IF;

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
    notes,
    billing_provider,
    external_subscription_id,
    external_customer_id,
    auto_renew,
    cancel_at_period_end,
    billing_status,
    managed_payments_enabled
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
    v_provider || ':' || v_ref,
    'Pago verificado vía ' || v_label || ' (' || v_pay.environment || ')',
    v_provider,
    nullif(trim(coalesce(p_external_subscription_id, '')), ''),
    nullif(trim(coalesce(p_external_customer_id, '')), ''),
    coalesce(p_auto_renew, false),
    false,
    'active',
    v_mor
  )
  ON CONFLICT (store_id) DO UPDATE
  SET plan_id = excluded.plan_id,
      status = 'active',
      starts_at = CASE
        WHEN public.seller_subscriptions.status = 'active'
          AND public.seller_subscriptions.ends_at > now()
        THEN public.seller_subscriptions.starts_at
        ELSE excluded.starts_at
      END,
      ends_at = greatest(coalesce(public.seller_subscriptions.ends_at, excluded.ends_at), excluded.ends_at),
      price_snapshot = excluded.price_snapshot,
      base_price_snapshot = excluded.base_price_snapshot,
      discount_type = excluded.discount_type,
      discount_value = excluded.discount_value,
      reference = excluded.reference,
      notes = excluded.notes,
      billing_provider = excluded.billing_provider,
      external_subscription_id = coalesce(excluded.external_subscription_id, public.seller_subscriptions.external_subscription_id),
      external_customer_id = coalesce(excluded.external_customer_id, public.seller_subscriptions.external_customer_id),
      auto_renew = excluded.auto_renew,
      cancel_at_period_end = false,
      billing_status = 'active',
      managed_payments_enabled = excluded.managed_payments_enabled,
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
    created_by,
    managed_payments_enabled,
    billing_country,
    card_country
  )
  VALUES (
    'subscription',
    v_pay.plan_name,
    v_pay.store_id,
    v_sub.id,
    p_amount,
    'paid',
    v_start,
    v_end,
    now(),
    v_provider || ':' || v_ref,
    'Pago verificado vía ' || v_label || ' (' || v_pay.environment || ', ' || v_currency || CASE WHEN v_mor THEN ', MoR' ELSE '' END || '); cobro ' || v_pay.id,
    v_pay.buyer_id,
    v_mor,
    v_billing_country,
    v_card_country
  )
  RETURNING id INTO v_income;

  UPDATE public.subscription_payments
  SET status = 'paid',
      voucher_id = v_ref,
      paid_at = now(),
      source_bank = v_label,
      bank_paid_at = p_paid_at,
      external_subscription_id = coalesce(nullif(trim(p_external_subscription_id), ''), external_subscription_id),
      external_customer_id = coalesce(nullif(trim(p_external_customer_id), ''), external_customer_id),
      billing_country = coalesce(v_billing_country, billing_country),
      card_country = coalesce(v_card_country, card_country),
      managed_payments_enabled = v_mor,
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
    'subscription_' || v_provider || '_paid',
    v_sub.id,
    jsonb_build_object(
      'payment_id', p_id,
      'provider', v_provider,
      'voucher_id', v_ref,
      'amount', p_amount,
      'currency', v_currency,
      'environment', v_pay.environment,
      'interval_months', v_months,
      'managed_payments_enabled', v_mor,
      'ip_country', v_pay.ip_country,
      'billing_country', v_billing_country,
      'card_country', v_card_country,
      'period_start', v_start,
      'period_end', v_end,
      'plan_name', v_pay.plan_name
    )
  );

  RETURN to_jsonb(v_pay);
END
$function$;

REVOKE ALL ON FUNCTION public.settle_subscription_payment(uuid, text, text, numeric, text, text, text, text, text, timestamptz, timestamptz, boolean, text, text, boolean) FROM public, anon, authenticated;

-- Update record_subscription_renewal to also persist billing_country, card_country, and managed_payments_enabled
DROP FUNCTION IF EXISTS public.record_subscription_renewal(text, text, text, text, text, numeric, text, timestamptz, timestamptz, timestamptz);

CREATE OR REPLACE FUNCTION public.record_subscription_renewal(
  p_provider text,
  p_environment text,
  p_external_subscription_id text,
  p_external_customer_id text,
  p_reference text,
  p_amount numeric,
  p_currency text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_paid_at timestamptz DEFAULT now(),
  p_billing_country text DEFAULT NULL::text,
  p_card_country text DEFAULT NULL::text,
  p_managed_payments_enabled boolean DEFAULT NULL::boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_provider text := coalesce(nullif(trim(p_provider), ''), 'stripe');
  v_ref text := trim(coalesce(p_reference, ''));
  v_currency text := upper(coalesce(nullif(trim(p_currency), ''), 'USD'));
  v_billing_country text := nullif(upper(trim(coalesce(p_billing_country, ''))), '');
  v_card_country text := nullif(upper(trim(coalesce(p_card_country, ''))), '');
  v_existing public.subscription_payments;
  v_sub public.seller_subscriptions;
  v_store public.stores;
  v_plan public.subscription_plans;
  v_pay public.subscription_payments;
  v_income uuid;
  v_months integer := 1;
  v_mor boolean;
BEGIN
  IF length(v_ref) < 1 THEN
    RAISE EXCEPTION 'Referencia de renovación inválida';
  END IF;

  SELECT * INTO v_existing
  FROM public.subscription_payments
  WHERE provider = v_provider
    AND voucher_id = v_ref
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    IF (v_billing_country IS NOT NULL AND v_existing.billing_country IS NULL)
      OR (v_card_country IS NOT NULL AND v_existing.card_country IS NULL) THEN
      UPDATE public.subscription_payments
      SET billing_country = coalesce(billing_country, v_billing_country),
          card_country = coalesce(card_country, v_card_country),
          managed_payments_enabled = coalesce(p_managed_payments_enabled, managed_payments_enabled)
      WHERE id = v_existing.id
      RETURNING * INTO v_existing;

      IF v_existing.income_id IS NOT NULL THEN
        UPDATE public.platform_income_items
        SET billing_country = coalesce(billing_country, v_billing_country),
            card_country = coalesce(card_country, v_card_country),
            managed_payments_enabled = coalesce(p_managed_payments_enabled, managed_payments_enabled)
        WHERE id = v_existing.income_id;
      END IF;
    END IF;
    RETURN to_jsonb(v_existing) || jsonb_build_object('duplicate', true);
  END IF;

  SELECT * INTO v_sub
  FROM public.seller_subscriptions
  WHERE billing_provider = v_provider
    AND external_subscription_id = trim(coalesce(p_external_subscription_id, ''))
  LIMIT 1;

  IF v_sub.id IS NULL AND p_external_customer_id IS NOT NULL THEN
    SELECT s.* INTO v_sub
    FROM public.seller_subscriptions s
    JOIN public.billing_customers c ON c.store_id = s.store_id
    WHERE c.provider = v_provider
      AND c.external_customer_id = trim(p_external_customer_id)
    ORDER BY s.updated_at DESC
    LIMIT 1;
  END IF;

  IF v_sub.id IS NULL THEN
    RETURN jsonb_build_object('ignored', 'subscription_not_found');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('subscription-billing:' || v_sub.store_id::text, 0));

  SELECT * INTO v_store FROM public.stores WHERE id = v_sub.store_id;
  SELECT * INTO v_plan FROM public.subscription_plans WHERE id = v_sub.plan_id;
  v_mor := coalesce(p_managed_payments_enabled, v_sub.managed_payments_enabled, false);

  IF p_period_end IS NOT NULL AND p_period_start IS NOT NULL THEN
    IF extract(epoch FROM (p_period_end - p_period_start)) > 86400 * 300 THEN
      v_months := 12;
    END IF;
  END IF;

  UPDATE public.seller_subscriptions
  SET status = 'active',
      ends_at = greatest(ends_at, coalesce(p_period_end, ends_at + make_interval(months => v_months))),
      external_subscription_id = coalesce(nullif(trim(p_external_subscription_id), ''), external_subscription_id),
      external_customer_id = coalesce(nullif(trim(p_external_customer_id), ''), external_customer_id),
      auto_renew = true,
      cancel_at_period_end = false,
      billing_status = 'active',
      managed_payments_enabled = v_mor,
      reference = v_provider || ':' || v_ref,
      updated_at = now()
  WHERE id = v_sub.id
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
    created_by,
    managed_payments_enabled,
    billing_country,
    card_country
  )
  VALUES (
    'subscription',
    coalesce(v_plan.name, 'Véndame Pro'),
    v_sub.store_id,
    v_sub.id,
    p_amount,
    'paid',
    coalesce(p_period_start, now()),
    v_sub.ends_at,
    coalesce(p_paid_at, now()),
    v_provider || ':' || v_ref,
    'Renovación automática vía ' || v_provider || ' (' || p_environment || ', ' || v_currency || CASE WHEN v_mor THEN ', MoR' ELSE '' END || ')',
    v_store.owner_id,
    v_mor,
    v_billing_country,
    v_card_country
  )
  RETURNING id INTO v_income;

  INSERT INTO public.subscription_payments (
    store_id,
    buyer_id,
    plan_id,
    plan_name,
    amount,
    currency,
    interval_months,
    base_price,
    discount_type,
    discount_value,
    provider,
    environment,
    status,
    voucher_id,
    external_ref,
    external_subscription_id,
    external_customer_id,
    billing_country,
    card_country,
    managed_payments_enabled,
    source_bank,
    paid_at,
    subscription_id,
    income_id,
    period_start,
    period_end,
    generation_date,
    expires_at
  )
  VALUES (
    v_sub.store_id,
    v_store.owner_id,
    v_sub.plan_id,
    coalesce(v_plan.name, 'Véndame Pro'),
    p_amount,
    v_currency,
    v_months,
    p_amount,
    'none',
    0,
    v_provider,
    coalesce(nullif(trim(p_environment), ''), 'production'),
    'paid',
    v_ref,
    v_ref,
    nullif(trim(coalesce(p_external_subscription_id, '')), ''),
    nullif(trim(coalesce(p_external_customer_id, '')), ''),
    v_billing_country,
    v_card_country,
    v_mor,
    v_provider,
    coalesce(p_paid_at, now()),
    v_sub.id,
    v_income,
    coalesce(p_period_start, now()),
    v_sub.ends_at,
    (now() AT TIME ZONE 'America/La_Paz')::date,
    now()
  )
  RETURNING * INTO v_pay;

  INSERT INTO public.admin_audit_log (actor_id, action, entity_id, details)
  VALUES (
    v_store.owner_id,
    'subscription_' || v_provider || '_renewed',
    v_sub.id,
    jsonb_build_object(
      'payment_id', v_pay.id,
      'provider', v_provider,
      'voucher_id', v_ref,
      'amount', p_amount,
      'currency', v_currency,
      'managed_payments_enabled', v_mor,
      'billing_country', v_billing_country,
      'card_country', v_card_country,
      'period_end', v_sub.ends_at
    )
  );

  RETURN to_jsonb(v_pay);
END
$function$;

REVOKE ALL ON FUNCTION public.record_subscription_renewal(text, text, text, text, text, numeric, text, timestamptz, timestamptz, timestamptz, text, text, boolean) FROM public, anon, authenticated;
