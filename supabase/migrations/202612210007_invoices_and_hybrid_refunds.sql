-- Invoice/receipt links + hybrid automatic/reviewed refund system for Vendame Pro.
-- Policy:
--   - Within 7 days of purchase: refund = total - 10% fee (90%).
--   - After 7 days (within active period): refund = total - prorated days used (from day 1) - 10% fee.
--   - Automatic execution for normal accounts; frequent refunders (>=1 refund in 60d or >=2 in 180d)
--     are routed to admin review in public.subscription_refunds.
--   - Completed refund immediately cancels Pro and hides excess products beyond free_product_limit.

ALTER TABLE public.subscription_payments
  ADD COLUMN IF NOT EXISTS receipt_url text,
  ADD COLUMN IF NOT EXISTS invoice_pdf_url text,
  ADD COLUMN IF NOT EXISTS refunded_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz;

ALTER TABLE public.subscription_payments
  DROP CONSTRAINT IF EXISTS subscription_payments_status_check;

ALTER TABLE public.subscription_payments
  ADD CONSTRAINT subscription_payments_status_check
  CHECK (status = ANY (ARRAY[
    'initializing'::text,
    'pending'::text,
    'paid'::text,
    'expired'::text,
    'failed'::text,
    'review'::text,
    'refund_pending'::text,
    'refunded'::text
  ]));

-- Update status/paid_at check so refunded/refund_pending payments retain their paid fields
ALTER TABLE public.subscription_payments
  DROP CONSTRAINT IF EXISTS subscription_payments_check;

ALTER TABLE public.subscription_payments
  ADD CONSTRAINT subscription_payments_check
  CHECK (
    status NOT IN ('paid', 'refund_pending', 'refunded')
    OR (paid_at IS NOT NULL AND subscription_id IS NOT NULL AND voucher_id IS NOT NULL)
  );

