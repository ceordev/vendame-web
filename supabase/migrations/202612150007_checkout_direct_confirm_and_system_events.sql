-- 1. Store delivery options & Direct Confirmation (unlocked at >= 10 completed orders)
-- 2. Structured checkout fields + payment proof URL on direct_purchase_requests
-- 3. System event chat messages (instead of user bubbles) for purchase request status updates

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS direct_confirmation_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS delivery_options text[] NOT NULL DEFAULT ARRAY['carrier', 'local_delivery', 'pickup']::text[];

ALTER TABLE public.direct_purchase_requests
  ADD COLUMN IF NOT EXISTS preferred_payment_method text,
  ADD COLUMN IF NOT EXISTS delivery_city text,
  ADD COLUMN IF NOT EXISTS delivery_address text,
  ADD COLUMN IF NOT EXISTS buyer_payment_proof_url text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'direct_purchase_requests_preferred_payment_method_check'
      AND conrelid = 'public.direct_purchase_requests'::regclass
  ) THEN
    ALTER TABLE public.direct_purchase_requests
      ADD CONSTRAINT direct_purchase_requests_preferred_payment_method_check
      CHECK (
        preferred_payment_method IS NULL
        OR preferred_payment_method IN ('qr', 'bank_transfer', 'cash')
      );
  END IF;
END $$;

