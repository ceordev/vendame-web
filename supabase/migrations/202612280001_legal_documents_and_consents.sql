-- Versioned legal documents (V1, V2, V3...) and immutable append-only user consent log.
-- Enables automatic re-acceptance prompts whenever a new legal version is published.

CREATE TABLE IF NOT EXISTS public.legal_document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_slug text NOT NULL CHECK (
    document_slug IN ('terminos', 'compradores', 'vendedores', 'privacidad', 'pro')
  ),
  version_code text NOT NULL,
  version_label text NOT NULL,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  content_sha256 text NOT NULL DEFAULT '',
  requires_reacceptance boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT false,
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_slug, version_code)
);

CREATE UNIQUE INDEX IF NOT EXISTS legal_document_versions_one_active_idx
  ON public.legal_document_versions (document_slug)
  WHERE is_active = true;

ALTER TABLE public.legal_document_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legal_document_versions FROM public, anon, authenticated;
GRANT SELECT ON public.legal_document_versions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.legal_document_versions TO service_role;

DROP POLICY IF EXISTS legal_document_versions_public_read ON public.legal_document_versions;
CREATE POLICY legal_document_versions_public_read
  ON public.legal_document_versions
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE TABLE IF NOT EXISTS public.legal_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  store_id uuid REFERENCES public.stores(id) ON DELETE SET NULL,
  consent_type text NOT NULL CHECK (
    consent_type IN ('signup', 'seller_onboarding', 'pro_subscription', 'terms_update')
  ),
  documents text[] NOT NULL CHECK (cardinality(documents) > 0),
  legal_version text NOT NULL,
  version_label text NOT NULL DEFAULT '',
  document_hashes jsonb NOT NULL DEFAULT '{}'::jsonb,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ip_address text,
  user_agent text,
  channel text NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'ios', 'android')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS legal_consents_user_accepted_idx
  ON public.legal_consents (user_id, accepted_at DESC);

CREATE INDEX IF NOT EXISTS legal_consents_user_version_idx
  ON public.legal_consents (user_id, legal_version);

CREATE INDEX IF NOT EXISTS legal_consents_store_accepted_idx
  ON public.legal_consents (store_id, accepted_at DESC);

ALTER TABLE public.legal_consents ENABLE ROW LEVEL SECURITY;
-- Append-only: authenticated users can only read their own consent records.
-- Inserts are only allowed via record_legal_consent() (SECURITY DEFINER).
REVOKE ALL ON public.legal_consents FROM public, anon, authenticated;
GRANT SELECT ON public.legal_consents TO authenticated;
GRANT SELECT, INSERT ON public.legal_consents TO service_role;

DROP POLICY IF EXISTS legal_consents_owner_read ON public.legal_consents;
CREATE POLICY legal_consents_owner_read
  ON public.legal_consents
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Seed historical V1 (inactive) and current V2 (active) versions.
INSERT INTO public.legal_document_versions (
  document_slug,
  version_code,
  version_label,
  title,
  summary,
  content_sha256,
  requires_reacceptance,
  is_active,
  published_at
) VALUES
  (
    'terminos',
    '2026-12-08.2',
    'V1',
    'Términos de uso de Vendame',
    'Versión inicial de términos generales del marketplace.',
    '',
    false,
    false,
    '2026-12-08T00:00:00Z'::timestamptz
  ),
  (
    'compradores',
    '2026-12-08.2',
    'V1',
    'Términos para compradores de Vendame',
    'Versión inicial de términos para compradores.',
    '',
    false,
    false,
    '2026-12-08T00:00:00Z'::timestamptz
  ),
  (
    'vendedores',
    '2026-12-08.2',
    'V1',
    'Términos para vendedores de Vendame',
    'Versión inicial de términos para vendedores.',
    '',
    false,
    false,
    '2026-12-08T00:00:00Z'::timestamptz
  ),
  (
    'privacidad',
    '2026-12-08.2',
    'V1',
    'Política de privacidad de Vendame',
    'Versión inicial de la política de privacidad.',
    '',
    false,
    false,
    '2026-12-08T00:00:00Z'::timestamptz
  ),
  (
    'terminos',
    '2026-12-28.1',
    'V2',
    'Términos de uso de Vendame',
    'Incorpora mayoría de edad (18+), rol de intermediario, descargo de verificabilidad (X/10), procedimiento DMCA, limitación de responsabilidad, indemnidad del vendedor, ley de Nuevo México y registro versionado de aceptaciones.',
    'a8cdc0e72e47dcb1b0e88a74315aeb0aec90d7a3c0673df24d0f5ca487c92255',
    true,
    true,
    '2026-12-28T00:00:00Z'::timestamptz
  ),
  (
    'compradores',
    '2026-12-28.1',
    'V2',
    'Términos para compradores de Vendame',
    'Refuerza el requisito de mayoría de edad (18+), alcance informativo de la verificación documental/score y naturaleza directa de los pagos.',
    'a8cdc0e72e47dcb1b0e88a74315aeb0aec90d7a3c0673df24d0f5ca487c92255',
    true,
    true,
    '2026-12-28T00:00:00Z'::timestamptz
  ),
  (
    'vendedores',
    '2026-12-28.1',
    'V2',
    'Términos para vendedores de Vendame',
    'Añade responsabilidad fiscal y cambiaria por métodos de cobro configurados, cláusula de indemnidad y facultad de moderación/suspensión.',
    'a8cdc0e72e47dcb1b0e88a74315aeb0aec90d7a3c0673df24d0f5ca487c92255',
    true,
    true,
    '2026-12-28T00:00:00Z'::timestamptz
  ),
  (
    'privacidad',
    '2026-12-28.1',
    'V2',
    'Política de privacidad de Vendame',
    'Declara todos los subprocesadores (Supabase, Cloudflare, Stripe/MoR, Mesa de Pagos, Resend, Firebase Cloud Messaging, OpenStreetMap) y el registro inmutable de consentimientos legales.',
    '50f751ee0f71d6cd8209827d696dc353c0bffd0f89bad63bde97b65beb7e3b9c',
    true,
    true,
    '2026-12-28T00:00:00Z'::timestamptz
  ),
  (
    'pro',
    '2026-12-28.1',
    'V2',
    'Condiciones de Véndame Pro y reembolsos',
    'Regula suscripciones en USD, renovación automática, procesamiento con Stripe Managed Payments (MoR), periodo de gracia de 10 días y política híbrida de reembolsos.',
    'ad44c71956d489b78d0b504845875fb2fb1270997be04a47392f4ce64a6e0f57',
    true,
    true,
    '2026-12-28T00:00:00Z'::timestamptz
  )
