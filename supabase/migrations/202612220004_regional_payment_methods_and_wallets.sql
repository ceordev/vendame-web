-- Regional payment methods & digital wallets (Takenos, Wallbit, Yape, Pix, Bre-B, SPEI, etc.)
-- Backward-compatible with existing Bolivia QR + bank_accounts columns and mobile apps.

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS payment_methods_config jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.direct_purchase_requests
  ADD COLUMN IF NOT EXISTS preferred_payment_provider text,
  ADD COLUMN IF NOT EXISTS buyer_payment_provider text;

-- Expand allowed payment categories on direct_purchase_requests
ALTER TABLE public.direct_purchase_requests
  DROP CONSTRAINT IF EXISTS direct_purchase_requests_preferred_payment_method_check;

ALTER TABLE public.direct_purchase_requests
  ADD CONSTRAINT direct_purchase_requests_preferred_payment_method_check
  CHECK (
    preferred_payment_method IS NULL
    OR preferred_payment_method IN ('qr', 'bank_transfer', 'digital_wallet', 'instant_transfer', 'cash')
  );

ALTER TABLE public.direct_purchase_requests
  DROP CONSTRAINT IF EXISTS direct_purchase_requests_buyer_payment_method_check;

ALTER TABLE public.direct_purchase_requests
  ADD CONSTRAINT direct_purchase_requests_buyer_payment_method_check
  CHECK (
    buyer_payment_method IS NULL
    OR buyer_payment_method IN ('qr', 'bank_transfer', 'digital_wallet', 'instant_transfer', 'cash', 'other')
  );

-- Reset buyer_payment_provider too when terms_version changes
CREATE OR REPLACE FUNCTION public.reset_purchase_request_payment_on_terms_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.terms_version IS DISTINCT FROM OLD.terms_version THEN
    NEW.seller_confirmed_at := NULL;
    NEW.buyer_marked_paid_at := NULL;
    NEW.buyer_payment_method := NULL;
    NEW.buyer_payment_provider := NULL;
    NEW.buyer_payment_reference := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- Helper RPC for onboarding step 4: saves chosen country/international provider codes
-- cleanly right after onboard_seller creates the store.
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

  SELECT id INTO v_store_id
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
      v_holder := coalesce(left(btrim(coalesce(v_elem->>'holder_name', '')), 120), '');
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

GRANT EXECUTE ON FUNCTION public.set_my_store_initial_payment_methods(text[], jsonb) TO authenticated;

-- Update store payment settings RPC to accept structured regional & wallet payment configs
-- while maintaining backward compatibility with legacy QR + bank_accounts columns.
DROP FUNCTION IF EXISTS public.update_my_store_payment_settings(text, text, timestamptz, jsonb, text[], boolean, text[]);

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
      v_holder := coalesce(left(btrim(coalesce(v_elem->>'holder_name', '')), 120), '');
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

GRANT EXECUTE ON FUNCTION public.update_my_store_payment_settings(text, text, timestamptz, jsonb, text[], boolean, text[], jsonb) TO authenticated;

