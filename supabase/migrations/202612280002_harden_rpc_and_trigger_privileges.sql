-- Harden search_path and function EXECUTE privileges without touching
-- public storefront RPCs, RLS helper functions, or token-gated worker RPCs.

-- 1. Fix mutable search_path on trigger function
ALTER FUNCTION public.reset_purchase_request_payment_on_terms_change()
  SET search_path = public;

-- 2. Trigger functions are invoked internally by Postgres; clients never call them directly
REVOKE ALL ON FUNCTION public.capture_order_item_product_snapshot() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.emit_dispute_proposal_withdrawal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.emit_shipment_tracking_chat_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_product_variant_image_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_unique_identity_document() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_order_tracking_transition() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.invalidate_seller_commercial_report_on_dispute() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_purchase_request_payment_on_terms_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_product_total_sales_on_order_status() FROM PUBLIC, anon, authenticated;

-- 3. Authenticated-only user/seller/admin RPCs: revoke anon/PUBLIC, grant authenticated + service_role
DO $$
DECLARE
  fn text;
  fns text[] := ARRAY[
    'public.admin_reject_subscription_refund(uuid, text)',
    'public.admin_set_free_plan_limits(integer, integer, integer, integer)',
    'public.admin_set_plan_limits(uuid, integer, integer, text, integer, boolean, boolean, text, integer, numeric, integer, integer)',
    'public.admin_subscription_refunds(text, integer)',
    'public.apply_checkout_details_to_purchase_request(uuid, text, text, text, text, text, text, text)',
    'public.cancel_direct_purchase_request(uuid, text, text)',
    'public.check_identity_document_available(text, text, text)',
    'public.confirm_direct_purchase_request_availability(uuid)',
    'public.enforce_expired_pro_product_limits(uuid)',
    'public.get_my_store_completed_orders_count()',
    'public.get_my_store_reviews()',
    'public.get_my_subscription_overview()',
    'public.get_pro_app_download()',
    'public.get_purchase_request_payment_details(uuid)',
    'public.get_seller_pro_insights_v1(timestamp with time zone, timestamp with time zone)',
    'public.mark_direct_purchase_request_paid(uuid, text, text, text, text, text)',
    'public.open_paid_request_dispute(uuid, text)',
    'public.reply_to_review(text, uuid, text)',
    'public.save_initial_pickup_point(uuid, text, text, text, double precision, double precision, text)',
    'public.set_my_store_initial_payment_methods(text[], jsonb)',
    'public.update_my_store_payment_settings(text, text, timestamp with time zone, jsonb, text[], boolean, text[], jsonb)'
  ];
BEGIN
  FOREACH fn IN ARRAY fns LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon;', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role;', fn);
  END LOOP;
END;
$$;