ON CONFLICT (document_slug, version_code) DO NOTHING;

-- Returns whether the current authenticated user has pending legal versions to accept.
CREATE OR REPLACE FUNCTION public.get_my_legal_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_has_store boolean := false;
  v_has_subscription boolean := false;
  v_required text[] := ARRAY['terminos', 'compradores', 'privacidad'];
  v_pending jsonb := '[]'::jsonb;
  v_accepted jsonb := '[]'::jsonb;
  v_latest_version text := null;
  v_latest_label text := null;
  v_summary text := '';
  v_doc record;
  v_is_accepted boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.stores WHERE owner_id = v_uid
  ) INTO v_has_store;

  IF v_has_store THEN
    v_required := array_append(v_required, 'vendedores');

    SELECT EXISTS (
      SELECT 1
      FROM public.seller_subscriptions ss
      JOIN public.stores s ON s.id = ss.store_id
      WHERE s.owner_id = v_uid
    ) INTO v_has_subscription;

    IF v_has_subscription THEN
      v_required := array_append(v_required, 'pro');
    END IF;
  END IF;

  FOR v_doc IN
    SELECT *
    FROM public.legal_document_versions
    WHERE is_active = true
      AND requires_reacceptance = true
      AND document_slug = ANY(v_required)
    ORDER BY array_position(v_required, document_slug)
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM public.legal_consents c
      WHERE c.user_id = v_uid
        AND c.legal_version = v_doc.version_code
        AND v_doc.document_slug = ANY(c.documents)
    ) INTO v_is_accepted;

    IF v_is_accepted THEN
      v_accepted := v_accepted || to_jsonb(v_doc.document_slug);
    ELSE
      v_pending := v_pending || jsonb_build_object(
        'slug', v_doc.document_slug,
        'title', v_doc.title,
        'version_code', v_doc.version_code,
        'version_label', v_doc.version_label,
        'summary', v_doc.summary,
        'published_at', v_doc.published_at
      );
      IF v_latest_version IS NULL THEN
        v_latest_version := v_doc.version_code;
        v_latest_label := v_doc.version_label;
        v_summary := v_doc.summary;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'requires_acceptance', jsonb_array_length(v_pending) > 0,
    'latest_version', v_latest_version,
    'latest_label', v_latest_label,
    'summary', v_summary,
    'pending_documents', v_pending,
    'accepted_documents', v_accepted
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_legal_status() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_legal_status() TO authenticated;

