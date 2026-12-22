import { andeanCountries, type Store } from "./types";

export type DeliveryTarget = {
  countryCode: string;
  city: string;
};

function normalizeText(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function citiesMatch(storeCity: string, targetCity: string): boolean {
  if (!targetCity || targetCity === "Todas las ciudades") return true;
  const a = normalizeText(storeCity);
  const b = normalizeText(targetCity);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return true;
  return false;
}

export function countryNameByCode(code: string): string {
  const upper = code.toUpperCase();
  const known = andeanCountries.find((c) => c.code === upper)?.name;
  if (known) return known;
  try {
    if (typeof Intl !== "undefined" && "DisplayNames" in Intl) {
      const dn = new Intl.DisplayNames(["es"], { type: "region" });
      return dn.of(upper) || upper;
    }
  } catch {
    /* ignore */
  }
  return upper;
}

export function countryCurrencyCode(countryCode: string): string {
  const upper = countryCode.toUpperCase();
  if (upper === "PE") return "PEN";
  if (upper === "CL") return "CLP";
  if (upper === "AR") return "ARS";
  if (upper === "CO") return "COP";
  if (upper === "PY") return "PYG";
  if (upper === "UY") return "UYU";
  if (upper === "BR") return "BRL";
  if (upper === "MX") return "MXN";
  if (upper === "EC" || upper === "VE") return "USD";
  return "BOB";
}

export function describeStoreCoverage(store: Store): string {
  const originCountry = countryNameByCode(store.countryCode || "BO");
  const scope = store.shippingScope || "national";
  if (scope === "local") {
    return store.city
      ? `Solo entregas en ${store.city}, ${originCountry}`
      : `Solo entregas locales en ${originCountry}`;
  }
  if (scope === "international") {
    const list = [
      ...new Set([
        (store.countryCode || "BO").toUpperCase(),
        ...(store.shippingCountries || []).map((c) => c.toUpperCase()),
      ]),
    ].map(countryNameByCode);
    return `Envíos a ${list.join(", ")}`;
  }
  return `Envíos en todo ${originCountry}`;
}

export function evaluateShippingCoverage(
  store: Store,
  delivery: DeliveryTarget,
  productAllowsNational = true,
): { covered: boolean; summary: string; targetLabel: string } {
  const storeCountry = (store.countryCode || "BO").toUpperCase();
  const targetCountry = (delivery.countryCode || "BO").toUpperCase();
  const scope = store.shippingScope || "national";
  const targetCountryName = countryNameByCode(targetCountry);
  const targetLabel =
    delivery.city && delivery.city !== "Todas las ciudades"
      ? `${delivery.city}, ${targetCountryName}`
      : targetCountryName;

  const summary = !productAllowsNational
    ? `Este producto solo ofrece entrega local en ${store.city || targetCountryName}`
    : describeStoreCoverage(store);

  if (!productAllowsNational) {
    const covered =
      storeCountry === targetCountry &&
      citiesMatch(store.city, delivery.city);
    return { covered, summary, targetLabel };
  }

  if (scope === "local") {
    const covered =
      storeCountry === targetCountry &&
      citiesMatch(store.city, delivery.city);
    return { covered, summary, targetLabel };
  }

  if (scope === "international") {
    const allowed = new Set([
      storeCountry,
      ...(store.shippingCountries || []).map((c) => c.toUpperCase()),
    ]);
    return {
      covered: allowed.has(targetCountry),
      summary,
      targetLabel,
    };
  }

  // national
  return {
    covered: storeCountry === targetCountry,
    summary,
    targetLabel,
  };
}
