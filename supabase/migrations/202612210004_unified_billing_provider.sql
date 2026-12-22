-- Provider-agnostic billing layer for unified Vendame Pro subscriptions
-- (Stripe by default, easily swappable via adapter + BILLING_PROVIDER config)
-- and unrestricted country support for alternative payment sales requests.

BEGIN;

-- 1. Neutral billing columns on subscription_payments
ALTER TABLE public.subscription_payments
  ADD COLUMN IF NOT EXISTS external_ref text,
  ADD COLUMN IF NOT EXISTS checkout_url text,
  ADD COLUMN IF NOT EXISTS external_subscription_id text,
  ADD COLUMN IF NOT EXISTS external_customer_id text,
  ADD COLUMN IF NOT EXISTS managed_payments_enabled boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS subscription_payments_provider_ext_ref_idx
  ON public.subscription_payments (provider, external_ref)
  WHERE external_ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS subscription_payments_provider_voucher_idx
  ON public.subscription_payments (provider, voucher_id)
  WHERE voucher_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS subscription_payments_ext_sub_idx
  ON public.subscription_payments (external_subscription_id)
  WHERE external_subscription_id IS NOT NULL;

-- 2. Neutral recurring billing columns on seller_subscriptions
ALTER TABLE public.seller_subscriptions
  ADD COLUMN IF NOT EXISTS billing_provider text,
  ADD COLUMN IF NOT EXISTS external_subscription_id text,
  ADD COLUMN IF NOT EXISTS external_customer_id text,
  ADD COLUMN IF NOT EXISTS auto_renew boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS billing_status text;

CREATE INDEX IF NOT EXISTS seller_subscriptions_provider_ext_sub_idx
  ON public.seller_subscriptions (billing_provider, external_subscription_id)
  WHERE external_subscription_id IS NOT NULL;

-- 3. Provider product/price catalog mapping (avoids hardcoding external price IDs)
CREATE TABLE IF NOT EXISTS public.billing_provider_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  environment text NOT NULL CHECK (environment IN ('test', 'production')),
  plan_id uuid NOT NULL REFERENCES public.subscription_plans(id) ON DELETE CASCADE,
  interval_months integer NOT NULL CHECK (interval_months IN (1, 12)),
  currency text NOT NULL DEFAULT 'USD',
  external_product_id text,
  external_price_id text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, environment, plan_id, interval_months, currency)
);

CREATE INDEX IF NOT EXISTS billing_provider_products_plan_idx
  ON public.billing_provider_products (plan_id);

ALTER TABLE public.billing_provider_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_provider_products FROM public, anon, authenticated;

-- Seed Stripe sandbox prices for active Vendame Pro plan (no-op if plan not present yet)
INSERT INTO public.billing_provider_products (
  provider, environment, plan_id, interval_months, currency, external_product_id, external_price_id
)
SELECT
  'stripe', 'test', p.id, v.interval_months, 'USD', 'prod_Vq6xSmGqASd4Px', v.external_price_id
FROM public.subscription_plans p
CROSS JOIN (
  VALUES
    (1, 'price_1UoQjq3I9aVLC5KvWGmdDvuc'),
    (12, 'price_1UpCyC3I9aVLC5Kv9woDEMLa')
) AS v(interval_months, external_price_id)
WHERE p.active = true
  AND p.interval_months = 1
  AND lower(trim(p.name)) IN ('pro', 'vendame pro', 'véndame pro')
ON CONFLICT (provider, environment, plan_id, interval_months, currency) DO NOTHING;

-- 4. External customer mapping per store & provider
CREATE TABLE IF NOT EXISTS public.billing_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  provider text NOT NULL,
  environment text NOT NULL CHECK (environment IN ('test', 'production')),
  external_customer_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, provider, environment),
  UNIQUE (provider, environment, external_customer_id)
);

ALTER TABLE public.billing_customers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_customers FROM public, anon, authenticated;

-- 5. Webhook idempotency & audit log
CREATE TABLE IF NOT EXISTS public.billing_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  environment text NOT NULL DEFAULT 'production',
  external_ref text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  error_message text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, event_id)
);

CREATE INDEX IF NOT EXISTS billing_webhook_events_status_idx
  ON public.billing_webhook_events (provider, status, received_at DESC);

ALTER TABLE public.billing_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_webhook_events FROM public, anon, authenticated;

-- 6. Unified begin_subscription_payment supporting USD & BOB across any provider
DROP FUNCTION IF EXISTS public.begin_subscription_payment(uuid, text, uuid, text, integer);