-- Appends an immutable consent record stamped by the server clock.
CREATE OR REPLACE FUNCTION public.record_legal_consent(
  p_consent_type text,
  p_documents text[],
  p_legal_version text DEFAULT NULL,
  p_store_id uuid DEFAULT NULL,
  p_ip_address text DEFAULT NULL,
  p_user_agent text DEFAULT NULL,
  p_channel text DEFAULT 'web',
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_allowed_docs text[] := ARRAY['terminos', 'compradores', 'vendedores', 'privacidad', 'pro'];
  v_docs text[];
  v_channel text := coalesce(nullif(trim(p_channel), ''), 'web');
  v_version text := nullif(trim(coalesce(p_legal_version, '')), '');
  v_label text := '';
  v_hashes jsonb := '{}'::jsonb;
  v_store_ok boolean;
  v_row public.legal_consents;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.';
  END IF;

  IF p_consent_type NOT IN ('signup', 'seller_onboarding', 'pro_subscription', 'terms_update') THEN
    RAISE EXCEPTION 'Tipo de consentimiento no válido.';
  END IF;

  IF v_channel NOT IN ('web', 'ios', 'android') THEN
    RAISE EXCEPTION 'Canal no válido.';
  END IF;

  SELECT array_agg(DISTINCT d)
  INTO v_docs
  FROM unnest(coalesce(p_documents, ARRAY[]::text[])) AS d
  WHERE d = ANY(v_allowed_docs);

  IF v_docs IS NULL OR cardinality(v_docs) = 0 THEN
    RAISE EXCEPTION 'Debes indicar al menos un documento legal válido.';
  END IF;

  IF p_store_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.stores
      WHERE id = p_store_id AND owner_id = v_uid
    ) INTO v_store_ok;
    IF NOT v_store_ok THEN
      RAISE EXCEPTION 'No tienes permiso sobre la tienda indicada.';
    END IF;
  END IF;

  -- Resolve active version, label, and SHA-256 document hashes from the version registry.
  IF v_version IS NULL THEN
    SELECT version_code, version_label
    INTO v_version, v_label
    FROM public.legal_document_versions
    WHERE is_active = true
      AND document_slug = ANY(v_docs)
    ORDER BY published_at DESC
    LIMIT 1;
  ELSE
    SELECT version_label
    INTO v_label
    FROM public.legal_document_versions
    WHERE version_code = v_version
      AND document_slug = ANY(v_docs)
    ORDER BY is_active DESC, published_at DESC
    LIMIT 1;
  END IF;

  v_version := coalesce(v_version, '2026-12-28.1');
  v_label := coalesce(v_label, '');

  SELECT coalesce(jsonb_object_agg(document_slug, content_sha256), '{}'::jsonb)
  INTO v_hashes
  FROM public.legal_document_versions
  WHERE document_slug = ANY(v_docs)
    AND (version_code = v_version OR is_active = true);

  INSERT INTO public.legal_consents (
    user_id,
    store_id,
    consent_type,
    documents,
    legal_version,
    version_label,
    document_hashes,
    accepted_at,
    ip_address,
    user_agent,
    channel,
    metadata
  ) VALUES (
    v_uid,
    p_store_id,
    p_consent_type,
    v_docs,
    v_version,
    v_label,
    coalesce(v_hashes, '{}'::jsonb),
    now(),
    left(nullif(trim(coalesce(p_ip_address, '')), ''), 64),
    left(nullif(trim(coalesce(p_user_agent, '')), ''), 512),
    v_channel,
    coalesce(p_metadata, '{}'::jsonb)
  )
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$function$;

REVOKE ALL ON FUNCTION public.record_legal_consent(text, text[], text, uuid, text, text, text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_legal_consent(text, text[], text, uuid, text, text, text, jsonb) TO authenticated;

-- Admin / service_role RPC to publish V3, V4, etc. and trigger re-acceptance automatically.
CREATE OR REPLACE FUNCTION public.publish_legal_version(
  p_document_slug text,
  p_version_code text,
  p_version_label text,
  p_title text,
  p_summary text,
  p_content_sha256 text DEFAULT '',
  p_requires_reacceptance boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_row public.legal_document_versions;
BEGIN
  IF p_document_slug NOT IN ('terminos', 'compradores', 'vendedores', 'privacidad', 'pro') THEN
    RAISE EXCEPTION 'Documento legal no válido.';
  END IF;

  IF nullif(trim(coalesce(p_version_code, '')), '') IS NULL THEN
    RAISE EXCEPTION 'El código de versión es obligatorio.';
  END IF;

  UPDATE public.legal_document_versions
  SET is_active = false
  WHERE document_slug = p_document_slug
    AND is_active = true;

  INSERT INTO public.legal_document_versions (
    document_slug,
    version_code,
    version_label,
    title,
    summary,
    content_sha256,
    requires_reacceptance,
    is_active,
    published_at
  ) VALUES (
    p_document_slug,
    trim(p_version_code),
    coalesce(nullif(trim(coalesce(p_version_label, '')), ''), trim(p_version_code)),
    trim(p_title),
    coalesce(p_summary, ''),
    coalesce(p_content_sha256, ''),
    coalesce(p_requires_reacceptance, true),
    true,
    now()
  )
  ON CONFLICT (document_slug, version_code) DO UPDATE SET
    version_label = EXCLUDED.version_label,
    title = EXCLUDED.title,
    summary = EXCLUDED.summary,
    content_sha256 = EXCLUDED.content_sha256,
    requires_reacceptance = EXCLUDED.requires_reacceptance,
    is_active = true,
    published_at = now()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$function$;

REVOKE ALL ON FUNCTION public.publish_legal_version(text, text, text, text, text, text, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_legal_version(text, text, text, text, text, text, boolean) TO service_role;
