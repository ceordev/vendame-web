-- 1. Include Pro store branding in get_purchase_request_payment_details
-- 2. Re-surface the purchase_request_id on status transitions (confirmed / paid / cancelled)
--    so the active PurchaseCard always appears at the bottom of the chat while older cards collapse.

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
  v_is_pro boolean := false;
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
    s.payment_bank_accounts,
    s.brand_primary_color,
    s.brand_accent_color,
    s.brand_emphasis_color
  INTO v_store
  FROM public.stores s
  WHERE s.id = v_request.store_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.seller_subscriptions sub
    JOIN public.subscription_plans pl ON pl.id = sub.plan_id
    WHERE sub.store_id = v_request.store_id
      AND sub.status = 'active'
      AND sub.starts_at <= now()
      AND sub.ends_at + interval '10 days' > now()
      AND pl.active = true
  ) INTO v_is_pro;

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
    'bank_accounts', coalesce(v_store.payment_bank_accounts, '[]'::jsonb),
    'brand_primary_color', CASE WHEN v_is_pro THEN v_store.brand_primary_color ELSE NULL END,
    'brand_accent_color', CASE WHEN v_is_pro THEN v_store.brand_accent_color ELSE NULL END,
    'brand_emphasis_color', CASE WHEN v_is_pro THEN v_store.brand_emphasis_color ELSE NULL END
  );
END;
$$;

