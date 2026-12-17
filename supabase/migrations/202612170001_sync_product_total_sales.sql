-- Keep products.total_sales automatically synchronized with completed orders
CREATE OR REPLACE FUNCTION public.sync_product_total_sales_on_order_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.status = 'completed')
     OR (TG_OP = 'UPDATE' AND NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed') THEN
    UPDATE public.products p
    SET total_sales = COALESCE(p.total_sales, 0) + agg.qty
    FROM (
      SELECT product_id, SUM(quantity)::integer AS qty
      FROM public.order_items
      WHERE order_id = NEW.id AND product_id IS NOT NULL
      GROUP BY product_id
    ) agg
    WHERE p.id = agg.product_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'completed' AND NEW.status IS DISTINCT FROM 'completed' THEN
    UPDATE public.products p
    SET total_sales = GREATEST(0, COALESCE(p.total_sales, 0) - agg.qty)
    FROM (
      SELECT product_id, SUM(quantity)::integer AS qty
      FROM public.order_items
      WHERE order_id = NEW.id AND product_id IS NOT NULL
      GROUP BY product_id
    ) agg
    WHERE p.id = agg.product_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_product_total_sales ON public.orders;
CREATE TRIGGER trg_sync_product_total_sales
AFTER INSERT OR UPDATE OF status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.sync_product_total_sales_on_order_status();

-- Backfill products.total_sales from actual completed orders
UPDATE public.products p
SET total_sales = COALESCE(sub.qty, 0)
FROM (
  SELECT
    pr.id AS product_id,
    COALESCE(SUM(CASE WHEN o.status = 'completed' THEN oi.quantity ELSE 0 END), 0)::integer AS qty
  FROM public.products pr
  LEFT JOIN public.order_items oi ON oi.product_id = pr.id
  LEFT JOIN public.orders o ON o.id = oi.order_id
  GROUP BY pr.id
) sub
WHERE p.id = sub.product_id
  AND COALESCE(p.total_sales, 0) IS DISTINCT FROM sub.qty;