-- Public checkout options: expose safe payment method summaries (no raw numbers/tags/QRs!)
CREATE OR REPLACE FUNCTION public.get_store_checkout_options(p_store_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_store record;
  v_pickup_points jsonb := '[]'::jsonb;
  v_method_summaries jsonb := '[]'::jsonb;
  v_completed integer := 0;
  v_qr_active boolean := false;
  v_is_pro boolean := false;
BEGIN
  SELECT s.id, s.name, s.city, s.country_code, s.currency_code, s.shipping_scope, s.shipping_countries,
         s.business_mode, s.physical_address, s.payment_recipient_name, s.payment_recipient_verified,
         s.accepted_payment_methods, s.delivery_options, s.direct_confirmation_enabled,
         s.payment_qr_url, s.payment_qr_expires_at, s.payment_bank_accounts, s.payment_methods_config,
         s.logo_url, s.brand_primary_color, s.brand_accent_color, s.brand_emphasis_color
  INTO v_store
  FROM public.stores s
  WHERE s.id = p_store_id AND s.status = 'active';

  IF NOT FOUND THEN RAISE EXCEPTION 'Store not found'; END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.seller_subscriptions sub
    JOIN public.subscription_plans pl ON pl.id = sub.plan_id
    WHERE sub.store_id = p_store_id
      AND sub.status = 'active'
      AND sub.starts_at <= now()
      AND sub.ends_at + interval '10 days' > now()
      AND pl.active = true
  ) INTO v_is_pro;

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
  ) INTO v_pickup_points
  FROM public.store_pickup_points pp
  WHERE pp.store_id = p_store_id AND pp.is_active = true;

  IF jsonb_typeof(coalesce(v_store.payment_methods_config, '[]'::jsonb)) = 'array'
     AND jsonb_array_length(coalesce(v_store.payment_methods_config, '[]'::jsonb)) > 0 THEN
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', elem->>'id',
          'provider_code', elem->>'provider_code',
          'category', elem->>'category',
          'label', elem->>'label',
          'currency_code', coalesce(elem->>'currency_code', v_store.currency_code, 'BOB'),
          'holder_name', elem->>'holder_name',
          'has_document_id', (nullif(btrim(coalesce(elem->>'holder_document_id', '')), '') IS NOT NULL),
          'has_identifier', (nullif(btrim(coalesce(elem->>'identifier_value', '')), '') IS NOT NULL),
          'has_qr', (nullif(btrim(coalesce(elem->>'qr_url', '')), '') IS NOT NULL)
        )
      ),
      '[]'::jsonb
    ) INTO v_method_summaries
    FROM jsonb_array_elements(v_store.payment_methods_config) AS elem
    WHERE coalesce((elem->>'active')::boolean, true) = true;
  END IF;

  SELECT count(*)::integer INTO v_completed
  FROM public.orders
  WHERE store_id = p_store_id AND status = 'completed';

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
    'payment_method_summaries', v_method_summaries,
    'delivery_options', coalesce(v_store.delivery_options, ARRAY['carrier', 'local_delivery', 'pickup']::text[]),
    'direct_confirmation_enabled', (coalesce(v_store.direct_confirmation_enabled, false) AND v_completed >= 10),
    'has_qr', v_qr_active,
    'has_bank_accounts', (jsonb_typeof(coalesce(v_store.payment_bank_accounts, '[]'::jsonb)) = 'array' AND jsonb_array_length(coalesce(v_store.payment_bank_accounts, '[]'::jsonb)) > 0),
    'pickup_points', v_pickup_points,
    'logo_url', CASE WHEN v_is_pro THEN v_store.logo_url ELSE NULL END,
    'brand_primary_color', CASE WHEN v_is_pro THEN v_store.brand_primary_color ELSE NULL END,
    'brand_accent_color', CASE WHEN v_is_pro THEN v_store.brand_accent_color ELSE NULL END,
    'brand_emphasis_color', CASE WHEN v_is_pro THEN v_store.brand_emphasis_color ELSE NULL END
  );
END;
$$;

-- Apply structured checkout selections including new payment categories & provider code
DROP FUNCTION IF EXISTS public.apply_checkout_details_to_purchase_request(uuid, text, text, text, text, text, text);

CREATE OR REPLACE FUNCTION public.apply_checkout_details_to_purchase_request(
  p_request_id uuid,
  p_delivery_method text,
  p_local_delivery_mode text,
  p_delivery_city text DEFAULT NULL,
  p_delivery_address text DEFAULT NULL,
  p_delivery_notes text DEFAULT NULL,
  p_preferred_payment_method text DEFAULT 'qr',
  p_preferred_payment_provider text DEFAULT NULL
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
  v_provider text := nullif(left(lower(btrim(coalesce(p_preferred_payment_provider, ''))), 60), '');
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

  IF v_pay NOT IN ('qr', 'bank_transfer', 'digital_wallet', 'instant_transfer', 'cash') THEN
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

  UPDATE public.direct_purchase_requests
  SET delivery_method = v_delivery,
      local_delivery_mode = v_local_mode,
      delivery_city = v_city,
      delivery_address = v_addr,
      delivery_notes = v_notes,
      preferred_payment_method = v_pay,
      preferred_payment_provider = v_provider,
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

GRANT EXECUTE ON FUNCTION public.apply_checkout_details_to_purchase_request(uuid, text, text, text, text, text, text, text) TO authenticated;

-- Include full payment_methods_config in get_purchase_request_payment_details (only for participants of confirmed request)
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
    'payment_methods_config', coalesce(v_store.payment_methods_config, '[]'::jsonb),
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

-- Update mark_direct_purchase_request_paid to support digital_wallet, instant_transfer & exact provider label
DROP FUNCTION IF EXISTS public.mark_direct_purchase_request_paid(uuid, text, text, text);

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

GRANT EXECUTE ON FUNCTION public.mark_direct_purchase_request_paid(uuid, text, text, text, text, text) TO authenticated;
