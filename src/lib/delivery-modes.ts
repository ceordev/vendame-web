export type StoreDeliveryOptionCode =
  | "local_delivery"
  | "store_pickup"
  | "pickup"
  | "carrier_home"
  | "carrier_agency";

export type CountryCarrierCopy = {
  homeLabel: string;
  homeHint: string;
  homeAddressLabel: string;
  homeAddressPlaceholder: string;
  agencyLabel: string;
  agencyHint: string;
  agencyAddressLabel: string;
  agencyAddressPlaceholder: string;
  agencyNotice: string;
  agencyRequiresAddress?: boolean;
};

const CARRIER_BY_COUNTRY: Record<string, CountryCarrierCopy> = {
  BO: {
    homeLabel: "Courier nacional a domicilio",
    homeHint: "Envío interdepartamental puerta a puerta a su dirección",
    homeAddressLabel: "Dirección exacta de entrega (domicilio u oficina)",
    homeAddressPlaceholder:
      "Ej. Av. Banzer km 4, Condominio Norte, Casa 12 (Santa Cruz)",
    agencyLabel: "Encomienda a terminal / agencia",
    agencyHint: "Retiro en terminal de buses, flota, courier o aeropuerto",
    agencyAddressLabel: "Terminal, flota, agencia o aeropuerto de retiro",
    agencyAddressPlaceholder:
      "Ej. Terminal Bimodal (flota Trans Copacabana) o carga aérea aeropuerto",
    agencyNotice:
      "Este envío se despacha por encomienda para retiro en terminal, agencia o aeropuerto de tu ciudad (no llega a domicilio). La tienda te confirmará la empresa y el punto de retiro al despachar.",
    agencyRequiresAddress: false,
  },
  PE: {
    homeLabel: "Courier nacional a domicilio",
    homeHint: "Envío nacional puerta a puerta",
    homeAddressLabel: "Dirección exacta de entrega (domicilio u oficina)",
    homeAddressPlaceholder:
      "Ej. Av. Larco 450, Depto. 302, Miraflores (Lima)",
    agencyLabel: "Envío a agencia / terminal",
    agencyHint: "Retiro en agencia Shalom, Olva, Marvisur o terminal",
    agencyAddressLabel: "Agencia o terminal de retiro preferida",
    agencyAddressPlaceholder:
      "Ej. Agencia Shalom Av. México o sucursal Olva Courier",
    agencyNotice:
      "Este envío se despacha para retiro en agencia o terminal (no llega a domicilio). Indica la agencia más cercana para recoger tu paquete.",
  },
  MX: {
    homeLabel: "Paquetería nacional a domicilio",
    homeHint: "Envío nacional puerta a puerta",
    homeAddressLabel: "Dirección completa de entrega (calle, número, colonia, CP)",
    homeAddressPlaceholder:
      "Ej. Calle Durango 215 Int. 4, Col. Roma Norte, CP 06700",
    agencyLabel: "Envío ocurre / sucursal",
    agencyHint: "Retiro en sucursal Estafeta, FedEx, DHL o Paquetexpress",
    agencyAddressLabel: "Sucursal de paquetería (ocurre) para retiro",
    agencyAddressPlaceholder:
      "Ej. Sucursal Estafeta Insurgentes Sur o DHL Ocurre Centro",
    agencyNotice:
      "Este envío se despacha en modalidad ocurre para retiro en sucursal de paquetería (no llega a domicilio). Indica la sucursal de tu preferencia.",
  },
  AR: {
    homeLabel: "Envío nacional a domicilio",
    homeHint: "Correo o transporte puerta a puerta",
    homeAddressLabel: "Dirección exacta de entrega (calle, altura, piso/depto, CP)",
    homeAddressPlaceholder:
      "Ej. Av. Santa Fe 1850, Piso 3B, CABA (CP 1123)",
    agencyLabel: "Retiro en sucursal / terminal",
    agencyHint: "Sucursal Andreani, Correo Argentino, OCA o terminal de micros",
    agencyAddressLabel: "Sucursal de correo o terminal de retiro",
    agencyAddressPlaceholder:
      "Ej. Sucursal Correo Argentino Centro o Terminal de Retiro",
    agencyNotice:
      "Este envío se despacha para retiro en sucursal de correo o terminal de micros (no llega a domicilio). Indica dónde prefieres retirarlo.",
  },
  CL: {
    homeLabel: "Despacho nacional a domicilio",
    homeHint: "Courier nacional puerta a puerta",
    homeAddressLabel: "Dirección exacta de entrega (calle, número, comuna)",
    homeAddressPlaceholder:
      "Ej. Av. Providencia 1420, Depto. 504, Providencia",
    agencyLabel: "Retiro en sucursal de transporte",
    agencyHint: "Sucursal Starken, Chilexpress o Blue Express",
    agencyAddressLabel: "Sucursal de retiro preferida",
    agencyAddressPlaceholder:
      "Ej. Sucursal Starken Viña del Mar o Chilexpress Plaza de Armas",
    agencyNotice:
      "Este envío se despacha para retiro en sucursal de transporte (no llega a domicilio). Indica la sucursal donde recogerás tu pedido.",
  },
  CO: {
    homeLabel: "Mensajería nacional a domicilio",
    homeHint: "Envío nacional puerta a puerta",
    homeAddressLabel: "Dirección exacta de entrega (barrio, dirección, apto)",
    homeAddressPlaceholder:
      "Ej. Cra 15 #85-30, Apto 402, Barrio Chico (Bogotá)",
    agencyLabel: "Retiro en oficina / transportadora",
    agencyHint: "Oficina Servientrega, Inter Rapidísimo, Coordinadora o terminal",
    agencyAddressLabel: "Oficina de transportadora o terminal de retiro",
    agencyAddressPlaceholder:
      "Ej. Oficina Servientrega Poblado o Inter Rapidísimo Centro",
    agencyNotice:
      "Este envío se despacha para retiro en oficina de transportadora o terminal (no llega a domicilio). Indica la oficina donde prefieres recogerlo.",
  },
  EC: {
    homeLabel: "Courier nacional a domicilio",
    homeHint: "Envío nacional puerta a puerta",
    homeAddressLabel: "Dirección exacta de entrega (calles y referencia)",
    homeAddressPlaceholder:
      "Ej. Av. Amazonas N34-120 y República, Edif. Sol, Piso 2",
    agencyLabel: "Retiro en agencia / terminal",
    agencyHint: "Agencia Servientrega, Tramaco o cooperativa de transporte",
    agencyAddressLabel: "Agencia o cooperativa de retiro",
    agencyAddressPlaceholder:
      "Ej. Agencia Servientrega Norte o Terminal Terrestre Quitumbe",
    agencyNotice:
      "Este envío se despacha para retiro en agencia o terminal (no llega a domicilio). Indica la oficina o terminal donde recogerás tu pedido.",
  },
  PY: {
    homeLabel: "Courier nacional a domicilio",
    homeHint: "Envío nacional puerta a puerta",
    homeAddressLabel: "Dirección exacta de entrega y referencia",
    homeAddressPlaceholder:
      "Ej. Av. Mariscal López 1240 c/ Perú, Asunción",
    agencyLabel: "Encomienda a agencia / terminal",
    agencyHint: "Agencia de encomiendas o terminal de ómnibus",
    agencyAddressLabel: "Agencia o terminal de retiro",
    agencyAddressPlaceholder:
      "Ej. Terminal de Ómnibus de Asunción o agencia Encarnación",
    agencyNotice:
      "Este envío se despacha como encomienda para retiro en agencia o terminal (no llega a domicilio). Indica el punto de retiro preferido.",
  },
  UY: {
    homeLabel: "Envío nacional a domicilio",
    homeHint: "Agencia o correo puerta a puerta",
    homeAddressLabel: "Dirección exacta de entrega (calle, puerta, apto)",
    homeAddressPlaceholder:
      "Ej. Av. 18 de Julio 1420, Apto 301, Montevideo",
    agencyLabel: "Retiro en agencia",
    agencyHint: "Agencia DAC, Mirtrans, Correo Uruguayo o Tres Cruces",
    agencyAddressLabel: "Agencia o terminal de retiro",
    agencyAddressPlaceholder:
      "Ej. Agencia DAC Tres Cruces o sucursal Mirtrans Centro",
    agencyNotice:
      "Este envío se despacha para retiro en agencia (no llega a domicilio). Indica la agencia o terminal donde prefieres retirarlo.",
  },
  BR: {
    homeLabel: "Envio nacional a domicilio",
    homeHint: "Correios o transportadora puerta a puerta",
    homeAddressLabel: "Dirección exacta de entrega (rua, número, bairro, CEP)",
    homeAddressPlaceholder:
      "Ej. Av. Paulista 1500, Apto 82, Bela Vista, CEP 01310-100",
    agencyLabel: "Retiro en agencia / transportadora",
    agencyHint: "Agencia Correios, Jadlog o punto de retiro",
    agencyAddressLabel: "Agencia o punto de retiro",
    agencyAddressPlaceholder:
      "Ej. Agência Correios Pinheiros o punto Jadlog Pickup",
    agencyNotice:
      "Este envío se despacha para retiro en agencia o punto de recogida (no llega a domicilio). Indica la agencia donde retirarás tu pedido.",
  },
  VE: {
    homeLabel: "Envío nacional a domicilio",
    homeHint: "Courier nacional puerta a puerta",
    homeAddressLabel: "Dirección exacta de entrega (urbanización, calle, casa/apto)",
    homeAddressPlaceholder:
      "Ej. Urb. Altamira, Av. San Juan Bosco, Edif. Ávila, Piso 4",
    agencyLabel: "Retiro en agencia de envíos",
    agencyHint: "Agencia MRW, Zoom, Tealca o Domesa",
    agencyAddressLabel: "Agencia de envíos para retiro",
    agencyAddressPlaceholder:
      "Ej. Agencia MRW Chacao, Zoom Las Mercedes o Tealca Centro",
    agencyNotice:
      "Este envío se despacha para retiro en agencia de envíos (no llega a domicilio). Indica la oficina donde recogerás tu paquete.",
  },
};

