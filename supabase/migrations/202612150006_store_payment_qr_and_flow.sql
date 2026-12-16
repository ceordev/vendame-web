-- Store reusable QR + bank account payment settings and 4-step direct purchase
-- confirmation & payment flow (backward-compatible with existing mobile status checks).

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS payment_qr_url text,
  ADD COLUMN IF NOT EXISTS payment_qr_bank_name text,
  ADD COLUMN IF NOT EXISTS payment_qr_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS payment_bank_accounts jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.direct_purchase_requests
  ADD COLUMN IF NOT EXISTS seller_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS buyer_marked_paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS buyer_payment_method text,
  ADD COLUMN IF NOT EXISTS buyer_payment_reference text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'direct_purchase_requests_buyer_payment_method_check'
      AND conrelid = 'public.direct_purchase_requests'::regclass
  ) THEN
    ALTER TABLE public.direct_purchase_requests
      ADD CONSTRAINT direct_purchase_requests_buyer_payment_method_check
      CHECK (
        buyer_payment_method IS NULL
        OR buyer_payment_method IN ('qr', 'bank_transfer', 'cash', 'other')
      );
  END IF;
END $$;

-- Reset seller confirmation and buyer payment mark if terms_version changes
CREATE OR REPLACE FUNCTION public.reset_purchase_request_payment_on_terms_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.terms_version IS DISTINCT FROM OLD.terms_version THEN
    NEW.seller_confirmed_at := NULL;
    NEW.buyer_marked_paid_at := NULL;
    NEW.buyer_payment_method := NULL;
    NEW.buyer_payment_reference := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reset_purchase_request_payment_on_terms_change
  ON public.direct_purchase_requests;

CREATE TRIGGER trg_reset_purchase_request_payment_on_terms_change
  BEFORE UPDATE ON public.direct_purchase_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.reset_purchase_request_payment_on_terms_change();

