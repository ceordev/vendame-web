-- Allow both buyer and seller to close/cancel a direct purchase request with
-- structured role-specific reasons for analytics and transparency in chat.

ALTER TABLE public.direct_purchase_requests
  ADD COLUMN IF NOT EXISTS cancelled_by uuid REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS cancelled_by_role text,
  ADD COLUMN IF NOT EXISTS cancellation_reason_code text,
  ADD COLUMN IF NOT EXISTS cancellation_reason_label text,
  ADD COLUMN IF NOT EXISTS cancellation_note text,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'direct_purchase_requests_cancelled_by_role_check'
      AND conrelid = 'public.direct_purchase_requests'::regclass
  ) THEN
    ALTER TABLE public.direct_purchase_requests
      ADD CONSTRAINT direct_purchase_requests_cancelled_by_role_check
      CHECK (cancelled_by_role IS NULL OR cancelled_by_role IN ('buyer', 'seller'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_direct_purchase_requests_cancel_analytics
  ON public.direct_purchase_requests (cancelled_by_role, cancellation_reason_code, cancelled_at DESC)
  WHERE status = 'cancelled';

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
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT *
  INTO v_request
  FROM public.direct_purchase_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase request not found';
  END IF;

  IF v_request.buyer_id = v_uid THEN
    v_role := 'buyer';
    v_actor_label := 'el cliente';
  ELSIF v_request.seller_id = v_uid THEN
    v_role := 'seller';
    v_actor_label := 'el vendedor';
  ELSE
    RAISE EXCEPTION 'Purchase request access denied';
  END IF;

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

  IF v_label IS NULL THEN
    RAISE EXCEPTION 'Invalid cancellation reason for role';
  END IF;

  IF v_code = 'other' AND (v_note IS NULL OR char_length(v_note) < 3) THEN
    RAISE EXCEPTION 'Please specify the cancellation reason';
  END IF;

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
  IF v_note IS NOT NULL THEN
    v_msg := v_msg || ' — ' || v_note;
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

GRANT EXECUTE ON FUNCTION public.cancel_direct_purchase_request(uuid, text, text) TO authenticated;
