-- Companion Pro analytics RPC providing funnel, cancellation reasons, payment methods, weekday sales, and product risk radar
CREATE OR REPLACE FUNCTION public.get_seller_pro_insights_v1(
  p_start timestamp with time zone DEFAULT NULL,
  p_end timestamp with time zone DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
WITH my_stores AS (
  SELECT id FROM public.stores WHERE owner_id = auth.uid()
),
period_orders AS (
  SELECT
    o.id,
    o.status::text AS status,
    o.paid_at,
    o.created_at,
    o.payment_provider::text AS payment_provider,
    GREATEST(COALESCE(o.subtotal, 0) - COALESCE(o.discount_amount, 0), 0)::numeric AS net_value
  FROM public.orders o
  WHERE o.store_id IN (SELECT id FROM my_stores)
    AND o.paid_at IS NOT NULL
    AND (p_start IS NULL OR o.created_at >= p_start)
    AND (p_end IS NULL OR o.created_at < p_end)
),
period_requests AS (
  SELECT
    r.id,
    r.status::text AS status,
    r.created_at,
    r.seller_confirmed_at,
    r.buyer_marked_paid_at,
    r.order_id,
    r.buyer_payment_method,
    r.cancelled_by_role,
    COALESCE(NULLIF(r.cancellation_reason_label, ''), NULLIF(r.cancellation_reason_code, ''), 'Sin motivo especificado') AS reason_label
  FROM public.direct_purchase_requests r
  WHERE r.store_id IN (SELECT id FROM my_stores)
    AND (p_start IS NULL OR r.created_at >= p_start)
    AND (p_end IS NULL OR r.created_at < p_end)
),
funnel AS (
  SELECT
    (SELECT count(*)::integer FROM period_requests) AS requests_created,
    (SELECT count(*)::integer FROM period_requests WHERE seller_confirmed_at IS NOT NULL OR order_id IS NOT NULL) AS requests_confirmed,
    (SELECT count(*)::integer FROM period_requests WHERE buyer_marked_paid_at IS NOT NULL OR order_id IS NOT NULL) AS requests_paid,
    (SELECT count(*)::integer FROM period_orders) AS orders_created,
    (SELECT count(*)::integer FROM period_orders WHERE status = 'completed') AS orders_completed
),
cancellation_reasons AS (
  SELECT
    reason_label,
    COALESCE(cancelled_by_role, 'unknown') AS role,
    count(*)::integer AS cnt
  FROM period_requests
  WHERE status = 'cancelled'
  GROUP BY reason_label, COALESCE(cancelled_by_role, 'unknown')
  ORDER BY cnt DESC, reason_label ASC
  LIMIT 6
),
payment_methods_raw AS (
  SELECT
    CASE
      WHEN buyer_payment_method IS NOT NULL THEN buyer_payment_method
      ELSE NULL
    END AS method
  FROM period_requests
  WHERE buyer_payment_method IS NOT NULL
    AND (buyer_marked_paid_at IS NOT NULL OR order_id IS NOT NULL OR status IN ('approved', 'buyer_accepted'))
),
payment_methods AS (
  SELECT
    method,
    count(*)::integer AS cnt
  FROM payment_methods_raw
  WHERE method IS NOT NULL
  GROUP BY method
  ORDER BY cnt DESC
),
weekday_sales AS (
  SELECT
    d.dow,
    COALESCE(count(po.id), 0)::integer AS cnt,
    COALESCE(sum(po.net_value), 0)::double precision AS amount
  FROM generate_series(0, 6) AS d(dow)
  LEFT JOIN period_orders po
    ON EXTRACT(DOW FROM po.created_at AT TIME ZONE 'America/La_Paz')::integer = d.dow
    AND po.status <> 'cancelled'
  GROUP BY d.dow
  ORDER BY d.dow
),
store_products AS (
  SELECT
    p.id,
    p.title,
    COALESCE(p.price, 0)::double precision AS price,
    CASE
      WHEN EXISTS (SELECT 1 FROM public.product_variants pv WHERE pv.product_id = p.id)
        THEN COALESCE((SELECT sum(COALESCE(pv.stock, 0))::integer FROM public.product_variants pv WHERE pv.product_id = p.id), 0)
      ELSE COALESCE(p.stock, 0)::integer
    END AS effective_stock
  FROM public.products p
  WHERE p.store_id IN (SELECT id FROM my_stores)
),
sold_product_ids AS (
  SELECT DISTINCT oi.product_id
  FROM public.order_items oi
  JOIN period_orders po ON po.id = oi.order_id
  WHERE oi.product_id IS NOT NULL AND po.status <> 'cancelled'
),
low_stock AS (
  SELECT id, title, effective_stock AS stock, price
  FROM store_products
  WHERE effective_stock <= 3
  ORDER BY effective_stock ASC, title ASC
  LIMIT 6
),
stale_products AS (
  SELECT
    id,
    title,
    effective_stock AS stock,
    price,
    (effective_stock * price)::double precision AS capital
  FROM store_products
  WHERE effective_stock > 0
    AND id NOT IN (SELECT product_id FROM sold_product_ids)
  ORDER BY (effective_stock * price) DESC, title ASC
  LIMIT 6
),
claimed_products AS (
  SELECT
    p.id,
    p.title,
    count(DISTINCT d.id)::integer AS claim_count
  FROM public.disputes d
  JOIN period_orders po ON po.id = d.order_id
  JOIN public.order_items oi ON oi.order_id = po.id
  JOIN public.products p ON p.id = oi.product_id
  GROUP BY p.id, p.title
  ORDER BY claim_count DESC, p.title ASC
  LIMIT 5
)
SELECT jsonb_build_object(
  'funnel', (SELECT to_jsonb(f) FROM funnel f),
  'cancellation_reasons', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('label', reason_label, 'role', role, 'count', cnt))
    FROM cancellation_reasons
  ), '[]'::jsonb),
  'payment_methods', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('method', method, 'count', cnt))
    FROM payment_methods
  ), '[]'::jsonb),
  'weekday_sales', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('dow', dow, 'count', cnt, 'amount', amount) ORDER BY dow)
    FROM weekday_sales
  ), '[]'::jsonb),
  'low_stock_products', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title, 'stock', stock, 'price', price))
    FROM low_stock
  ), '[]'::jsonb),
  'stale_products', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title, 'stock', stock, 'price', price, 'capital', capital))
    FROM stale_products
  ), '[]'::jsonb),
  'claimed_products', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title, 'claim_count', claim_count))
    FROM claimed_products
  ), '[]'::jsonb)
);
$function$;
