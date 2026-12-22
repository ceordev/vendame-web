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
