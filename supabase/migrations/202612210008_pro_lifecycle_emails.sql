-- Pro subscription lifecycle email queue, renewal failure / grace period scanner,
-- and pg_cron dispatchers (using Resend template IDs from Edge Function secrets).

ALTER TABLE public.seller_subscriptions
  ADD COLUMN IF NOT EXISTS renewal_failed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.pro_lifecycle_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient text NOT NULL,
  email_kind text NOT NULL CHECK (email_kind IN (
    'welcome',
    'renewal_failed_day2',
    'grace_expiring_day8',
    'grace_expired_day10',
    'canceled_by_user',
    'refund_completed',
    'refund_pending'
  )),
  dedupe_key text NOT NULL UNIQUE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pro_lifecycle_emails_dispatch_idx
  ON public.pro_lifecycle_emails (status, next_attempt_at)
  WHERE status IN ('pending', 'sending');

ALTER TABLE public.pro_lifecycle_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pro_lifecycle_emails FROM public, anon, authenticated;

-- Idempotently enqueue a Pro lifecycle email
CREATE OR REPLACE FUNCTION public.enqueue_pro_lifecycle_email(
  p_store_id uuid,
  p_user_id uuid,
  p_email_kind text,
  p_dedupe_key text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_email text;
  v_store_name text;
  v_id uuid;
BEGIN
  SELECT email INTO v_email
  FROM auth.users
  WHERE id = p_user_id
    AND deleted_at IS NULL;

  IF v_email IS NULL OR length(trim(v_email)) < 3 THEN
    RETURN NULL;
  END IF;

  SELECT name INTO v_store_name
  FROM public.stores
  WHERE id = p_store_id;

  INSERT INTO public.pro_lifecycle_emails (
    store_id,
    user_id,
    recipient,
    email_kind,
    dedupe_key,
    payload
  )
  VALUES (
    p_store_id,
    p_user_id,
    trim(v_email),
    p_email_kind,
    p_dedupe_key,
    coalesce(p_payload, '{}'::jsonb) || jsonb_build_object(
      'store_name', coalesce(nullif(trim(v_store_name), ''), 'Tu tienda')
    )
  )
  ON CONFLICT (dedupe_key) DO NOTHING
  RETURNING id INTO v_id;

  RETURN v_id;
END
$function$;

REVOKE ALL ON FUNCTION public.enqueue_pro_lifecycle_email(uuid, uuid, text, text, jsonb) FROM public, anon, authenticated;

-- Scan subscriptions for scheduled renewal failure & grace period emails:
--   1. renewal_failed_day2: 2 days after renewal failed (or period ended) while still in grace
--   2. grace_expiring_day8: 2 days before the 10-day grace period ends
--   3. grace_expired_day10: at day 10 when the grace period ends (also enforces free product limit)
CREATE OR REPLACE FUNCTION public.enqueue_pro_renewal_reminder_emails()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_rec record;
  v_enqueued integer := 0;
  v_id uuid;
  v_grace_ends timestamptz;
  v_cycle_key text;
  v_hidden integer;
BEGIN
  FOR v_rec IN
    SELECT
      s.id AS sub_id,
      s.store_id,
      s.ends_at,
      s.billing_status,
      s.renewal_failed_at,
      st.owner_id,
      st.name AS store_name,
      coalesce(p.name, 'Véndame Pro') AS plan_name
    FROM public.seller_subscriptions s
    JOIN public.stores st ON st.id = s.store_id
    LEFT JOIN public.subscription_plans p ON p.id = s.plan_id
    WHERE s.status = 'active'
      AND (s.billing_status = 'past_due' OR s.ends_at <= now())
  LOOP
    v_grace_ends := v_rec.ends_at + interval '10 days';
    v_cycle_key := to_char(v_rec.ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD');

    -- 1) 2 days after renewal failure (or expiration), before day 8
    IF coalesce(v_rec.renewal_failed_at, v_rec.ends_at) <= now() - interval '2 days'
      AND v_grace_ends > now() + interval '2 days' THEN
      v_id := public.enqueue_pro_lifecycle_email(
        v_rec.store_id,
        v_rec.owner_id,
        'renewal_failed_day2',
        'renewal_failed_day2:' || v_rec.sub_id::text || ':' || v_cycle_key,
        jsonb_build_object(
          'plan_name', v_rec.plan_name,
          'ends_at', v_rec.ends_at,
          'grace_ends_at', v_grace_ends,
          'days_left', greatest(1, ceil(extract(epoch FROM (v_grace_ends - now())) / 86400.0)::integer)
        )
      );
      IF v_id IS NOT NULL THEN v_enqueued := v_enqueued + 1; END IF;
    END IF;

    -- 2) 2 days before the 10-day grace period expires (day 8)
    IF v_rec.ends_at <= now()
      AND v_grace_ends <= now() + interval '2 days'
      AND v_grace_ends > now() THEN
      v_id := public.enqueue_pro_lifecycle_email(
        v_rec.store_id,
        v_rec.owner_id,
        'grace_expiring_day8',
        'grace_expiring_day8:' || v_rec.sub_id::text || ':' || v_cycle_key,
        jsonb_build_object(
          'plan_name', v_rec.plan_name,
          'ends_at', v_rec.ends_at,
          'grace_ends_at', v_grace_ends,
          'days_left', greatest(1, ceil(extract(epoch FROM (v_grace_ends - now())) / 86400.0)::integer)
        )
      );
      IF v_id IS NOT NULL THEN v_enqueued := v_enqueued + 1; END IF;
    END IF;

    -- 3) Day 10: grace period expired -> enforce free quota and send final cancellation email
    IF v_grace_ends <= now() THEN
      v_hidden := public.enforce_expired_pro_product_limits(v_rec.store_id);
      v_id := public.enqueue_pro_lifecycle_email(
        v_rec.store_id,
        v_rec.owner_id,
        'grace_expired_day10',
        'grace_expired_day10:' || v_rec.sub_id::text || ':' || v_cycle_key,
        jsonb_build_object(
          'plan_name', v_rec.plan_name,
          'ends_at', v_rec.ends_at,
          'grace_ends_at', v_grace_ends,
          'products_hidden', coalesce(v_hidden, 0)
        )
      );
      IF v_id IS NOT NULL THEN v_enqueued := v_enqueued + 1; END IF;
    END IF;
  END LOOP;

  RETURN v_enqueued;