-- Helper: count completed orders for the authenticated seller's store
CREATE OR REPLACE FUNCTION public.get_my_store_completed_orders_count()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_store_id uuid;
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN 0;
  END IF;

  SELECT id INTO v_store_id
  FROM public.stores
  WHERE owner_id = v_uid
  LIMIT 1;

  IF v_store_id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM public.orders
  WHERE store_id = v_store_id
    AND status = 'completed';

  RETURN coalesce(v_count, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_store_completed_orders_count() TO authenticated;

-- Update store payment settings RPC to also manage direct_confirmation_enabled & delivery_options
DROP FUNCTION IF EXISTS public.update_my_store_payment_settings(text, text, timestamptz, jsonb, text[]);

CREATE OR REPLACE FUNCTION public.update_my_store_payment_settings(
  p_qr_url text DEFAULT NULL,
  p_qr_bank_name text DEFAULT NULL,
  p_qr_expires_at timestamptz DEFAULT NULL,
  p_bank_accounts jsonb DEFAULT '[]'::jsonb,
  p_accepted_methods text[] DEFAULT NULL,
  p_direct_confirmation boolean DEFAULT NULL,
  p_delivery_options text[] DEFAULT NULL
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
  v_delivery text[];
  v_completed integer := 0;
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

  IF p_delivery_options IS NOT NULL THEN
    SELECT array_agg(DISTINCT d)
    INTO v_delivery
    FROM unnest(p_delivery_options) AS d
    WHERE d IN ('carrier', 'local_delivery', 'store_pickup', 'pickup');
  END IF;

  IF coalesce(p_direct_confirmation, false) = true THEN
    SELECT count(*)::integer INTO v_completed
    FROM public.orders
    WHERE store_id = v_store_id
      AND status = 'completed';

    IF v_completed < 10 THEN
      RAISE EXCEPTION 'Necesitas al menos 10 pedidos completados para activar la confirmación directa (tienes %).', v_completed;
    END IF;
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
      direct_confirmation_enabled = coalesce(p_direct_confirmation, direct_confirmation_enabled),
      delivery_options = coalesce(v_delivery, delivery_options),
      updated_at = now()
  WHERE id = v_store_id;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_my_store_payment_settings(text, text, timestamptz, jsonb, text[], boolean, text[]) TO authenticated;

-- Safe public checkout options for a store (no raw QR URL or bank numbers exposed here)
CREATE OR REPLACE FUNCTION public.get_store_checkout_options(
  p_store_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_store record;
  v_pickup_points jsonb := '[]'::jsonb;
  v_completed integer := 0;
  v_qr_active boolean := false;
BEGIN
  SELECT
    s.id,
    s.name,
    s.city,
    s.country_code,
    s.currency_code,
    s.shipping_scope,
    s.shipping_countries,
    s.business_mode,
    s.physical_address,
    s.payment_recipient_name,
    s.payment_recipient_verified,
    s.accepted_payment_methods,
    s.delivery_options,
    s.direct_confirmation_enabled,
    s.payment_qr_url,
    s.payment_qr_expires_at,
    s.payment_bank_accounts
  INTO v_store
  FROM public.stores s
  WHERE s.id = p_store_id
    AND s.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', pp.id,
        'name', pp.name,
        'city', pp.city,
        'address', pp.address,
        'instructions', pp.instructions
      )
      ORDER BY pp.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_pickup_points
  FROM public.store_pickup_points pp
  WHERE pp.store_id = p_store_id
    AND pp.is_active = true;

  SELECT count(*)::integer INTO v_completed
  FROM public.orders
  WHERE store_id = p_store_id
    AND status = 'completed';

  v_qr_active := v_store.payment_qr_url IS NOT NULL
    AND (v_store.payment_qr_expires_at IS NULL OR v_store.payment_qr_expires_at >= now());

  RETURN jsonb_build_object(
    'store_id', v_store.id,
    'store_name', v_store.name,
    'city', v_store.city,
    'country_code', coalesce(v_store.country_code, 'BO'),
    'currency_code', coalesce(v_store.currency_code, 'BOB'),
    'shipping_scope', coalesce(v_store.shipping_scope, 'national'),
    'shipping_countries', coalesce(v_store.shipping_countries, ARRAY[coalesce(v_store.country_code, 'BO')]),
    'business_mode', coalesce(v_store.business_mode, 'virtual'),
    'physical_address', v_store.physical_address,
    'recipient_name', v_store.payment_recipient_name,
    'recipient_verified', coalesce(v_store.payment_recipient_verified, false),
    'accepted_payment_methods', coalesce(v_store.accepted_payment_methods, ARRAY['qr', 'bank_transfer', 'cash']::text[]),
    'delivery_options', coalesce(v_store.delivery_options, ARRAY['carrier', 'local_delivery', 'pickup']::text[]),
    'direct_confirmation_enabled', (coalesce(v_store.direct_confirmation_enabled, false) AND v_completed >= 10),
    'has_qr', v_qr_active,
    'has_bank_accounts', (jsonb_typeof(coalesce(v_store.payment_bank_accounts, '[]'::jsonb)) = 'array' AND jsonb_array_length(coalesce(v_store.payment_bank_accounts, '[]'::jsonb)) > 0),
    'pickup_points', v_pickup_points
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_store_checkout_options(uuid) TO authenticated, anon;

-- Apply structured checkout selections to a newly created purchase request
CREATE OR REPLACE FUNCTION public.apply_checkout_details_to_purchase_request(
  p_request_id uuid,
  p_delivery_method text,
  p_local_delivery_mode text,
  p_delivery_city text DEFAULT NULL,
  p_delivery_address text DEFAULT NULL,
  p_delivery_notes text DEFAULT NULL,
  p_preferred_payment_method text DEFAULT 'qr'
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
  v_delivery text := lower(btrim(coalesce(p_delivery_method, 'local_delivery')));
  v_local_mode text := lower(btrim(coalesce(p_local_delivery_mode, 'home_delivery')));
  v_pay text := lower(btrim(coalesce(p_preferred_payment_method, 'qr')));
  v_city text := nullif(left(btrim(coalesce(p_delivery_city, '')), 120), '');
  v_addr text := nullif(left(btrim(coalesce(p_delivery_address, '')), 260), '');
  v_notes text := nullif(left(btrim(coalesce(p_delivery_notes, '')), 500), '');
  v_completed integer := 0;
  v_auto_confirm boolean := false;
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
    RAISE EXCEPTION 'Purchase request cannot be updated';
  END IF;

  IF v_delivery NOT IN ('carrier', 'local_delivery', 'pickup') THEN
    RAISE EXCEPTION 'Modalidad de entrega no válida';
  END IF;

  IF v_local_mode NOT IN ('home_delivery', 'store_pickup') THEN
    v_local_mode := 'home_delivery';
  END IF;

  IF v_pay NOT IN ('qr', 'bank_transfer', 'cash') THEN
    RAISE EXCEPTION 'Método de pago no válido';
  END IF;

  IF v_pay = 'cash' AND v_delivery = 'carrier' THEN
    RAISE EXCEPTION 'El pago en efectivo o contra entrega solo está disponible para recojo, encuentro o delivery local';
  END IF;

  SELECT id, direct_confirmation_enabled
  INTO v_store
  FROM public.stores
  WHERE id = v_request.store_id;

  IF coalesce(v_store.direct_confirmation_enabled, false) = true THEN
    SELECT count(*)::integer INTO v_completed
    FROM public.orders
    WHERE store_id = v_request.store_id
      AND status = 'completed';
    v_auto_confirm := (v_completed >= 10);
  END IF;

  -- Do not charge upfront shipping fee on checkout (shipping varies by location)
  UPDATE public.direct_purchase_requests
  SET delivery_method = v_delivery,
      local_delivery_mode = v_local_mode,
      delivery_city = v_city,
      delivery_address = v_addr,
      delivery_notes = v_notes,
      preferred_payment_method = v_pay,
      shipping_amount = 0,
      total_amount = subtotal,
      seller_confirmed_at = CASE
        WHEN v_auto_confirm THEN coalesce(seller_confirmed_at, now())
        ELSE seller_confirmed_at
      END,
      updated_at = now()
  WHERE id = p_request_id;

  IF v_auto_confirm THEN
    INSERT INTO public.chat_messages (
      conversation_id,
      sender_id,
      message_type,
      event_type,
      event_data,
      content
    ) VALUES (
      v_request.conversation_id,
      v_request.seller_id,
      'system_event',
      'purchase_request_confirmed',
      jsonb_build_object(
        'request_id', p_request_id,
        'auto_confirmed', true
      ),
      'Confirmación directa activada por la tienda. Ya puedes realizar el pago y subir tu comprobante.'
    );
  END IF;

  RETURN jsonb_build_object(
    'request_id', p_request_id,
    'conversation_id', v_request.conversation_id,
    'auto_confirmed', v_auto_confirm
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.apply_checkout_details_to_purchase_request(uuid, text, text, text, text, text, text) TO authenticated;

-- Convert purchase request status chat notifications to system_event messages!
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
    message_type,
    event_type,
    event_data,
    content
  ) VALUES (
    v_request.conversation_id,
    v_uid,
    'system_event',
    'purchase_request_cancelled',
    jsonb_build_object(
      'request_id', p_request_id,
      'cancelled_by_role', v_role,
      'reason_label', v_label,
      'note', v_note
    ),
    v_msg
  );

  RETURN true;
END;
$$;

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
    message_type,
    event_type,
    event_data,
    content
  ) VALUES (
    v_request.conversation_id,
    v_uid,
    'system_event',
    'purchase_request_confirmed',
    jsonb_build_object('request_id', p_request_id),
    'La tienda confirmó la disponibilidad de la orden de compra. Ya puedes realizar el pago.'
  );

  RETURN true;
END;
$$;

DROP FUNCTION IF EXISTS public.mark_direct_purchase_request_paid(uuid, text, text);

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
      buyer_payment_proof_url = coalesce(v_proof, buyer_payment_proof_url),
      updated_at = now()
  WHERE id = p_request_id;

  v_msg := 'El cliente indicó que ya realizó el pago (' || v_method_label || ').';
  IF v_ref IS NOT NULL THEN
    v_msg := v_msg || ' Referencia: ' || v_ref || '.';
  END IF;
  IF v_proof IS NOT NULL THEN
    v_msg := v_msg || ' Comprobante adjunto en la orden.';
  END IF;

  INSERT INTO public.chat_messages (
    conversation_id,
    sender_id,
    message_type,
    event_type,
    event_data,
    content
  ) VALUES (
    v_request.conversation_id,
    v_uid,
    'system_event',
    'purchase_request_paid',
    jsonb_build_object(
      'request_id', p_request_id,
      'payment_method', v_method,
      'payment_method_label', v_method_label,
      'reference', v_ref,
      'has_proof', v_proof IS NOT NULL
    ),
    v_msg
  );

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_direct_purchase_request_paid(uuid, text, text, text) TO authenticated;