CREATE OR REPLACE FUNCTION public.begin_subscription_payment(
  p_plan_id uuid,
  p_environment text,
  p_buyer_id uuid,
  p_provider text DEFAULT 'stripe',
  p_interval_months integer DEFAULT 1,
  p_currency text DEFAULT 'USD'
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
  v_provider text := coalesce(nullif(trim(p_provider), ''), 'stripe');
  v_currency text := upper(coalesce(nullif(trim(p_currency), ''), 'USD'));
  v_months integer := CASE WHEN p_interval_months = 12 THEN 12 ELSE 1 END;
  v_unit_price numeric;
  v_unit_base numeric;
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

  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'El plan no está disponible';
  END IF;

  IF v_currency = 'USD' THEN
    v_unit_price := v_plan.international_price;
    v_unit_base := coalesce(v_plan.international_base_price, v_plan.international_price);
  ELSE
    v_unit_price := v_plan.price;
    v_unit_base := coalesce(v_plan.base_price, v_plan.price);
  END IF;

  IF v_unit_price IS NULL OR v_unit_price <= 0 THEN
    RAISE EXCEPTION 'El precio del plan no está disponible en %', v_currency;
  END IF;

  IF v_months = 12 THEN
    IF NOT coalesce(v_plan.annual_enabled, false) THEN
      RAISE EXCEPTION 'El plan anual no está disponible';
    END IF;
    v_amount := round(v_unit_price * 11, 2);
    v_base := round(coalesce(v_unit_base, v_unit_price) * 11, 2);
  ELSE
    v_amount := round(v_unit_price, 2);
    v_base := round(coalesce(v_unit_base, v_unit_price), 2);
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('subscription-billing:' || v_store.id::text, 0));

  SELECT * INTO v_pay
  FROM public.subscription_payments
  WHERE store_id = v_store.id
    AND status IN ('initializing', 'pending')
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_pay.id IS NOT NULL THEN
    -- Reuse open checkout only if exact match and still valid; for redirect checkouts,
    -- reuse only when checkout_url is present and not expired.
    IF v_pay.plan_id = v_plan.id
      AND v_pay.interval_months = v_months
      AND v_pay.amount = v_amount
      AND upper(coalesce(v_pay.currency, 'BOB')) = v_currency
      AND v_pay.provider = v_provider
      AND v_pay.environment = p_environment
      AND v_pay.expires_at > now()
      AND (v_pay.checkout_url IS NOT NULL OR v_pay.qr_image IS NOT NULL) THEN
      RETURN to_jsonb(v_pay) || jsonb_build_object('created', false);
    END IF;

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
    currency,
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
    v_currency,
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

REVOKE ALL ON FUNCTION public.begin_subscription_payment(uuid, text, uuid, text, integer, text) FROM public, anon, authenticated;

-- 7. Provider-agnostic settlement RPC (initial checkout payment)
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
  p_auto_renew boolean DEFAULT false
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
BEGIN
  SELECT * INTO STRICT v_pay
  FROM public.subscription_payments
  WHERE id = p_id
  FOR UPDATE;

  IF v_pay.status = 'paid' THEN
    RETURN to_jsonb(v_pay);
  END IF;

  IF length(v_ref) < 1
    OR v_currency IS DISTINCT FROM upper(trim(v_pay.currency))
    OR p_amount IS NULL
    OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Los datos del pago no coinciden con el cobro';
  END IF;

  -- For QR providers require exact match; for card/MoR providers allow tax-inclusive totals (>= base amount)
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

  -- Never shorten an already-active paid window when renewing early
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
    billing_status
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
    'active'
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
    p_amount,
    'paid',
    v_start,
    v_end,
    now(),
    v_provider || ':' || v_ref,
    'Pago verificado vía ' || v_label || ' (' || v_pay.environment || ', ' || v_currency || '); cobro ' || v_pay.id,
    v_pay.buyer_id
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
      'period_start', v_start,
      'period_end', v_end,
      'plan_name', v_pay.plan_name
    )
  );

  RETURN to_jsonb(v_pay);
END
$function$;

REVOKE ALL ON FUNCTION public.settle_subscription_payment(uuid, text, text, numeric, text, text, text, text, text, timestamptz, timestamptz, boolean) FROM public, anon, authenticated;

