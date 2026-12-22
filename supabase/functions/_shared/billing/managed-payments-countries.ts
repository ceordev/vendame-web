// Countries where Stripe Managed Payments (Merchant of Record) handles
// indirect tax compliance (sales tax, VAT, GST) for cross-border/domestic
// digital product sales, per Stripe official documentation.

export type ManagedPaymentsMode = "off" | "all" | "countries";

export const STRIPE_MANAGED_PAYMENTS_TAX_COUNTRIES = new Set<string>([
  // North America
  "CA",
  "US",
  // Latin America & Caribbean (tax-covered by Managed Payments)
  "BB",
  "BM",
  "KY",
  "MX",
  "VG",
  // European Union
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
  // Rest of Europe
  "AL",
  "BY",
  "CH",
  "GB",
  "GI",
  "IS",
  "LI",
  "MD",
  "NO",
  "RS",
  "UA",
  // Asia Pacific
  "AM",
  "AU",
  "AZ",
  "BN",
  "GE",
  "HK",
  "ID",
  "IL",
  "IN",
  "JP",
  "KG",
  "KR",
  "KW",
  "KZ",
  "LA",
  "MO",
  "MY",
  "NP",
  "NZ",
  "PH",
  "QA",
  "SA",
  "SG",
  "TH",
  "TJ",
  "TR",
  "TW",
  "VN",
  // Africa
  "CM",
  "EG",
  "GH",
  "KE",
  "NG",
  "UG",
  "ZA",
  "ZM",
  "ZW",
]);

export function parseManagedPaymentsMode(raw?: string | null): ManagedPaymentsMode {
  const normalized = (raw ?? "countries").trim().toLowerCase();
  if (normalized === "off" || normalized === "false" || normalized === "0") {
    return "off";
  }
  if (normalized === "all" || normalized === "true" || normalized === "1") {
    return "all";
  }
  return "countries";
}

export function parseCountryAllowlist(raw?: string | null): Set<string> | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const items = trimmed
    .split(",")
    .map((code) => code.trim().toUpperCase())
    .filter((code) => /^[A-Z]{2}$/.test(code));
  return items.length > 0 ? new Set(items) : null;
}

export function normalizeCountryCode(raw?: string | null): string | null {
  const iso = (raw ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(iso) || iso === "XX" || iso === "T1") return null;
  return iso;
}

export function shouldUseManagedPayments(
  mode: ManagedPaymentsMode,
  customerCountry?: string | null | Array<string | null | undefined>,
  customCountries?: Set<string> | null,
): boolean {
  if (mode === "off") return false;
  if (mode === "all") return true;
  const candidates = Array.isArray(customerCountry)
    ? customerCountry
    : [customerCountry];
  const allowlist = customCountries ?? STRIPE_MANAGED_PAYMENTS_TAX_COUNTRIES;
  for (const candidate of candidates) {
    const iso = normalizeCountryCode(candidate);
    if (iso && allowlist.has(iso)) return true;
  }
  return false;
}