const DEFAULT_CARRIER_COPY: CountryCarrierCopy = {
  homeLabel: "Courier nacional a domicilio",
  homeHint: "Envío nacional o internacional puerta a puerta",
  homeAddressLabel: "Dirección exacta de entrega (domicilio u oficina)",
  homeAddressPlaceholder: "Ej. Calle principal #120, Edif. Central, Depto. 4B",
  agencyLabel: "Encomienda / retiro en agencia o terminal",
  agencyHint: "Retiro en sucursal de courier, agencia, terminal o aeropuerto",
  agencyAddressLabel: "Agencia, sucursal, terminal o aeropuerto de retiro",
  agencyAddressPlaceholder:
    "Ej. Sucursal de paquetería, terminal de buses o agencia de encomiendas",
  agencyNotice:
    "Este envío se despacha para retiro en agencia, sucursal o terminal (no llega a domicilio). Indica dónde prefieres recogerlo.",
};

export function getCountryCarrierCopy(countryCode?: string | null): CountryCarrierCopy {
  const code = String(countryCode || "BO").trim().toUpperCase();
  return CARRIER_BY_COUNTRY[code] || DEFAULT_CARRIER_COPY;
}

/**
 * Expands legacy `"carrier"` in `stores.delivery_options` so existing stores
 * seamlessly expose both national modes until the seller customizes them.
 */
