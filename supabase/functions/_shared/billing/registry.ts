import {
  getStripeConfigFromEnv,
  StripeBillingProvider,
} from "./adapters/stripe.ts";
import type { BillingProvider } from "./types.ts";

export function getBillingProviderById(
  providerId: string,
  envGet: (key: string) => string | undefined = (k) => Deno.env.get(k),
): BillingProvider | null {
  const normalized = providerId.trim().toLowerCase();

  if (normalized === "stripe") {
    const config = getStripeConfigFromEnv(envGet);
    return config ? new StripeBillingProvider(config) : null;
  }

  // Future providers (e.g., creem, paddle, lemonsqueezy, mercadopago) plug in here:
  // if (normalized === "paddle") return ...

  return null;
}

export function getActiveBillingProvider(
  envGet: (key: string) => string | undefined = (k) => Deno.env.get(k),
): BillingProvider | null {
  const configured = (envGet("BILLING_PROVIDER") ?? "stripe").trim();
  return getBillingProviderById(configured, envGet);
}
