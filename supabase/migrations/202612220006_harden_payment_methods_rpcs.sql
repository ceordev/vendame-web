-- Security hardening for regional payment method RPCs:
-- 1. Enforce holder_name = stores.payment_recipient_name server-side (prevents bypassing UI lock)
-- 2. Validate qr_url and proof_url schemes (https:// or /api/media/) to block javascript:/data: XSS
-- 3. Strip expired QR URLs inside payment_methods_config server-side

CREATE OR REPLACE FUNCTION public.set_my_store_initial_payment_methods(
  p_accepted_methods text[],
  p_payment_methods_config jsonb DEFAULT '[]'::jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_store_id uuid;
  v_recipient_name text;
  v_methods text[];
  v_clean_config jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_code text;
  v_cat text;
  v_label text;
  v_holder text;
  v_id_type text;
  v_curr text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, nullif(btrim(coalesce(payment_recipient_name, '')), '')
  INTO v_store_id, v_recipient_name
  FROM public.stores
  WHERE owner_id = v_uid
  LIMIT 1;

  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  IF p_accepted_methods IS NOT NULL THEN
    SELECT array_agg(DISTINCT m)
    INTO v_methods
    FROM (
      SELECT left(btrim(m), 60) AS m
      FROM unnest(p_accepted_methods) AS m
      WHERE btrim(coalesce(m, '')) <> ''
        AND btrim(m) ~ '^[a-z0-9_]+$'
      LIMIT 12
    ) sub;
  END IF;

  IF p_payment_methods_config IS NOT NULL AND jsonb_typeof(p_payment_methods_config) = 'array' THEN
    IF jsonb_array_length(p_payment_methods_config) > 8 THEN
      RAISE EXCEPTION 'Puedes seleccionar hasta 8 métodos de pago';
    END IF;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_payment_methods_config)
    LOOP
      v_code := nullif(left(btrim(coalesce(v_elem->>'provider_code', '')), 60), '');
      v_cat := lower(btrim(coalesce(v_elem->>'category', '')));
      v_label := nullif(left(btrim(coalesce(v_elem->>'label', '')), 80), '');
      v_holder := coalesce(v_recipient_name, left(btrim(coalesce(v_elem->>'holder_name', '')), 120), '');
      v_id_type := coalesce(nullif(left(btrim(coalesce(v_elem->>'identifier_type', '')), 40), ''), 'none');
      v_curr := upper(coalesce(nullif(left(btrim(coalesce(v_elem->>'currency_code', '')), 10), ''), 'USD'));

      IF v_code IS NOT NULL
         AND v_cat IN ('qr', 'bank_transfer', 'digital_wallet', 'instant_transfer', 'cash') THEN
        v_clean_config := v_clean_config || jsonb_build_array(
          jsonb_build_object(
            'id', coalesce(nullif(btrim(coalesce(v_elem->>'id', '')), ''), gen_random_uuid()::text),
            'provider_code', v_code,
            'category', v_cat,
            'label', coalesce(v_label, v_code),
            'holder_name', v_holder,
            'holder_document_id', null,
            'identifier_type', v_id_type,
            'identifier_value', null,
            'bank_name', null,
            'account_type', null,
            'currency_code', v_curr,
            'qr_url', null,
            'qr_expires_at', null,
            'note', null,
            'active', true
          )
        );
      END IF;
    END LOOP;
  END IF;

  UPDATE public.stores
  SET accepted_payment_methods = coalesce(v_methods, accepted_payment_methods),
      payment_methods_config = CASE
        WHEN jsonb_array_length(v_clean_config) > 0 THEN v_clean_config
        ELSE payment_methods_config
      END,
      updated_at = now()
  WHERE id = v_store_id;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_my_store_payment_settings(
  p_qr_url text DEFAULT NULL,
  p_qr_bank_name text DEFAULT NULL,
  p_qr_expires_at timestamptz DEFAULT NULL,
  p_bank_accounts jsonb DEFAULT '[]'::jsonb,
  p_accepted_methods text[] DEFAULT NULL,
  p_direct_confirmation boolean DEFAULT NULL,
  p_delivery_options text[] DEFAULT NULL,
  p_payment_methods_config jsonb DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_store_id uuid;
  v_recipient_name text;
  v_qr_url text := nullif(btrim(coalesce(p_qr_url, '')), '');
  v_qr_bank text := nullif(left(btrim(coalesce(p_qr_bank_name, '')), 80), '');
  v_accounts jsonb := coalesce(p_bank_accounts, '[]'::jsonb);
  v_clean_accounts jsonb := '[]'::jsonb;
  v_clean_config jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_bank text;
  v_type text;
  v_number text;
  v_curr text;
  v_note text;
  v_code text;
  v_cat text;
  v_label text;
  v_holder text;
  v_doc_id text;
  v_id_type text;
  v_id_val text;
  v_item_qr text;
  v_item_qr_exp text;
  v_active boolean;
  v_methods text[];
  v_delivery text[];
  v_completed integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, nullif(btrim(coalesce(payment_recipient_name, '')), '')
  INTO v_store_id, v_recipient_name
  FROM public.stores
  WHERE owner_id = v_uid
  LIMIT 1;

  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  IF v_qr_url IS NOT NULL AND v_qr_url !~ '^(https://|/api/media/)' THEN
    RAISE EXCEPTION 'URL de imagen QR no válida';
  END IF;

  IF jsonb_typeof(v_accounts) <> 'array' THEN
    RAISE EXCEPTION 'Invalid bank accounts payload';
  END IF;

  IF jsonb_array_length(v_accounts) > 6 THEN
    RAISE EXCEPTION 'Puedes registrar hasta 6 cuentas bancarias';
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

  IF p_payment_methods_config IS NOT NULL THEN
    IF jsonb_typeof(p_payment_methods_config) <> 'array' THEN
      RAISE EXCEPTION 'Invalid payment methods config payload';
    END IF;

    IF jsonb_array_length(p_payment_methods_config) > 8 THEN
      RAISE EXCEPTION 'Puedes configurar hasta 8 métodos de pago activos';
    END IF;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_payment_methods_config)
    LOOP
      v_code := nullif(left(btrim(coalesce(v_elem->>'provider_code', '')), 60), '');
      v_cat := lower(btrim(coalesce(v_elem->>'category', '')));
      v_label := nullif(left(btrim(coalesce(v_elem->>'label', '')), 80), '');
      v_holder := coalesce(v_recipient_name, left(btrim(coalesce(v_elem->>'holder_name', '')), 120), '');
      v_doc_id := nullif(left(btrim(coalesce(v_elem->>'holder_document_id', '')), 40), '');
      v_id_type := coalesce(nullif(left(btrim(coalesce(v_elem->>'identifier_type', '')), 40), ''), 'none');
      v_id_val := nullif(left(btrim(coalesce(v_elem->>'identifier_value', '')), 100), '');
      v_bank := nullif(left(btrim(coalesce(v_elem->>'bank_name', '')), 80), '');
      v_type := nullif(left(btrim(coalesce(v_elem->>'account_type', '')), 40), '');
      v_curr := upper(coalesce(nullif(left(btrim(coalesce(v_elem->>'currency_code', '')), 10), ''), 'BOB'));
      v_item_qr := nullif(btrim(coalesce(v_elem->>'qr_url', '')), '');
      v_item_qr_exp := nullif(btrim(coalesce(v_elem->>'qr_expires_at', '')), '');
      v_note := nullif(left(btrim(coalesce(v_elem->>'note', '')), 160), '');
      v_active := coalesce((v_elem->>'active')::boolean, true);

      IF v_code IS NULL OR v_cat NOT IN ('qr', 'bank_transfer', 'digital_wallet', 'instant_transfer', 'cash') THEN
        RAISE EXCEPTION 'Método de pago no válido en la configuración';
      END IF;

      IF v_item_qr IS NOT NULL AND v_item_qr !~ '^(https://|/api/media/)' THEN
        RAISE EXCEPTION 'URL de imagen QR no válida en el método %', coalesce(v_label, v_code);
      END IF;

      v_clean_config := v_clean_config || jsonb_build_array(
        jsonb_build_object(
          'id', coalesce(nullif(btrim(coalesce(v_elem->>'id', '')), ''), gen_random_uuid()::text),
          'provider_code', v_code,
          'category', v_cat,
          'label', coalesce(v_label, v_code),
          'holder_name', v_holder,
          'holder_document_id', v_doc_id,
          'identifier_type', v_id_type,
          'identifier_value', v_id_val,
          'bank_name', v_bank,
          'account_type', v_type,
          'currency_code', v_curr,
          'qr_url', v_item_qr,
          'qr_expires_at', v_item_qr_exp,
          'note', v_note,
          'active', v_active
        )
      );
    END LOOP;
  END IF;

  IF p_accepted_methods IS NOT NULL THEN
    SELECT array_agg(DISTINCT m)
    INTO v_methods
    FROM (
      SELECT left(btrim(m), 60) AS m
      FROM unnest(p_accepted_methods) AS m
      WHERE btrim(coalesce(m, '')) <> ''
        AND btrim(m) ~ '^[a-z0-9_]+$'
      LIMIT 12
    ) sub;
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
      payment_methods_config = CASE
        WHEN p_payment_methods_config IS NOT NULL THEN v_clean_config
        ELSE payment_methods_config
      END,
      accepted_payment_methods = coalesce(v_methods, accepted_payment_methods),
      direct_confirmation_enabled = coalesce(p_direct_confirmation, direct_confirmation_enabled),
      delivery_options = coalesce(v_delivery, delivery_options),
      updated_at = now()
  WHERE id = v_store_id;

  RETURN true;
END;
$$;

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
  v_sanitized_config jsonb := '[]'::jsonb;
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
    s.country_code,
    s.currency_code,
    s.payment_recipient_name,
    s.payment_recipient_verified,
    s.accepted_payment_methods,
    s.payment_qr_url,
    s.payment_qr_bank_name,
    s.payment_qr_expires_at,
    s.payment_bank_accounts,
    s.payment_methods_config,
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

  IF jsonb_typeof(coalesce(v_store.payment_methods_config, '[]'::jsonb)) = 'array' THEN
    SELECT coalesce(
      jsonb_agg(
        CASE
          WHEN nullif(btrim(coalesce(elem->>'qr_url', '')), '') IS NOT NULL
               AND nullif(btrim(coalesce(elem->>'qr_expires_at', '')), '') IS NOT NULL
               AND (elem->>'qr_expires_at')::timestamptz < now()
          THEN elem || jsonb_build_object('qr_url', null, 'qr_expired', true)
          ELSE elem
        END
      ),
      '[]'::jsonb
    ) INTO v_sanitized_config
    FROM jsonb_array_elements(coalesce(v_store.payment_methods_config, '[]'::jsonb)) AS elem
    WHERE coalesce((elem->>'active')::boolean, true) = true;
  END IF;

  RETURN jsonb_build_object(
    'request_id', v_request.id,
    'store_name', v_store.name,
    'country_code', coalesce(v_store.country_code, 'BO'),
    'currency_code', coalesce(v_request.currency_code, v_store.currency_code, 'BOB'),
    'total_amount', v_request.total_amount,
    'preferred_payment_method', v_request.preferred_payment_method,
    'preferred_payment_provider', v_request.preferred_payment_provider,
    'recipient_name', v_store.payment_recipient_name,
    'recipient_verified', coalesce(v_store.payment_recipient_verified, false),
    'accepted_payment_methods', coalesce(v_store.accepted_payment_methods, ARRAY[]::text[]),
    'payment_methods_config', v_sanitized_config,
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

CREATE OR REPLACE FUNCTION public.mark_direct_purchase_request_paid(
  p_request_id uuid,
  p_payment_method text,
  p_reference text DEFAULT NULL,
  p_proof_url text DEFAULT NULL,
  p_payment_provider text DEFAULT NULL,
  p_payment_provider_label text DEFAULT NULL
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
  v_provider text := nullif(left(lower(btrim(coalesce(p_payment_provider, ''))), 60), '');
  v_provider_label text := nullif(left(btrim(coalesce(p_payment_provider_label, '')), 80), '');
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

  IF v_proof IS NOT NULL AND v_proof !~ '^(https://|/api/media/)' THEN
    RAISE EXCEPTION 'URL de comprobante no válida';
  END IF;

  v_method_label := CASE v_method
    WHEN 'qr' THEN 'QR bancario'
    WHEN 'bank_transfer' THEN 'Transferencia o depósito bancario'
    WHEN 'digital_wallet' THEN 'Billetera digital'
    WHEN 'instant_transfer' THEN 'Pago inmediato'
    WHEN 'cash' THEN 'Efectivo / contra entrega'
    WHEN 'other' THEN 'Pago coordinado en chat'
    ELSE NULL
  END;
  IF v_method_label IS NULL THEN RAISE EXCEPTION 'Método de pago no válido'; END IF;

  IF v_provider_label IS NOT NULL THEN
    v_method_label := v_provider_label;
  END IF;

  UPDATE public.direct_purchase_requests
  SET buyer_marked_paid_at = now(),
      buyer_payment_method = v_method,
      buyer_payment_provider = v_provider,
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
    jsonb_build_object(
      'request_id', p_request_id,
      'payment_method', v_method,
      'payment_provider', v_provider,
      'payment_method_label', v_method_label,
      'reference', v_ref,
      'has_proof', v_proof IS NOT NULL
    ),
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