-- Re-surface purchase request card on confirm / paid / cancel alongside the system notice
CREATE OR REPLACE FUNCTION public.confirm_direct_purchase_request_availability(p_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_request public.direct_purchase_requests%rowtype;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_request FROM public.direct_purchase_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.seller_id <> v_uid THEN RAISE EXCEPTION 'Purchase request access denied'; END IF;
  IF v_request.status NOT IN ('pending_seller', 'buyer_accepted') THEN RAISE EXCEPTION 'La orden no está lista para confirmarse'; END IF;
  IF v_request.buyer_accepted_version IS DISTINCT FROM v_request.terms_version THEN
    RAISE EXCEPTION 'El comprador debe aceptar primero las condiciones actuales';
  END IF;
  IF v_request.seller_confirmed_at IS NOT NULL THEN RETURN true; END IF;

  UPDATE public.direct_purchase_requests SET seller_confirmed_at = now(), updated_at = now() WHERE id = p_request_id;

  INSERT INTO public.chat_messages (conversation_id, sender_id, message_type, event_type, event_data, content)
  VALUES (
    v_request.conversation_id, v_uid, 'system_event', 'purchase_request_confirmed',
    jsonb_build_object('request_id', p_request_id),
    'La tienda confirmó la disponibilidad de la orden de compra. Ya puedes realizar el pago.'
  );

  INSERT INTO public.chat_messages (conversation_id, sender_id, content, purchase_request_id)
  VALUES (
    v_request.conversation_id, v_uid,
    'Orden de compra confirmada · Lista para pagar',
    p_request_id
  );
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_direct_purchase_request_paid(
  p_request_id uuid,
  p_payment_method text,
  p_reference text DEFAULT NULL,
  p_proof_url text DEFAULT NULL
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
  v_proof text := nullif(btrim(coalesce(p_proof_url, '')), '');
  v_method_label text;
  v_msg text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_request FROM public.direct_purchase_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.buyer_id <> v_uid THEN RAISE EXCEPTION 'Purchase request access denied'; END IF;
  IF v_request.status NOT IN ('pending_seller', 'buyer_accepted') THEN RAISE EXCEPTION 'La orden ya no está activa'; END IF;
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
  IF v_method_label IS NULL THEN RAISE EXCEPTION 'Método de pago no válido'; END IF;

  UPDATE public.direct_purchase_requests
  SET buyer_marked_paid_at = now(),
      buyer_payment_method = v_method,
      buyer_payment_reference = v_ref,
      buyer_payment_proof_url = coalesce(v_proof, buyer_payment_proof_url),
      updated_at = now()
  WHERE id = p_request_id;

  v_msg := 'El cliente indicó que ya realizó el pago (' || v_method_label || ').';
  IF v_ref IS NOT NULL THEN v_msg := v_msg || ' Referencia: ' || v_ref || '.'; END IF;
  IF v_proof IS NOT NULL THEN v_msg := v_msg || ' Comprobante adjunto en la orden.'; END IF;

  INSERT INTO public.chat_messages (conversation_id, sender_id, message_type, event_type, event_data, content)
  VALUES (
    v_request.conversation_id, v_uid, 'system_event', 'purchase_request_paid',
    jsonb_build_object('request_id', p_request_id, 'payment_method', v_method, 'payment_method_label', v_method_label, 'reference', v_ref, 'has_proof', v_proof IS NOT NULL),
    v_msg
  );

  INSERT INTO public.chat_messages (conversation_id, sender_id, content, purchase_request_id)
  VALUES (
    v_request.conversation_id, v_uid,
    'Pago enviado · Por confirmar',
    p_request_id
  );
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_direct_purchase_request(
  p_request_id uuid,
  p_reason_code text,
  p_note text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_request public.direct_purchase_requests%rowtype;
  v_role text;
  v_code text := lower(btrim(coalesce(p_reason_code, '')));
  v_label text;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_actor_label text;
  v_msg text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_request FROM public.direct_purchase_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase request not found'; END IF;

  IF v_request.buyer_id = v_uid THEN v_role := 'buyer'; v_actor_label := 'el cliente';
  ELSIF v_request.seller_id = v_uid THEN v_role := 'seller'; v_actor_label := 'el vendedor';
  ELSE RAISE EXCEPTION 'Purchase request access denied'; END IF;

  IF v_request.status NOT IN ('pending_seller', 'pending_buyer', 'buyer_accepted') THEN
    RAISE EXCEPTION 'Purchase request cannot be cancelled in its current status';
  END IF;

  IF v_role = 'buyer' THEN
    v_label := CASE v_code
      WHEN 'seller_changed_price' THEN 'Vendedor modificó el precio'
      WHEN 'found_another_product' THEN 'Encontré otro producto'
      WHEN 'want_to_add_items' THEN 'Quiero agregar artículos'
      WHEN 'other' THEN 'Otro'
      ELSE NULL
    END;
  ELSE
    v_label := CASE v_code
      WHEN 'out_of_stock' THEN 'Fuera de stock'
      WHEN 'damaged_unit' THEN 'Unidad dañada'
      WHEN 'other' THEN 'Otro'
      ELSE NULL
    END;
  END IF;

  IF v_label IS NULL THEN RAISE EXCEPTION 'Invalid cancellation reason for role'; END IF;
  IF v_code = 'other' AND (v_note IS NULL OR char_length(v_note) < 3) THEN
    RAISE EXCEPTION 'Please specify the cancellation reason';
  END IF;

  UPDATE public.direct_purchase_requests
  SET status = 'cancelled', cancelled_by = v_uid, cancelled_by_role = v_role,
      cancellation_reason_code = v_code, cancellation_reason_label = v_label,
      cancellation_note = v_note, cancelled_at = now(), updated_at = now()
  WHERE id = p_request_id;

  v_msg := 'Orden de compra cerrada por ' || v_actor_label || '. Motivo: ' || v_label;
  IF v_note IS NOT NULL THEN v_msg := v_msg || ' — ' || v_note; END IF;

  INSERT INTO public.chat_messages (conversation_id, sender_id, message_type, event_type, event_data, content)
  VALUES (
    v_request.conversation_id, v_uid, 'system_event', 'purchase_request_cancelled',
    jsonb_build_object('request_id', p_request_id, 'cancelled_by_role', v_role, 'reason_label', v_label, 'note', v_note),
    v_msg
  );

  INSERT INTO public.chat_messages (conversation_id, sender_id, content, purchase_request_id)
  VALUES (
    v_request.conversation_id, v_uid,
    'Orden de compra cerrada',
    p_request_id
  );
  RETURN true;
END;
$$;
