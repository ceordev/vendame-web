import { parsePhoneNumberFromString } from "libphonenumber-js/max";

export const countries = {
  BO: {
    name: "Bolivia",
    dial: "+591",
    cities: [
      "La Paz",
      "El Alto",
      "Santa Cruz de la Sierra",
      "Cochabamba",
      "Sucre",
      "Oruro",
      "Potosí",
      "Tarija",
      "Trinidad",
      "Cobija",
    ],
  },
  PE: {
    name: "Perú",
    dial: "+51",
    cities: [
      "Lima",
      "Arequipa",
      "Trujillo",
      "Chiclayo",
      "Piura",
      "Cusco",
      "Huancayo",
      "Iquitos",
      "Tacna",
      "Puno",
    ],
  },
  CL: {
    name: "Chile",
    dial: "+56",
    cities: [
      "Santiago",
      "Valparaíso",
      "Viña del Mar",
      "Concepción",
      "Antofagasta",
      "La Serena",
      "Temuco",
      "Iquique",
      "Puerto Montt",
      "Punta Arenas",
    ],
  },
  AR: {
    name: "Argentina",
    dial: "+54",
    cities: [
      "Buenos Aires",
      "Córdoba",
      "Rosario",
      "Mendoza",
      "La Plata",
      "San Miguel de Tucumán",
      "Mar del Plata",
      "Salta",
      "Santa Fe",
      "Neuquén",
    ],
  },
} as const;
export type RegistrationCountry = keyof typeof countries;
export function validEmail(value: string) {
  const email = value.trim();
  const [local, domain, extra] = email.split("@");
  if (
    !local ||
    !domain ||
    extra !== undefined ||
    email.length > 254 ||
    local.length > 64
  )
    return false;
  if (
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local) ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..")
  )
    return false;
  const labels = domain.split(".");
  return (
    labels.length > 1 &&
    labels.every(
      (label) =>
        label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
    )
  );
}
export function internationalPhone(
  value: string,
  country: RegistrationCountry,
) {
  if (!/^\d+$/.test(value)) return null;
  const phone = parsePhoneNumberFromString(value, {
    defaultCountry: country,
    extract: false,
  });
  if (phone && value === `${phone.countryCallingCode}${phone.nationalNumber}`) return null;
  return phone?.country === country &&
    phone.isValid() &&
    ["MOBILE", "FIXED_LINE_OR_MOBILE"].includes(phone.getType() || "")
    ? phone.number
    : null;
}
