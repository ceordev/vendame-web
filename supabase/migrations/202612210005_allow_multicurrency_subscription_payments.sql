-- Allow multi-currency subscription payments (USD, BOB, EUR, etc.) instead of BOB-only.

ALTER TABLE public.subscription_payments
  DROP CONSTRAINT IF EXISTS subscription_payments_currency_check;

ALTER TABLE public.subscription_payments
  ADD CONSTRAINT subscription_payments_currency_check
  CHECK (currency ~ '^[A-Z]{3}$');