-- Keep legacy Mesa de Pagos wrapper pointing to the neutral settlement function
CREATE OR REPLACE FUNCTION public.settle_mesadepagos_subscription(
  p_id uuid,
  p_reference text,
  p_amount numeric,
  p_currency text,
  p_source_bank text DEFAULT NULL::text,
  p_paid_at text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT public.settle_subscription_payment(
    p_id => p_id,
    p_provider => 'mesadepagos',
    p_reference => p_reference,
    p_amount => p_amount,
    p_currency => p_currency,
    p_source_label => coalesce(p_source_bank, 'Mesa de Pagos QR'),
    p_paid_at => p_paid_at
  );
$$;

REVOKE ALL ON FUNCTION public.settle_mesadepagos_subscription(uuid, text, numeric, text, text, text) FROM public, anon, authenticated;

-- 8. Record recurring renewal payments from provider webhooks (idempotent by provider + voucher_id)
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
  p_paid_at timestamptz DEFAULT now()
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
  v_existing public.subscription_payments;
  v_sub public.seller_subscriptions;
  v_store public.stores;
  v_plan public.subscription_plans;
  v_pay public.subscription_payments;
  v_income uuid;
  v_months integer := 1;
BEGIN
  IF length(v_ref) < 1 THEN
    RAISE EXCEPTION 'Referencia de renovación inválida';
  END IF;

  -- Idempotency: if this invoice/transaction was already settled, return it
  SELECT * INTO v_existing
  FROM public.subscription_payments
  WHERE provider = v_provider
    AND voucher_id = v_ref
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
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
    created_by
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
    'Renovación automática vía ' || v_provider || ' (' || p_environment || ', ' || v_currency || ')',
    v_store.owner_id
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
      'period_end', v_sub.ends_at
    )
  );

  RETURN to_jsonb(v_pay);
END
$function$;

REVOKE ALL ON FUNCTION public.record_subscription_renewal(text, text, text, text, text, numeric, text, timestamptz, timestamptz, timestamptz) FROM public, anon, authenticated;

