-- Record `had_payment` on purchase_request_cancelled system events and allow
-- buyers to open a full order dispute on a closed purchase request that had a
-- payment recorded (so both parties can upload payment/non-receipt/refund proofs
-- inside the standard DisputePanel workflow).
CREATE OR REPLACE FUNCTION public.cancel_direct_purchase_request(
  p_request_id uuid,
  p_reason_code text,
  p_note text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_request public.direct_purchase_requests%rowtype;
  v_role text;
  v_code text := lower(btrim(coalesce(p_reason_code, '')));
  v_label text;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_actor_label text;
  v_msg text;
  v_had_payment boolean := false;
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

  v_had_payment := (v_request.buyer_marked_paid_at IS NOT NULL);

  UPDATE public.direct_purchase_requests
  SET status = 'cancelled',
      cancelled_by = v_uid,
      cancelled_by_role = v_role,
      cancellation_reason_code = v_code,
      cancellation_reason_label = v_label,
      cancellation_note = v_note,
      cancelled_at = now(),
      updated_at = now()
  WHERE id = p_request_id;

  v_msg := 'Orden de compra cerrada por ' || v_actor_label || '. Motivo: ' || v_label;
  IF v_note IS NOT NULL THEN v_msg := v_msg || ' — ' || v_note; END IF;

  INSERT INTO public.chat_messages (conversation_id, sender_id, message_type, event_type, event_data, content)
  VALUES (
    v_request.conversation_id,
    v_uid,
    'system_event',
    'purchase_request_cancelled',
    jsonb_build_object(
      'request_id', p_request_id,
      'cancelled_by_role', v_role,
      'reason_label', v_label,
      'note', v_note,
      'had_payment', v_had_payment
    ),
    v_msg
  );

  INSERT INTO public.chat_messages (conversation_id, sender_id, content, purchase_request_id)
  VALUES (v_request.conversation_id, v_uid, 'Orden de compra cerrada', p_request_id);
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.open_paid_request_dispute(
  p_request_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_request public.direct_purchase_requests%rowtype;
  v_order_id uuid;
  v_dispute_id uuid;
  v_reason text := left(btrim(coalesce(p_reason, '')), 1200);
  v_has_multi boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF char_length(v_reason) < 8 THEN
    RAISE EXCEPTION 'Describe brevemente el problema con tu pago o reembolso (mínimo 8 caracteres).';
  END IF;

  SELECT *
  INTO v_request
  FROM public.direct_purchase_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orden de compra no encontrada.';
  END IF;
  IF v_request.buyer_id <> v_uid THEN
    RAISE EXCEPTION 'Solo el comprador puede abrir un reclamo sobre esta orden.';
  END IF;
  IF v_request.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Solo puedes abrir este reclamo en una orden de compra cerrada.';
  END IF;
  IF v_request.buyer_marked_paid_at IS NULL THEN
    RAISE EXCEPTION 'Esta orden no tenía un pago informado.';
  END IF;

  IF v_request.order_id IS NOT NULL THEN
    SELECT id INTO v_dispute_id
    FROM public.disputes
    WHERE order_id = v_request.order_id
    ORDER BY created_at DESC
    LIMIT 1;
    IF v_dispute_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'order_id', v_request.order_id,
        'dispute_id', v_dispute_id
      );
    END IF;
  END IF;

  INSERT INTO public.orders (
    buyer_id,
    store_id,
    status,
    subtotal,
    shipping_amount,
    discount_amount,
    total_amount,
    platform_fee,
    seller_amount,
    currency,
    payment_provider,
    payment_ref,
    paid_at,
    stock_released_at,
    delivery_method,
    local_delivery_mode,
    delivery_notes,
    direct_payment_method
  )
  VALUES (
    v_request.buyer_id,
    v_request.store_id,
    'payment_received',
    coalesce(v_request.subtotal, v_request.total_amount),
    coalesce(v_request.shipping_amount, 0),
    0,
    v_request.total_amount,
    0,
    v_request.total_amount,
    coalesce(v_request.currency_code, 'BOB'),
    'qr_manual',
    v_request.buyer_payment_reference,
    v_request.buyer_marked_paid_at,
    now(),
    coalesce(v_request.delivery_method, 'local_delivery'),
    coalesce(v_request.local_delivery_mode, 'home_delivery'),
    v_request.delivery_notes,
    v_request.buyer_payment_method
  )
  RETURNING id INTO v_order_id;

  -- Remove the automatic 'order_payment_received' chat event emitted by the
  -- orders AFTER INSERT trigger, since this order was created purely to track
  -- a payment/refund dispute on a cancelled purchase request.
  DELETE FROM public.chat_messages
  WHERE conversation_id = v_request.conversation_id
    AND system_order_id = v_order_id
    AND event_type = 'order_payment_received';

  SELECT EXISTS (
    SELECT 1
    FROM public.direct_purchase_request_items
    WHERE request_id = v_request.id
  ) INTO v_has_multi;

  IF v_has_multi THEN
    INSERT INTO public.order_items (
      order_id,
      product_id,
      quantity,
      unit_price,
      subtotal,
      variant_id,
      variant_name_snapshot,
      variant_color_snapshot
    )
    SELECT
      v_order_id,
      i.product_id,
      i.quantity,
      i.unit_price,
      i.subtotal,
      i.variant_id,
      i.variant_name_snapshot,
      i.variant_color_snapshot
    FROM public.direct_purchase_request_items i
    WHERE i.request_id = v_request.id;
  ELSIF v_request.product_id IS NOT NULL THEN
    INSERT INTO public.order_items (
      order_id,
      product_id,
      quantity,
      unit_price,
      subtotal
    )
    VALUES (
      v_order_id,
      v_request.product_id,
      coalesce(v_request.quantity, 1),
      coalesce(v_request.unit_price, v_request.total_amount),
      coalesce(v_request.subtotal, v_request.total_amount)
    );
  END IF;

  UPDATE public.direct_purchase_requests
  SET order_id = v_order_id,
      updated_at = now()
  WHERE id = v_request.id;

  UPDATE public.conversations
  SET order_id = v_order_id
  WHERE id = v_request.conversation_id;

  INSERT INTO public.disputes (order_id, opened_by, reason, status)
  VALUES (v_order_id, v_uid, v_reason, 'chat_resolution')
  RETURNING id INTO v_dispute_id;

  IF v_request.buyer_payment_proof_url IS NOT NULL
     AND btrim(v_request.buyer_payment_proof_url) <> '' THEN
    INSERT INTO public.dispute_evidence (dispute_id, uploaded_by, image_url)
    VALUES (v_dispute_id, v_uid, btrim(v_request.buyer_payment_proof_url));
  END IF;

  INSERT INTO public.chat_messages (
    conversation_id,
    sender_id,
    content,
    message_type,
    event_type,
    event_data,
    system_order_id,
    is_read
  )
  VALUES (
    v_request.conversation_id,
    v_uid,
    'Se abrió un reclamo por pago/reembolso sobre la orden cerrada.',
    'system_event',
    'dispute_opened',
    jsonb_build_object(
      'order_id', v_order_id,
      'dispute_id', v_dispute_id,
      'scope', 'whole_order',
      'reason', v_reason,
      'items', '[]'::jsonb
    ),
    v_order_id,
    false
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'dispute_id', v_dispute_id
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.open_paid_request_dispute(uuid, text) TO authenticated;
