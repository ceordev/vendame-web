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
      "Montero",
      "Sacaba",
      "Quillacollo",
      "Warnes",
      "Yacuiba",
      "Riberalta",
    ],
  },
  PE: {
    name: "Perú",
    dial: "+51",
    cities: [
      "Lima",
      "Callao",
      "Arequipa",
      "Trujillo",
      "Chiclayo",
      "Piura",
      "Cusco",
      "Huancayo",
      "Iquitos",
      "Chimbote",
      "Tacna",
      "Ica",
      "Juliaca",
      "Puno",
      "Cajamarca",
      "Pucallpa",
      "Ayacucho",
      "Tarapoto",
      "Huaraz",
      "Tumbes",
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
      "Coquimbo",
      "Temuco",
      "Rancagua",
      "Talca",
      "Arica",
      "Iquique",
      "Puerto Montt",
      "Chillán",
      "Valdivia",
      "Osorno",
      "Calama",
      "Copiapó",
      "Talcahuano",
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
      "San Juan",
      "Resistencia",
      "Neuquén",
      "Corrientes",
      "Posadas",
      "Bahía Blanca",
      "Paraná",
      "San Salvador de Jujuy",
      "San Carlos de Bariloche",
      "Santiago del Estero",
      "Formosa",
    ],
  },
  CO: {
    name: "Colombia",
    dial: "+57",
    cities: [
      "Bogotá",
      "Medellín",
      "Cali",
      "Barranquilla",
      "Cartagena",
      "Bucaramanga",
      "Cúcuta",
      "Pereira",
      "Santa Marta",
      "Ibagué",
      "Manizales",
      "Villavicencio",
      "Pasto",
      "Montería",
      "Neiva",
      "Armenia",
      "Valledupar",
      "Popayán",
      "Sincelejo",
      "Tunja",
    ],
  },
  EC: {
    name: "Ecuador",
    dial: "+593",
    cities: [
      "Quito",
      "Guayaquil",
      "Cuenca",
      "Santo Domingo",
      "Durán",
      "Machala",
      "Manta",
      "Portoviejo",
      "Ambato",
      "Loja",
      "Riobamba",
      "Esmeraldas",
      "Ibarra",
      "Quevedo",
      "Milagro",
      "Latacunga",
      "Babahoyo",
      "Tulcán",
    ],
  },
  PY: {
    name: "Paraguay",
    dial: "+595",
    cities: [
      "Asunción",
      "Ciudad del Este",
      "Encarnación",
      "San Lorenzo",
      "Luque",
      "Capiatá",
      "Lambaré",
      "Fernando de la Mora",
      "Limpio",
      "Ñemby",
      "Mariano Roque Alonso",
      "Pedro Juan Caballero",
      "Coronel Oviedo",
      "Villarrica",
      "Concepción",
      "Caaguazú",
      "Presidente Franco",
      "Pilar",
    ],
  },
  UY: {
    name: "Uruguay",
    dial: "+598",
    cities: [
      "Montevideo",
      "Ciudad de la Costa",
      "Salto",
      "Paysandú",
      "Maldonado",
      "Punta del Este",
      "Las Piedras",
      "Rivera",
      "Tacuarembó",
      "Melo",
      "Mercedes",
      "Artigas",
      "Minas",
      "San José de Mayo",
      "Durazno",
      "Florida",
      "Colonia del Sacramento",
      "Rocha",
    ],
  },
  VE: {
    name: "Venezuela",
    dial: "+58",
    cities: [
      "Caracas",
      "Maracaibo",
      "Valencia",
      "Barquisimeto",
      "Maracay",
      "Ciudad Guayana",
      "Barcelona",
      "Puerto La Cruz",
      "Maturín",
      "Mérida",
      "San Cristóbal",
      "Cumaná",
      "Barinas",
      "Cabimas",
      "Punto Fijo",
      "Los Teques",
      "Acarigua",
      "Porlamar",
    ],
  },
  BR: {
    name: "Brasil",
    dial: "+55",
    cities: [
      "São Paulo",
      "Rio de Janeiro",
      "Brasília",
      "Belo Horizonte",
      "Salvador",
      "Fortaleza",
      "Curitiba",
      "Manaus",
      "Recife",
      "Porto Alegre",
      "Goiânia",
      "Belém",
      "Guarulhos",
      "Campinas",
      "São Luís",
      "Maceió",
      "Natal",
      "Campo Grande",
      "João Pessoa",
      "Vitória",
      "Cuiabá",
      "Florianópolis",
    ],
  },
  MX: {
    name: "México",
    dial: "+52",
    cities: [
      "Ciudad de México",
      "Guadalajara",
      "Monterrey",
      "Puebla",
      "Tijuana",
      "León",
      "Ciudad Juárez",
      "Querétaro",
      "Toluca",
      "Mérida",
      "San Luis Potosí",
      "Aguascalientes",
      "Hermosillo",
      "Saltillo",
      "Mexicali",
      "Culiacán",
      "Cancún",
      "Chihuahua",
      "Morelia",
      "Veracruz",
      "Oaxaca",
      "Villahermosa",
      "Tampico",
      "Acapulco",
    ],
  },
} as const;
export type RegistrationCountry = keyof typeof countries;