END
$function$;

REVOKE ALL ON FUNCTION public.enqueue_pro_renewal_reminder_emails() FROM public, anon, authenticated;

-- Claim pending or retryable lifecycle emails
CREATE OR REPLACE FUNCTION public.claim_pro_lifecycle_emails(
  p_limit integer DEFAULT 10
)
RETURNS TABLE (
  id uuid,
  store_id uuid,
  user_id uuid,
  recipient text,
  email_kind text,
  payload jsonb,
  lease_token uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_token uuid := gen_random_uuid();
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT e.id
    FROM public.pro_lifecycle_emails e
    WHERE e.status IN ('pending', 'sending')
      AND e.next_attempt_at <= now()
      AND (e.lease_until IS NULL OR e.lease_until <= now())
      AND e.attempts < 6
    ORDER BY e.next_attempt_at ASC, e.created_at ASC
    LIMIT greatest(1, least(coalesce(p_limit, 10), 25))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.pro_lifecycle_emails e
  SET status = 'sending',
      attempts = e.attempts + 1,
      lease_token = v_token,
      lease_until = now() + interval '2 minutes'
  FROM picked
  WHERE e.id = picked.id
  RETURNING
    e.id,
    e.store_id,
    e.user_id,
    e.recipient,
    e.email_kind,
    e.payload,
    e.lease_token;
END
$function$;

REVOKE ALL ON FUNCTION public.claim_pro_lifecycle_emails(integer) FROM public, anon, authenticated;

-- Record delivery outcome
CREATE OR REPLACE FUNCTION public.record_pro_lifecycle_email(
  p_id uuid,
  p_lease_token uuid,
  p_result text,
  p_error text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_attempts integer;
BEGIN
  SELECT attempts INTO v_attempts
  FROM public.pro_lifecycle_emails
  WHERE id = p_id AND lease_token = p_lease_token;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF p_result = 'sent' THEN
    UPDATE public.pro_lifecycle_emails
    SET status = 'sent',
        sent_at = now(),
        lease_until = NULL,
        last_error = NULL
    WHERE id = p_id AND lease_token = p_lease_token;
  ELSIF p_result = 'retry' AND coalesce(v_attempts, 1) < 6 THEN
    UPDATE public.pro_lifecycle_emails
    SET status = 'pending',
        lease_until = NULL,
        next_attempt_at = now() + make_interval(mins => least(60, power(2, greatest(1, v_attempts))::integer)),
        last_error = left(coalesce(p_error, 'Temporary delivery error'), 500)
    WHERE id = p_id AND lease_token = p_lease_token;
  ELSE
    UPDATE public.pro_lifecycle_emails
    SET status = 'failed',
        lease_until = NULL,
        last_error = left(coalesce(p_error, 'Delivery failed'), 500)
    WHERE id = p_id AND lease_token = p_lease_token;
  END IF;
END
$function$;

REVOKE ALL ON FUNCTION public.record_pro_lifecycle_email(uuid, uuid, text, text) FROM public, anon, authenticated;

-- Dispatch queued Pro lifecycle emails to Edge Function via pg_net
CREATE OR REPLACE FUNCTION public.dispatch_pro_lifecycle_emails()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_url text;
  v_secret text;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.pro_lifecycle_emails
    WHERE status IN ('pending', 'sending')
      AND next_attempt_at <= now()
      AND (lease_until IS NULL OR lease_until <= now())
      AND attempts < 6
  ) THEN
    RETURN;
  END IF;

  SELECT regexp_replace(decrypted_secret, '/functions/v1/[^/?]+/?$', '/functions/v1/pro-lifecycle-email')
  INTO v_url
  FROM vault.decrypted_secrets
  WHERE name = 'push_dispatch_url'
  LIMIT 1;

  SELECT decrypted_secret
  INTO v_secret
  FROM vault.decrypted_secrets
  WHERE name = 'free_quota_email_dispatch_secret'
  LIMIT 1;

  IF v_url IS NULL
    OR v_url !~ '^https://[^/]+/functions/v1/pro-lifecycle-email$'
    OR v_secret IS NULL THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-pro-email-secret', v_secret
    ),
    timeout_milliseconds := 60000
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Pro lifecycle email dispatch deferred; queued deliveries will be retried.';
END
$function$;

REVOKE ALL ON FUNCTION public.dispatch_pro_lifecycle_emails() FROM public, anon, authenticated;

-- Register hourly scan & 5-minute retry cron jobs when pg_cron is installed
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname IN ('vendame-pro-email-scan', 'vendame-pro-email-retry');

    PERFORM cron.schedule(
      'vendame-pro-email-scan',
      '23 * * * *',
      'select public.enqueue_pro_renewal_reminder_emails(); select public.dispatch_pro_lifecycle_emails();'
    );

    PERFORM cron.schedule(
      'vendame-pro-email-retry',
      '*/5 * * * *',
      'select public.dispatch_pro_lifecycle_emails();'
    );
  END IF;
END
$$;
