-- Allow annual (12 months) subscription payments in addition to monthly (1 month).
ALTER TABLE public.subscription_payments
  DROP CONSTRAINT IF EXISTS subscription_payments_interval_months_check,
  ADD CONSTRAINT subscription_payments_interval_months_check
    CHECK (interval_months IN (1, 12));