export function normalizeStoreDeliveryOptions(
  raw?: string[] | null,
): StoreDeliveryOptionCode[] {
  const valid = new Set<StoreDeliveryOptionCode>([
    "local_delivery",
    "store_pickup",
    "pickup",
    "carrier_home",
    "carrier_agency",
  ]);
  const source =
    Array.isArray(raw) && raw.length > 0
      ? raw
      : ["local_delivery", "store_pickup", "pickup", "carrier_home", "carrier_agency"];
  const result: StoreDeliveryOptionCode[] = [];
  for (const item of source) {
    if (item === "carrier") {
      if (!result.includes("carrier_home")) result.push("carrier_home");
      if (!result.includes("carrier_agency")) result.push("carrier_agency");
    } else if (valid.has(item as StoreDeliveryOptionCode)) {
      const code = item as StoreDeliveryOptionCode;
      if (!result.includes(code)) result.push(code);
    }
  }
  return result.length > 0
    ? result
    : ["local_delivery", "store_pickup", "pickup", "carrier_home", "carrier_agency"];
}

export const AGENCY_ADDRESS_PREFIX = "[Retiro en agencia/terminal] ";
export const HOME_COURIER_ADDRESS_PREFIX = "[Courier a domicilio] ";

export function formatCarrierAddressForStorage(
  mode: "carrier_home" | "carrier_agency",
  rawAddress: string,
): string {
  const clean = rawAddress.trim();
  if (!clean) return "";
  if (
    clean.startsWith(AGENCY_ADDRESS_PREFIX) ||
    clean.startsWith(HOME_COURIER_ADDRESS_PREFIX)
  ) {
    return clean;
  }
  return mode === "carrier_agency"
    ? `${AGENCY_ADDRESS_PREFIX}${clean}`
    : `${HOME_COURIER_ADDRESS_PREFIX}${clean}`;
}

export function describeCarrierDeliveryMode(
  deliveryMethod: string,
  localDeliveryMode?: string | null,
  deliveryAddress?: string | null,
  countryCode?: string | null,
): string {
  if (deliveryMethod === "carrier") {
    const copy = countryCode ? getCountryCarrierCopy(countryCode) : null;
    const addr = String(deliveryAddress || "");
    if (addr.startsWith(AGENCY_ADDRESS_PREFIX)) {
      return copy ? copy.agencyLabel : "Encomienda / retiro en agencia o terminal";
    }
    if (addr.startsWith(HOME_COURIER_ADDRESS_PREFIX)) {
      return copy ? copy.homeLabel : "Courier nacional a domicilio";
    }
    return copy ? copy.homeLabel : "Envío nacional";
  }
  if (deliveryMethod === "pickup") return "Encuentro en persona";
  if (localDeliveryMode === "store_pickup") return "Recojo en tienda / punto";
  return "Delivery local";
}

export function resolveRequestDeliveryOptionCode(
  deliveryMethod: string,
  localDeliveryMode?: string | null,
  deliveryAddress?: string | null,
  allowedOptions?: StoreDeliveryOptionCode[],
): StoreDeliveryOptionCode {
  if (deliveryMethod === "carrier") {
    const addr = String(deliveryAddress || "");
    if (addr.startsWith(AGENCY_ADDRESS_PREFIX)) return "carrier_agency";
    if (addr.startsWith(HOME_COURIER_ADDRESS_PREFIX)) return "carrier_home";
    if (
      allowedOptions?.includes("carrier_agency") &&
      !allowedOptions.includes("carrier_home")
    ) {
      return "carrier_agency";
    }
    return "carrier_home";
  }
  if (deliveryMethod === "pickup") return "pickup";
  if (localDeliveryMode === "store_pickup") return "store_pickup";
  return "local_delivery";
}
