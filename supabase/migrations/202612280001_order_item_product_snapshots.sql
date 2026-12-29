-- Freeze product title, description, condition, and primary image at purchase
-- time on public.order_items so post-sale edits or deletions cannot alter what
-- was offered when the buyer placed the order.
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS product_title_snapshot text,
  ADD COLUMN IF NOT EXISTS product_description_snapshot text,
  ADD COLUMN IF NOT EXISTS product_condition_snapshot text,
  ADD COLUMN IF NOT EXISTS product_image_url_snapshot text;

CREATE OR REPLACE FUNCTION public.capture_order_item_product_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_prod record;
  v_img text;
BEGIN
  IF NEW.product_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.title, p.description, p.condition::text AS condition
  INTO v_prod
  FROM public.products p
  WHERE p.id = NEW.product_id;

  IF FOUND THEN
    IF NEW.product_title_snapshot IS NULL THEN
      NEW.product_title_snapshot := v_prod.title;
    END IF;
    IF NEW.product_description_snapshot IS NULL THEN
      NEW.product_description_snapshot := v_prod.description;
    END IF;
    IF NEW.product_condition_snapshot IS NULL THEN
      NEW.product_condition_snapshot := v_prod.condition;
    END IF;
  END IF;

  IF NEW.product_image_url_snapshot IS NULL THEN
    IF NEW.variant_id IS NOT NULL THEN
      SELECT coalesce(
        nullif(btrim(pv.image_url), ''),
        nullif(btrim(pv.image_urls[1]), '')
      )
      INTO v_img
      FROM public.product_variants pv
      WHERE pv.id = NEW.variant_id;
    END IF;

    IF v_img IS NULL THEN
      SELECT pi.url
      INTO v_img
      FROM public.product_images pi
      WHERE pi.product_id = NEW.product_id
      ORDER BY pi.is_primary DESC NULLS LAST, pi.position ASC NULLS LAST, pi.created_at ASC
      LIMIT 1;
    END IF;

    NEW.product_image_url_snapshot := v_img;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_capture_order_item_product_snapshot ON public.order_items;
CREATE TRIGGER trg_capture_order_item_product_snapshot
BEFORE INSERT ON public.order_items
FOR EACH ROW
EXECUTE FUNCTION public.capture_order_item_product_snapshot();

UPDATE public.order_items oi
SET
  product_title_snapshot = coalesce(oi.product_title_snapshot, p.title),
  product_description_snapshot = coalesce(oi.product_description_snapshot, p.description),
  product_condition_snapshot = coalesce(oi.product_condition_snapshot, p.condition::text),
  product_image_url_snapshot = coalesce(
    oi.product_image_url_snapshot,
    (
      SELECT coalesce(nullif(btrim(pv.image_url), ''), nullif(btrim(pv.image_urls[1]), ''))
      FROM public.product_variants pv
      WHERE pv.id = oi.variant_id
    ),
    (
      SELECT pi.url
      FROM public.product_images pi
      WHERE pi.product_id = oi.product_id
      ORDER BY pi.is_primary DESC NULLS LAST, pi.position ASC NULLS LAST, pi.created_at ASC
      LIMIT 1
    )
  )
FROM public.products p
WHERE p.id = oi.product_id
  AND (
    oi.product_title_snapshot IS NULL
    OR oi.product_description_snapshot IS NULL
    OR oi.product_condition_snapshot IS NULL
    OR oi.product_image_url_snapshot IS NULL
  );