CREATE TABLE IF NOT EXISTS public.subscription_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL REFERENCES public.subscription_payments(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.seller_subscriptions(id) ON DELETE SET NULL,
  provider text NOT NULL,
  environment text NOT NULL DEFAULT 'production',
  external_refund_id text,
  original_amount numeric(12,2) NOT NULL CHECK (original_amount > 0),
  fee_percent numeric(5,2) NOT NULL DEFAULT 10,
  fee_amount numeric(12,2) NOT NULL DEFAULT 0,
  usage_deduction numeric(12,2) NOT NULL DEFAULT 0,
  refund_amount numeric(12,2) NOT NULL CHECK (refund_amount > 0),
  currency text NOT NULL DEFAULT 'USD',
  days_elapsed integer NOT NULL DEFAULT 0,
  total_period_days integer NOT NULL DEFAULT 30,
  mode text NOT NULL CHECK (mode IN ('automatic', 'manual_review')),
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'completed', 'rejected', 'failed')),
  frequent_refund_flag boolean NOT NULL DEFAULT false,
  reason text NOT NULL DEFAULT '',
  admin_note text NOT NULL DEFAULT '',
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  managed_payments_enabled boolean NOT NULL DEFAULT false,
  billing_country text,
  card_country text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS subscription_refunds_store_created_idx
  ON public.subscription_refunds (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS subscription_refunds_status_created_idx
  ON public.subscription_refunds (status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS subscription_refunds_one_active_per_payment_idx
  ON public.subscription_refunds (payment_id)
  WHERE status IN ('pending_review', 'completed');

ALTER TABLE public.subscription_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_refunds FROM public, anon, authenticated;

-- Evaluate refund eligibility, exact amount, abuse check, and quota impact
CREATE OR REPLACE FUNCTION public.evaluate_subscription_refund(
  p_payment_id uuid,
  p_buyer_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_pay public.subscription_payments;
  v_store public.stores;
  v_paid_at timestamptz;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_days_elapsed integer;
  v_total_days integer;
  v_fee_amount numeric(12,2);
  v_usage_deduction numeric(12,2) := 0;
  v_refund_amount numeric(12,2);
  v_recent_60d integer := 0;
  v_recent_180d integer := 0;
  v_frequent boolean := false;
  v_free_limit integer := 6;
  v_visible_products integer := 0;
BEGIN
  SELECT * INTO v_pay
  FROM public.subscription_payments
  WHERE id = p_payment_id;

  IF v_pay.id IS NULL THEN
    RETURN jsonb_build_object('eligible', false, 'ineligible_reason', 'No se encontró el pago.');
  END IF;

  SELECT * INTO v_store
  FROM public.stores
  WHERE id = v_pay.store_id
    AND owner_id = p_buyer_id;

  IF v_store.id IS NULL THEN
    RETURN jsonb_build_object('eligible', false, 'ineligible_reason', 'No tienes permiso sobre este pago.');
  END IF;

  IF v_pay.status = 'refunded' THEN
    RETURN jsonb_build_object('eligible', false, 'ineligible_reason', 'Este pago ya fue reembolsado.');
  END IF;

  IF v_pay.status = 'refund_pending' THEN
    RETURN jsonb_build_object('eligible', false, 'ineligible_reason', 'Ya existe una solicitud de reembolso en revisión para este pago.');
  END IF;

  IF v_pay.status <> 'paid' THEN
    RETURN jsonb_build_object('eligible', false, 'ineligible_reason', 'Solo se pueden reembolsar pagos confirmados.');
  END IF;

  IF v_pay.provider = 'mesadepagos' THEN
    RETURN jsonb_build_object('eligible', false, 'ineligible_reason', 'Los pagos por QR local se reembolsan manualmente vía soporte.');
  END IF;

  v_paid_at := coalesce(v_pay.paid_at, v_pay.created_at);
  v_period_start := coalesce(v_pay.period_start, v_paid_at);
  v_period_end := coalesce(
    v_pay.period_end,
    v_period_start + make_interval(months => greatest(1, coalesce(v_pay.interval_months, 1)))
  );

  IF now() >= v_period_end THEN
    RETURN jsonb_build_object('eligible', false, 'ineligible_reason', 'El periodo cubierto por este pago ya finalizó.');
  END IF;

  v_days_elapsed := greatest(0, floor(extract(epoch FROM (now() - v_paid_at)) / 86400.0)::integer);
  v_total_days := greatest(1, round(extract(epoch FROM (v_period_end - v_period_start)) / 86400.0)::integer);

  v_fee_amount := round(v_pay.amount * 0.10, 2);

  IF v_days_elapsed <= 7 THEN
    v_usage_deduction := 0;
  ELSE
    v_usage_deduction := round(v_pay.amount * (least(v_total_days, v_days_elapsed)::numeric / v_total_days::numeric), 2);
  END IF;

  v_refund_amount := round(greatest(0, v_pay.amount - v_usage_deduction - v_fee_amount), 2);

  IF v_refund_amount < 0.50 THEN
    RETURN jsonb_build_object(
      'eligible', false,
      'ineligible_reason', 'El monto restante tras descontar los días utilizados y la comisión del 10% es demasiado bajo para reembolsar.'
    );
  END IF;

  -- Frequent refund check: >= 1 refund in last 60 days OR >= 2 refunds in last 180 days
  SELECT
    count(*) FILTER (WHERE created_at > now() - interval '60 days')::integer,
    count(*) FILTER (WHERE created_at > now() - interval '180 days')::integer
  INTO v_recent_60d, v_recent_180d
  FROM public.subscription_refunds
  WHERE (store_id = v_pay.store_id OR user_id = p_buyer_id)
    AND status IN ('completed', 'pending_review');

  v_frequent := (v_recent_60d >= 1 OR v_recent_180d >= 2);

  SELECT coalesce(
    (SELECT greatest(1, least(10000, (c.value #>> '{}')::integer))
     FROM public.commerce_settings c WHERE c.key = 'free_product_limit'),
    6
  ) INTO v_free_limit;

  SELECT count(*)::integer INTO v_visible_products
  FROM public.products
  WHERE store_id = v_pay.store_id AND is_visible = true;

  RETURN jsonb_build_object(
    'eligible', true,
    'payment_id', v_pay.id,
    'provider', v_pay.provider,
    'original_amount', v_pay.amount,
    'currency', v_pay.currency,
    'fee_percent', 10,
    'fee_amount', v_fee_amount,
    'days_elapsed', v_days_elapsed,
    'total_period_days', v_total_days,
    'usage_deduction', v_usage_deduction,
    'refund_amount', v_refund_amount,
    'requires_admin_review', v_frequent,
    'frequent_refund_reason', CASE
      WHEN v_recent_60d >= 1 THEN 'Ya registraste un reembolso en los últimos 60 días.'
      WHEN v_recent_180d >= 2 THEN 'Registraste múltiples reembolsos en los últimos 6 meses.'
      ELSE NULL
    END,
    'recent_refunds_60d', v_recent_60d,
    'recent_refunds_180d', v_recent_180d,
    'free_product_limit', v_free_limit,
    'visible_products', v_visible_products,
    'products_to_hide', greatest(0, v_visible_products - v_free_limit)
  );
END
$function$;

REVOKE ALL ON FUNCTION public.evaluate_subscription_refund(uuid, uuid) FROM public, anon, authenticated;

-- Create a pending_review refund request (when flagged for frequent refunds)
CREATE OR REPLACE FUNCTION public.create_pending_subscription_refund(
  p_payment_id uuid,
  p_buyer_id uuid,
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_eval jsonb;
  v_pay public.subscription_payments;
  v_refund public.subscription_refunds;
BEGIN
  v_eval := public.evaluate_subscription_refund(p_payment_id, p_buyer_id);
  IF NOT coalesce((v_eval->>'eligible')::boolean, false) THEN
    RAISE EXCEPTION '%', coalesce(v_eval->>'ineligible_reason', 'El pago no es elegible para reembolso.');
  END IF;

  SELECT * INTO STRICT v_pay
  FROM public.subscription_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  INSERT INTO public.subscription_refunds (
    store_id, user_id, payment_id, subscription_id,
    provider, environment, original_amount, fee_percent,
    fee_amount, usage_deduction, refund_amount, currency,
    days_elapsed, total_period_days, mode, status,
    frequent_refund_flag, reason, managed_payments_enabled,
    billing_country, card_country
  )
  VALUES (
    v_pay.store_id, p_buyer_id, v_pay.id, v_pay.subscription_id,
    v_pay.provider, v_pay.environment,
    (v_eval->>'original_amount')::numeric,
    10,
    (v_eval->>'fee_amount')::numeric,
    (v_eval->>'usage_deduction')::numeric,
    (v_eval->>'refund_amount')::numeric,
    v_pay.currency,
    (v_eval->>'days_elapsed')::integer,
    (v_eval->>'total_period_days')::integer,
    'manual_review',
    'pending_review',
    true,
    left(trim(coalesce(p_reason, '')), 1000),
    v_pay.managed_payments_enabled,
    v_pay.billing_country,
    v_pay.card_country
  )
  RETURNING * INTO v_refund;

  UPDATE public.subscription_payments
  SET status = 'refund_pending',
      last_error = 'Reembolso pendiente de revisión administrativa (reembolsos frecuentes)'
  WHERE id = v_pay.id;

  INSERT INTO public.admin_audit_log (actor_id, action, entity_id, details)
  VALUES (
    p_buyer_id,
    'subscription_refund_pending_review',
    v_refund.id,
    jsonb_build_object(
      'payment_id', v_pay.id,
      'refund_amount', v_refund.refund_amount,
      'currency', v_refund.currency,
      'frequent_refund_reason', v_eval->>'frequent_refund_reason',
      'reason', v_refund.reason
    )
  );

  RETURN to_jsonb(v_refund);
END
$function$;

REVOKE ALL ON FUNCTION public.create_pending_subscription_refund(uuid, uuid, text) FROM public, anon, authenticated;

-- Complete a refund (automatic or admin-approved), revoke Pro immediately, and hide excess products
CREATE OR REPLACE FUNCTION public.complete_subscription_refund(
  p_payment_id uuid,
  p_buyer_id uuid,
  p_external_refund_id text,
  p_refund_amount numeric,
  p_fee_amount numeric,
  p_usage_deduction numeric,
  p_days_elapsed integer,
  p_total_period_days integer,
  p_mode text DEFAULT 'automatic',
  p_reason text DEFAULT '',
  p_refund_id uuid DEFAULT NULL,
  p_admin_id uuid DEFAULT NULL,
  p_admin_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_pay public.subscription_payments;
  v_refund public.subscription_refunds;
  v_hidden integer := 0;
BEGIN
  SELECT * INTO STRICT v_pay
  FROM public.subscription_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  PERFORM pg_advisory_xact_lock(hashtextextended('subscription-billing:' || v_pay.store_id::text, 0));

  IF p_refund_id IS NOT NULL THEN
    UPDATE public.subscription_refunds
    SET status = 'completed',
        external_refund_id = p_external_refund_id,
        refund_amount = p_refund_amount,
        reviewed_by = coalesce(p_admin_id, reviewed_by),
        admin_note = coalesce(nullif(trim(p_admin_note), ''), admin_note),
        processed_at = now()
    WHERE id = p_refund_id
    RETURNING * INTO v_refund;
  ELSE
    INSERT INTO public.subscription_refunds (
      store_id, user_id, payment_id, subscription_id,
      provider, environment, external_refund_id,
      original_amount, fee_percent, fee_amount, usage_deduction,
      refund_amount, currency, days_elapsed, total_period_days,
      mode, status, frequent_refund_flag, reason, admin_note,
      reviewed_by, managed_payments_enabled, billing_country,
      card_country, processed_at
    )
    VALUES (
      v_pay.store_id, p_buyer_id, v_pay.id, v_pay.subscription_id,
      v_pay.provider, v_pay.environment, p_external_refund_id,
      v_pay.amount, 10, p_fee_amount, p_usage_deduction,
      p_refund_amount, v_pay.currency, p_days_elapsed, p_total_period_days,
      CASE WHEN p_mode = 'manual_review' THEN 'manual_review' ELSE 'automatic' END,
      'completed',
      p_mode = 'manual_review',
      left(trim(coalesce(p_reason, '')), 1000),
      left(trim(coalesce(p_admin_note, '')), 1000),
      p_admin_id,
      v_pay.managed_payments_enabled,
      v_pay.billing_country,
      v_pay.card_country,
      now()
    )
    RETURNING * INTO v_refund;
  END IF;

  UPDATE public.subscription_payments
  SET status = 'refunded',
      refunded_amount = p_refund_amount,
      refunded_at = now(),
      last_error = NULL
  WHERE id = v_pay.id;

  -- Immediately revoke Pro (no 10-day grace period on refunded subscriptions)
  UPDATE public.seller_subscriptions
  SET status = 'cancelled',
      ends_at = least(ends_at, now()),
      auto_renew = false,
      cancel_at_period_end = false,
      billing_status = 'refunded',
      notes = 'Suscripción cancelada por reembolso (' || coalesce(p_external_refund_id, v_refund.id::text) || ')',
      updated_at = now()
  WHERE store_id = v_pay.store_id;

  -- Immediately enforce free product quota (keep latest N products visible, hide older ones)
  v_hidden := public.enforce_expired_pro_product_limits(v_pay.store_id);

  INSERT INTO public.admin_audit_log (actor_id, action, entity_id, details)
  VALUES (
    coalesce(p_admin_id, p_buyer_id),
    'subscription_refund_completed',
    v_refund.id,
    jsonb_build_object(
      'payment_id', v_pay.id,
      'store_id', v_pay.store_id,
      'provider', v_pay.provider,
      'external_refund_id', p_external_refund_id,
      'original_amount', v_pay.amount,
      'refund_amount', p_refund_amount,
      'fee_amount', p_fee_amount,
      'usage_deduction', p_usage_deduction,
      'currency', v_pay.currency,
      'mode', v_refund.mode,
      'products_hidden', v_hidden,
      'managed_payments_enabled', v_pay.managed_payments_enabled
    )
  );

  RETURN to_jsonb(v_refund) || jsonb_build_object('products_hidden', v_hidden);
END
$function$;

REVOKE ALL ON FUNCTION public.complete_subscription_refund(uuid, uuid, text, numeric, numeric, numeric, integer, integer, text, text, uuid, uuid, text) FROM public, anon, authenticated;

-- Admin directory for viewing all automatic and pending_review refunds
CREATE OR REPLACE FUNCTION public.admin_subscription_refunds(
  p_status text DEFAULT '',
  p_page integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_rows jsonb;
  v_total bigint;
BEGIN
  PERFORM public.admin_require();
  IF p_status IS NULL OR p_status NOT IN ('', 'pending_review', 'completed', 'rejected', 'failed') OR p_page IS NULL OR p_page < 0 THEN
    RAISE EXCEPTION 'Filtro inválido';
  END IF;

  SELECT count(*) INTO v_total
  FROM public.subscription_refunds
  WHERE p_status = '' OR status = p_status;

  SELECT coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      rf.*,
      u.email,
      st.name AS store_name,
      sp.voucher_id,
      sp.receipt_url,
      sp.invoice_pdf_url
    FROM public.subscription_refunds rf
    JOIN auth.users u ON u.id = rf.user_id
    LEFT JOIN public.stores st ON st.id = rf.store_id
    LEFT JOIN public.subscription_payments sp ON sp.id = rf.payment_id
    WHERE p_status = '' OR rf.status = p_status
    ORDER BY rf.created_at DESC, rf.id
    LIMIT 25 OFFSET p_page * 25
  ) r;

  RETURN jsonb_build_object('rows', v_rows, 'total', v_total);
END
$function$;

GRANT EXECUTE ON FUNCTION public.admin_subscription_refunds(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reject_subscription_refund(
  p_refund_id uuid,
  p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_refund public.subscription_refunds;
BEGIN
  PERFORM public.admin_require();

  UPDATE public.subscription_refunds
  SET status = 'rejected',
      admin_note = left(trim(coalesce(p_note, '')), 1000),
      reviewed_by = auth.uid(),
      processed_at = now()
  WHERE id = p_refund_id
    AND status = 'pending_review'
  RETURNING * INTO v_refund;

  IF v_refund.id IS NULL THEN
    RAISE EXCEPTION 'No se encontró la solicitud pendiente.';
  END IF;

  UPDATE public.subscription_payments
  SET status = 'paid',
      last_error = NULL
  WHERE id = v_refund.payment_id
    AND status = 'refund_pending';

  INSERT INTO public.admin_audit_log (actor_id, action, entity_id, details)
  VALUES (
    auth.uid(),
    'subscription_refund_rejected',
    v_refund.id,
    jsonb_build_object('payment_id', v_refund.payment_id, 'admin_note', v_refund.admin_note)
  );

  RETURN to_jsonb(v_refund);
END
$function$;

GRANT EXECUTE ON FUNCTION public.admin_reject_subscription_refund(uuid, text) TO authenticated;

-- Enrich get_my_subscription_overview with receipt/PDF links, refund fields, and refund eligibility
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
        'receipt_url', sp.receipt_url,
        'invoice_pdf_url', sp.invoice_pdf_url,
        'refunded_amount', sp.refunded_amount,
        'refunded_at', sp.refunded_at,
        'managed_payments_enabled', coalesce(sp.managed_payments_enabled, false),
        'can_refund', (
          sp.status = 'paid'
          AND coalesce(sp.provider, 'stripe') <> 'mesadepagos'
          AND (sp.period_end IS NULL OR sp.period_end > now())
        ),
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
      AND status IN ('paid', 'review', 'refund_pending', 'refunded')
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

-- Update settle_subscription_payment to persist receipt_url and invoice_pdf_url
DROP FUNCTION IF EXISTS public.settle_subscription_payment(uuid, text, text, numeric, text, text, text, text, text, timestamptz, timestamptz, boolean, text, text, boolean);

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
  p_managed_payments_enabled boolean DEFAULT NULL::boolean,
  p_receipt_url text DEFAULT NULL::text,
  p_invoice_pdf_url text DEFAULT NULL::text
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
  v_receipt_url text := nullif(trim(coalesce(p_receipt_url, '')), '');
  v_invoice_pdf_url text := nullif(trim(coalesce(p_invoice_pdf_url, '')), '');
  v_mor boolean;
BEGIN
  SELECT * INTO STRICT v_pay
  FROM public.subscription_payments
  WHERE id = p_id
  FOR UPDATE;

  v_mor := coalesce(p_managed_payments_enabled, v_pay.managed_payments_enabled, false);

  IF v_pay.status = 'paid' THEN
    IF (v_billing_country IS NOT NULL AND v_pay.billing_country IS NULL)
      OR (v_card_country IS NOT NULL AND v_pay.card_country IS NULL)
      OR (v_receipt_url IS NOT NULL AND v_pay.receipt_url IS NULL)
      OR (v_invoice_pdf_url IS NOT NULL AND v_pay.invoice_pdf_url IS NULL) THEN
      UPDATE public.subscription_payments
      SET billing_country = coalesce(billing_country, v_billing_country),
          card_country = coalesce(card_country, v_card_country),
          receipt_url = coalesce(receipt_url, v_receipt_url),
          invoice_pdf_url = coalesce(invoice_pdf_url, v_invoice_pdf_url),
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
        receipt_url = coalesce(v_receipt_url, receipt_url),
        invoice_pdf_url = coalesce(v_invoice_pdf_url, invoice_pdf_url),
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
      receipt_url = coalesce(v_receipt_url, receipt_url),
      invoice_pdf_url = coalesce(v_invoice_pdf_url, invoice_pdf_url),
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
      'receipt_url', v_receipt_url,
      'invoice_pdf_url', v_invoice_pdf_url,
      'period_start', v_start,
      'period_end', v_end,
      'plan_name', v_pay.plan_name
    )
  );

  RETURN to_jsonb(v_pay);
END
$function$;

REVOKE ALL ON FUNCTION public.settle_subscription_payment(uuid, text, text, numeric, text, text, text, text, text, timestamptz, timestamptz, boolean, text, text, boolean, text, text) FROM public, anon, authenticated;

-- Update record_subscription_renewal to persist receipt_url and invoice_pdf_url
DROP FUNCTION IF EXISTS public.record_subscription_renewal(text, text, text, text, text, numeric, text, timestamptz, timestamptz, timestamptz, text, text, boolean);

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
  p_managed_payments_enabled boolean DEFAULT NULL::boolean,
  p_receipt_url text DEFAULT NULL::text,
  p_invoice_pdf_url text DEFAULT NULL::text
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
  v_receipt_url text := nullif(trim(coalesce(p_receipt_url, '')), '');
  v_invoice_pdf_url text := nullif(trim(coalesce(p_invoice_pdf_url, '')), '');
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
      OR (v_card_country IS NOT NULL AND v_existing.card_country IS NULL)
      OR (v_receipt_url IS NOT NULL AND v_existing.receipt_url IS NULL)
      OR (v_invoice_pdf_url IS NOT NULL AND v_existing.invoice_pdf_url IS NULL) THEN
      UPDATE public.subscription_payments
      SET billing_country = coalesce(billing_country, v_billing_country),
          card_country = coalesce(card_country, v_card_country),
          receipt_url = coalesce(receipt_url, v_receipt_url),
          invoice_pdf_url = coalesce(invoice_pdf_url, v_invoice_pdf_url),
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
    receipt_url,
    invoice_pdf_url,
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
    v_receipt_url,
    v_invoice_pdf_url,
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
      'receipt_url', v_receipt_url,
      'invoice_pdf_url', v_invoice_pdf_url,
      'period_end', v_sub.ends_at
    )
  );

  RETURN to_jsonb(v_pay);
END
$function$;

REVOKE ALL ON FUNCTION public.record_subscription_renewal(text, text, text, text, text, numeric, text, timestamptz, timestamptz, timestamptz, text, text, boolean, text, text) FROM public, anon, authenticated;
