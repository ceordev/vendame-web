-- Allow distinct national shipping modes (`carrier_home` and `carrier_agency`)
-- alongside legacy `carrier` in stores.delivery_options when updating payment settings.
CREATE OR REPLACE FUNCTION public.update_my_store_payment_settings(
  p_qr_url text DEFAULT NULL::text,
  p_qr_bank_name text DEFAULT NULL::text,
  p_qr_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_bank_accounts jsonb DEFAULT '[]'::jsonb,
  p_accepted_methods text[] DEFAULT NULL::text[],
  p_direct_confirmation boolean DEFAULT NULL::boolean,
  p_delivery_options text[] DEFAULT NULL::text[],
  p_payment_methods_config jsonb DEFAULT NULL::jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
      v_curr := upper(coalesce(nullif(btrim(coalesce(v_elem->>'currency_code', '')), ''), 'BOB'));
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
    WHERE d IN ('carrier', 'carrier_home', 'carrier_agency', 'local_delivery', 'store_pickup', 'pickup');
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
$function$;