-- 1. Seller updates reusable QR & bank accounts from /mi-tienda/presentacion
CREATE OR REPLACE FUNCTION public.update_my_store_payment_settings(
  p_qr_url text DEFAULT NULL,
  p_qr_bank_name text DEFAULT NULL,
  p_qr_expires_at timestamptz DEFAULT NULL,
  p_bank_accounts jsonb DEFAULT '[]'::jsonb,
  p_accepted_methods text[] DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_store_id uuid;
  v_qr_url text := nullif(btrim(coalesce(p_qr_url, '')), '');
  v_qr_bank text := nullif(left(btrim(coalesce(p_qr_bank_name, '')), 80), '');
  v_accounts jsonb := coalesce(p_bank_accounts, '[]'::jsonb);
  v_clean_accounts jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_bank text;
  v_type text;
  v_number text;
  v_curr text;
  v_note text;
  v_methods text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id INTO v_store_id
  FROM public.stores
  WHERE owner_id = v_uid
  LIMIT 1;

  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  IF jsonb_typeof(v_accounts) <> 'array' THEN
    RAISE EXCEPTION 'Invalid bank accounts payload';
  END IF;

  IF jsonb_array_length(v_accounts) > 3 THEN
    RAISE EXCEPTION 'Puedes registrar hasta 3 cuentas bancarias';
  END IF;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(v_accounts)
  LOOP
    v_bank := nullif(left(btrim(coalesce(v_elem->>'bank_name', '')), 80), '');
    v_type := nullif(left(btrim(coalesce(v_elem->>'account_type', '')), 40), '');
    v_number := nullif(left(btrim(coalesce(v_elem->>'account_number', '')), 60), '');
    v_curr := upper(coalesce(nullif(btrim(coalesce(v_elem->>'currency_code', '')), ''), 'BOB'));
    v_note := nullif(left(btrim(coalesce(v_elem->>'note', '')), 140), '');

    IF v_bank IS NULL OR v_number IS NULL THEN
      RAISE EXCEPTION 'Cada cuenta bancaria requiere banco y número de cuenta';
    END IF;

    v_clean_accounts := v_clean_accounts || jsonb_build_array(
      jsonb_build_object(
        'id', coalesce(nullif(btrim(coalesce(v_elem->>'id', '')), ''), gen_random_uuid()::text),
        'bank_name', v_bank,
        'account_type', coalesce(v_type, 'Caja de ahorro'),
        'account_number', v_number,
        'currency_code', v_curr,
        'note', v_note
      )
    );
  END LOOP;

  IF p_accepted_methods IS NOT NULL THEN
    SELECT array_agg(DISTINCT m)
    INTO v_methods
    FROM unnest(p_accepted_methods) AS m
    WHERE m IN ('qr', 'bank_transfer', 'cash');
  END IF;

  UPDATE public.stores
  SET payment_qr_url = v_qr_url,
      payment_qr_bank_name = CASE WHEN v_qr_url IS NULL THEN NULL ELSE v_qr_bank END,
      payment_qr_expires_at = CASE
        WHEN v_qr_url IS NULL THEN NULL
        ELSE coalesce(p_qr_expires_at, now() + interval '1 year')
      END,
      payment_bank_accounts = v_clean_accounts,
      accepted_payment_methods = coalesce(v_methods, accepted_payment_methods),
      updated_at = now()
  WHERE id = v_store_id;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_my_store_payment_settings(text, text, timestamptz, jsonb, text[]) TO authenticated;

-- 2. Seller confirms availability of the purchase request, unlocking buyer payment modal
CREATE OR REPLACE FUNCTION public.confirm_direct_purchase_request_availability(
  p_request_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_request public.direct_purchase_requests%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT *
  INTO v_request
  FROM public.direct_purchase_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_request.seller_id <> v_uid THEN
    RAISE EXCEPTION 'Purchase request access denied';
  END IF;

  IF v_request.status NOT IN ('pending_seller', 'buyer_accepted') THEN
    RAISE EXCEPTION 'La orden no está lista para confirmarse';
  END IF;

  IF v_request.buyer_accepted_version IS DISTINCT FROM v_request.terms_version THEN
    RAISE EXCEPTION 'El comprador debe aceptar primero las condiciones actuales';
  END IF;

  IF v_request.seller_confirmed_at IS NOT NULL THEN
    RETURN true;
  END IF;

  UPDATE public.direct_purchase_requests
  SET seller_confirmed_at = now(),
      updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.chat_messages (
    conversation_id,
    sender_id,
    content
  ) VALUES (
    v_request.conversation_id,
    v_uid,
    'La tienda confirmó la disponibilidad de tu orden de compra. Ya puedes realizar el pago.'
  );

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.confirm_direct_purchase_request_availability(uuid) TO authenticated;

-- 3. Securely fetch store payment details (QR + bank accounts + verified holder) ONLY for
--    participants of a confirmed purchase request
CREATE OR REPLACE FUNCTION public.get_purchase_request_payment_details(
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_request public.direct_purchase_requests%rowtype;
  v_store record;
  v_qr_expired boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT *
  INTO v_request
  FROM public.direct_purchase_requests
  WHERE id = p_request_id;

  IF NOT FOUND OR (v_request.buyer_id <> v_uid AND v_request.seller_id <> v_uid) THEN
    RAISE EXCEPTION 'Purchase request access denied';
  END IF;

  IF v_request.seller_confirmed_at IS NULL AND v_request.seller_id <> v_uid THEN
    RAISE EXCEPTION 'La tienda aún no confirmó esta orden de compra';
  END IF;

  SELECT
    s.name,
    s.currency_code,
    s.payment_recipient_name,
    s.payment_recipient_verified,
    s.accepted_payment_methods,
    s.payment_qr_url,
    s.payment_qr_bank_name,
    s.payment_qr_expires_at,
    s.payment_bank_accounts
  INTO v_store
  FROM public.stores s
  WHERE s.id = v_request.store_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  IF v_store.payment_qr_url IS NOT NULL
     AND v_store.payment_qr_expires_at IS NOT NULL
     AND v_store.payment_qr_expires_at < now() THEN
    v_qr_expired := true;
  END IF;

  RETURN jsonb_build_object(
    'request_id', v_request.id,
    'store_name', v_store.name,
    'currency_code', coalesce(v_request.currency_code, v_store.currency_code, 'BOB'),
    'total_amount', v_request.total_amount,
    'recipient_name', v_store.payment_recipient_name,
    'recipient_verified', coalesce(v_store.payment_recipient_verified, false),
    'accepted_payment_methods', coalesce(v_store.accepted_payment_methods, ARRAY[]::text[]),
    'qr_url', CASE WHEN v_qr_expired THEN NULL ELSE v_store.payment_qr_url END,
    'qr_bank_name', v_store.payment_qr_bank_name,
    'qr_expires_at', v_store.payment_qr_expires_at,
    'qr_expired', v_qr_expired,
    'bank_accounts', coalesce(v_store.payment_bank_accounts, '[]'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_purchase_request_payment_details(uuid) TO authenticated;

-- 4. Buyer marks that they have completed the direct payment
CREATE OR REPLACE FUNCTION public.mark_direct_purchase_request_paid(
  p_request_id uuid,
  p_payment_method text,
  p_reference text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_request public.direct_purchase_requests%rowtype;
  v_method text := lower(btrim(coalesce(p_payment_method, '')));
  v_ref text := nullif(left(btrim(coalesce(p_reference, '')), 120), '');
  v_method_label text;
  v_msg text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT *
  INTO v_request
  FROM public.direct_purchase_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_request.buyer_id <> v_uid THEN
    RAISE EXCEPTION 'Purchase request access denied';
  END IF;

  IF v_request.status NOT IN ('pending_seller', 'buyer_accepted') THEN
    RAISE EXCEPTION 'La orden ya no está activa';
  END IF;

  IF v_request.seller_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Espera a que la tienda confirme la orden antes de registrar el pago';
  END IF;

  v_method_label := CASE v_method
    WHEN 'qr' THEN 'QR bancario'
    WHEN 'bank_transfer' THEN 'Transferencia o depósito bancario'
    WHEN 'cash' THEN 'Efectivo / contra entrega'
    WHEN 'other' THEN 'Pago coordinado en chat'
    ELSE NULL
  END;

  IF v_method_label IS NULL THEN
    RAISE EXCEPTION 'Método de pago no válido';
  END IF;

  UPDATE public.direct_purchase_requests
  SET buyer_marked_paid_at = now(),
      buyer_payment_method = v_method,
      buyer_payment_reference = v_ref,
      updated_at = now()
  WHERE id = p_request_id;

  v_msg := 'El cliente indicó que ya realizó el pago (' || v_method_label || ').';
  IF v_ref IS NOT NULL THEN
    v_msg := v_msg || ' Referencia: ' || v_ref;
  END IF;

  INSERT INTO public.chat_messages (
    conversation_id,
    sender_id,
    content
  ) VALUES (
    v_request.conversation_id,
    v_uid,
    v_msg
  );

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_direct_purchase_request_paid(uuid, text, text) TO authenticated;
