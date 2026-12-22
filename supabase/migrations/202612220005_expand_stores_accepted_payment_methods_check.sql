-- Expand stores_accepted_payment_methods_check so stores can save up to 12
-- regional payment rails and international digital wallets alongside legacy codes.

ALTER TABLE public.stores
  DROP CONSTRAINT IF EXISTS stores_accepted_payment_methods_check;

ALTER TABLE public.stores
  ADD CONSTRAINT stores_accepted_payment_methods_check
  CHECK (
    cardinality(accepted_payment_methods) >= 1
    AND cardinality(accepted_payment_methods) <= 12
    AND accepted_payment_methods <@ ARRAY[
      -- Legacy & generic categories
      'cash'::text,
      'qr'::text,
      'bank_transfer'::text,
      'digital_wallet'::text,
      'instant_transfer'::text,
      -- Bolivia
      'bo_qr_simple'::text,
      'bo_bank_transfer'::text,
      'bo_yape'::text,
      'bo_tigo_money'::text,
      -- Perú
      'pe_yape'::text,
      'pe_plin'::text,
      'pe_bank_cci'::text,
      -- Chile
      'cl_bank_rut'::text,
      'cl_mach'::text,
      'cl_tenpo'::text,
      -- Argentina
      'ar_cbu_alias'::text,
      'ar_mercadopago'::text,
      'ar_modo'::text,
      -- Colombia
      'co_bre_b'::text,
      'co_nequi'::text,
      'co_daviplata'::text,
      'co_bank_transfer'::text,
      -- Ecuador
      'ec_deuna'::text,
      'ec_bank_transfer'::text,
      -- Paraguay
      'py_spi_alias'::text,
      'py_bank_transfer'::text,
      'py_wallet'::text,
      -- Uruguay
      'uy_bank_transfer'::text,
      'uy_prex'::text,
      'uy_toke'::text,
      -- Venezuela
      've_pago_movil'::text,
      've_bank_transfer'::text,
      've_zinli'::text,
      -- Brasil
      'br_pix'::text,
      'br_bank_transfer'::text,
      -- México
      'mx_spei'::text,
      'mx_dimo_codi'::text,
      'mx_mercadopago'::text,
      -- Internacionales / USD
      'intl_takenos'::text,
      'intl_wallbit'::text,
      'intl_binance_pay'::text,
      'intl_paypal'::text,
      'intl_zelle'::text,
      'intl_airtm'::text,
      'intl_meru'::text,
      'intl_wise'::text
    ]
  );