-- 9. Sync non-payment subscription lifecycle states (cancel_at_period_end, past_due, canceled)
CREATE OR REPLACE FUNCTION public.sync_provider_subscription_state(
  p_provider text,
  p_external_subscription_id text,
  p_billing_status text,
  p_cancel_at_period_end boolean DEFAULT false,
  p_period_end timestamptz DEFAULT NULL::timestamptz,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_sub public.seller_subscriptions;
  v_status text := lower(trim(coalesce(p_billing_status, 'active')));
BEGIN
  SELECT * INTO v_sub
  FROM public.seller_subscriptions
  WHERE billing_provider = trim(p_provider)
    AND external_subscription_id = trim(p_external_subscription_id)
  FOR UPDATE;

  IF v_sub.id IS NULL THEN
    RETURN jsonb_build_object('ignored', 'subscription_not_found');
  END IF;

  UPDATE public.seller_subscriptions
  SET billing_status = v_status,
      cancel_at_period_end = coalesce(p_cancel_at_period_end, false) OR v_status IN ('canceled', 'expired'),
      auto_renew = (v_status = 'active' AND NOT coalesce(p_cancel_at_period_end, false)),
      ends_at = CASE
        WHEN p_period_end IS NOT NULL AND p_period_end > ends_at THEN p_period_end
        ELSE ends_at
      END,
      notes = coalesce(nullif(trim(p_note), ''), notes),
      updated_at = now()
  WHERE id = v_sub.id
  RETURNING * INTO v_sub;

  RETURN to_jsonb(v_sub);
END
$function$;

REVOKE ALL ON FUNCTION public.sync_provider_subscription_state(text, text, text, boolean, timestamptz, text) FROM public, anon, authenticated;

-- 10. Record refunds & disputes for admin review without silently breaking history
CREATE OR REPLACE FUNCTION public.record_provider_billing_alert(
  p_provider text,
  p_reference text,
  p_event_type text,
  p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_pay public.subscription_payments;
  v_note text;
BEGIN
  v_note := CASE p_event_type
    WHEN 'refund' THEN 'Reembolso registrado en ' || p_provider || ' (requiere revisión administrativa)'
    WHEN 'dispute' THEN 'Disputa abierta en ' || p_provider || ' (requiere revisión administrativa)'
    ELSE 'Alerta de facturación (' || p_event_type || ') en ' || p_provider
  END;

  SELECT * INTO v_pay
  FROM public.subscription_payments
  WHERE provider = trim(p_provider)
    AND (voucher_id = trim(p_reference) OR external_ref = trim(p_reference))
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_pay.id IS NOT NULL THEN
    UPDATE public.subscription_payments
    SET last_error = v_note
    WHERE id = v_pay.id;
  END IF;

  INSERT INTO public.admin_audit_log (actor_id, action, entity_id, details)
  VALUES (
    v_pay.buyer_id,
    'billing_' || trim(p_provider) || '_' || trim(p_event_type),
    coalesce(v_pay.subscription_id, v_pay.id),
    coalesce(p_details, '{}'::jsonb) || jsonb_build_object(
      'provider', p_provider,
      'reference', p_reference,
      'payment_id', v_pay.id
    )
  );

  RETURN jsonb_build_object('logged', true, 'payment_id', v_pay.id);
END
$function$;

REVOKE ALL ON FUNCTION public.record_provider_billing_alert(text, text, text, jsonb) FROM public, anon, authenticated;

-- 11. Enrich get_my_subscription_overview with neutral recurring/portal metadata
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
  v_has_portal boolean := false;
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
    s.billing_provider,
    s.external_customer_id,
    s.auto_renew,
    s.cancel_at_period_end,
    s.billing_status,
    p.name AS plan_name,
    coalesce(p.international_price, p.price) AS plan_price,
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
    v_has_portal := v_sub.external_customer_id IS NOT NULL
      AND v_sub.billing_provider IS NOT NULL
      AND v_sub.billing_provider <> 'mesadepagos';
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
        'currency', coalesce(sp.currency, 'USD'),
        'interval_months', coalesce(sp.interval_months, 1),
        'status', sp.status,
        'provider', coalesce(sp.provider, 'stripe'),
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
    'billing_provider', v_sub.billing_provider,
    'auto_renew', coalesce(v_sub.auto_renew, false),
    'cancel_at_period_end', coalesce(v_sub.cancel_at_period_end, false),
    'billing_status', v_sub.billing_status,
    'can_manage_portal', v_has_portal,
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

-- 12. Allow alternative payment sales requests from ANY country (including Bolivia)
CREATE OR REPLACE FUNCTION public.request_pro_sales_contact(
  p_plan_id uuid,
  p_request_key uuid,
  p_country text,
  p_message text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_plan public.subscription_plans;
  v_id uuid;
  v_store uuid;
BEGIN
  IF v_user IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = v_user
        AND email_confirmed_at IS NOT NULL
        AND deleted_at IS NULL
        AND (banned_until IS NULL OR banned_until < now())
    )
    OR EXISTS (SELECT 1 FROM public.account_deletion_requests WHERE user_id = v_user) THEN
    RAISE EXCEPTION 'Inicia sesión con tu correo verificado.' USING errcode = '42501';
  END IF;

  IF p_request_key IS NULL
    OR char_length(trim(coalesce(p_country, ''))) NOT BETWEEN 2 AND 80
    OR char_length(trim(coalesce(p_message, ''))) NOT BETWEEN 10 AND 2000 THEN
    RAISE EXCEPTION 'Revisa el país y tu mensaje (10–2000 caracteres).';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('pro-sales:' || v_user::text, 0));

  SELECT id INTO v_id
  FROM public.pro_sales_requests
  WHERE user_id = v_user AND request_key = p_request_key;
  IF FOUND THEN RETURN v_id; END IF;

  SELECT * INTO v_plan
  FROM public.subscription_plans
  WHERE id = p_plan_id AND active AND international_price > 0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El plan no está disponible.';
  END IF;

  SELECT id INTO v_id
  FROM public.pro_sales_requests
  WHERE user_id = v_user
    AND plan_id = p_plan_id
    AND status IN ('new', 'contacted')
  ORDER BY created_at DESC
  LIMIT 1;
  IF FOUND THEN RETURN v_id; END IF;

  IF (
    SELECT count(*)
    FROM public.pro_sales_requests
    WHERE user_id = v_user AND created_at > now() - interval '1 day'
  ) >= 3 THEN
    RAISE EXCEPTION 'Ya enviaste tres solicitudes hoy. Espera la respuesta de ventas.';
  END IF;

  SELECT id INTO v_store FROM public.stores WHERE owner_id = v_user LIMIT 1;

  INSERT INTO public.pro_sales_requests (
    user_id, store_id, plan_id, request_key, plan_name, amount, country, message
  )
  VALUES (
    v_user, v_store, p_plan_id, p_request_key, v_plan.name, v_plan.international_price, trim(p_country), trim(p_message)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_pro_sales_contact(uuid, uuid, text, text) TO authenticated;

COMMIT;