export type CountryDocumentLabels = {
  idShort: string;
  idLabel: string;
  idPlaceholder: string;
  taxShort: string;
  taxLabel: string;
  taxPlaceholder: string;
};

const COUNTRY_DOCUMENTS: Record<RegistrationCountry, CountryDocumentLabels> = {
  BO: {
    idShort: "CI",
    idLabel: "Cédula de identidad (CI)",
    idPlaceholder: "Número y extensión del documento",
    taxShort: "NIT",
    taxLabel: "NIT",
    taxPlaceholder: "Ej. 1020304025",
  },
  PE: {
    idShort: "DNI",
    idLabel: "Documento Nacional de Identidad (DNI)",
    idPlaceholder: "Ej. 45678912",
    taxShort: "RUC",
    taxLabel: "RUC",
    taxPlaceholder: "Ej. 20123456789",
  },
  CL: {
    idShort: "RUT / Cédula",
    idLabel: "Cédula de identidad (RUT)",
    idPlaceholder: "Ej. 12.345.678-9",
    taxShort: "RUT tributario",
    taxLabel: "RUT de empresa",
    taxPlaceholder: "Ej. 76.123.456-7",
  },
  AR: {
    idShort: "DNI",
    idLabel: "Documento Nacional de Identidad (DNI)",
    idPlaceholder: "Ej. 34567890",
    taxShort: "CUIT",
    taxLabel: "CUIT",
    taxPlaceholder: "Ej. 30-71234567-8",
  },
  CO: {
    idShort: "Cédula",
    idLabel: "Cédula de ciudadanía",
    idPlaceholder: "Ej. 1020304050",
    taxShort: "NIT",
    taxLabel: "NIT",
    taxPlaceholder: "Ej. 900123456-7",
  },
  EC: {
    idShort: "Cédula",
    idLabel: "Cédula de identidad",
    idPlaceholder: "Ej. 1712345678",
    taxShort: "RUC",
    taxLabel: "RUC",
    taxPlaceholder: "Ej. 1791234567001",
  },
  PY: {
    idShort: "CI",
    idLabel: "Cédula de identidad (CI)",
    idPlaceholder: "Ej. 4123456",
    taxShort: "RUC",
    taxLabel: "RUC",
    taxPlaceholder: "Ej. 80012345-6",
  },
  UY: {
    idShort: "CI",
    idLabel: "Cédula de identidad (CI)",
    idPlaceholder: "Ej. 4.123.456-7",
    taxShort: "RUT",
    taxLabel: "RUT",
    taxPlaceholder: "Ej. 211234560012",
  },
  VE: {
    idShort: "Cédula",
    idLabel: "Cédula de identidad",
    idPlaceholder: "Ej. V-20123456",
    taxShort: "RIF",
    taxLabel: "RIF",
    taxPlaceholder: "Ej. J-40123456-7",
  },
  BR: {
    idShort: "RG / CPF",
    idLabel: "Documento de identidad (RG o CPF)",
    idPlaceholder: "Ej. 123.456.789-00",
    taxShort: "CNPJ",
    taxLabel: "CNPJ",
    taxPlaceholder: "Ej. 12.345.678/0001-99",
  },
  MX: {
    idShort: "INE / CURP",
    idLabel: "Identificación oficial (INE)",
    idPlaceholder: "Número o clave de identificación",
    taxShort: "RFC",
    taxLabel: "RFC",
    taxPlaceholder: "Ej. XAXX010101000",
  },
};

export function countryDocumentLabels(
  countryCode?: string | null,
): CountryDocumentLabels {
  const upper = String(countryCode || "").toUpperCase() as RegistrationCountry;
  return (
    COUNTRY_DOCUMENTS[upper] || {
      idShort: "Documento de identidad",
      idLabel: "Documento de identidad",
      idPlaceholder: "Número de tu documento de identidad",
      taxShort: "Registro fiscal",
      taxLabel: "Registro tributario / fiscal",
      taxPlaceholder: "Número de registro fiscal",
    }
  );
}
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
