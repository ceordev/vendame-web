import type { RegistrationCountry } from "./registration";

const COUNTRY_DEFAULT_CURRENCY: Record<string, string> = {
  BO: "BOB",
  PE: "PEN",
  CL: "CLP",
  AR: "ARS",
  CO: "COP",
  EC: "USD",
  PY: "PYG",
  UY: "UYU",
  VE: "USD",
  BR: "BRL",
  MX: "MXN",
};

export type PaymentCategory =
  | "qr"
  | "bank_transfer"
  | "digital_wallet"
  | "instant_transfer"
  | "cash";

export type PaymentScope = "local" | "international";

export type PaymentIdentifierType =
  | "account_number"
  | "phone"
  | "alias_or_key"
  | "tag"
  | "email"
  | "clabe"
  | "cbu_cvu"
  | "cci"
  | "qr_only"
  | "none";

export type PaymentProviderDef = {
  code: string;
  label: string;
  shortLabel: string;
  category: PaymentCategory;
  scope: PaymentScope;
  countries: readonly RegistrationCountry[] | "ALL";
  defaultCurrencies: readonly string[];
  /** Base verifiability score (1..10) before owner-match adjustments */
  baseTrustScore: number;
  verifiabilityHint: string;
  buyerInstructions: string;
  identifierType: PaymentIdentifierType;
  identifierLabel?: string;
  identifierPlaceholder?: string;
  requiresBankName?: boolean;
  bankPlaceholder?: string;
  requiresAccountType?: boolean;
  accountTypes?: readonly string[];
  requiresDocumentId?: boolean;
  documentIdLabel?: string;
  documentIdPlaceholder?: string;
  supportsQrImage?: boolean;
  requiresQrImage?: boolean;
  /** When true (e.g. Yape), the phone number should match the store owner's registered phone */
  requiresStorePhoneMatch?: boolean;
};

export type StorePaymentMethodConfig = {
  id: string;
  provider_code: string;
  category: PaymentCategory;
  label: string;
  holder_name: string;
  holder_document_id?: string | null;
  identifier_type: PaymentIdentifierType;
  identifier_value?: string | null;
  bank_name?: string | null;
  account_type?: string | null;
  currency_code: string;
  qr_url?: string | null;
  qr_expires_at?: string | null;
  note?: string | null;
  active: boolean;
};

export type PaymentTrustScore = {
  score: number;
  maxScore: 10;
  tier: "high" | "medium" | "caution";
  badgeLabel: string;
  reason: string;
  matchesOwner: boolean;
};

export const ALL_PAYMENT_CURRENCIES = [
  { code: "BOB", label: "BOB (Bolivianos)" },
  { code: "PEN", label: "PEN (Soles)" },
  { code: "CLP", label: "CLP (Pesos chilenos)" },
  { code: "ARS", label: "ARS (Pesos argentinos)" },
  { code: "COP", label: "COP (Pesos colombianos)" },
  { code: "USD", label: "USD (Dólares)" },
  { code: "PYG", label: "PYG (Guaraníes)" },
  { code: "UYU", label: "UYU (Pesos uruguayos)" },
  { code: "VES", label: "VES (Bolívares)" },
  { code: "BRL", label: "BRL (Reales)" },
  { code: "MXN", label: "MXN (Pesos mexicanos)" },
  { code: "USDT", label: "USDT (Dólar digital)" },
] as const;

export const PAYMENT_PROVIDERS: readonly PaymentProviderDef[] = [
  // ================= BOLIVIA (BO) =================
  {
    code: "bo_qr_simple",
    label: "QR Simple (Bancos Bolivia)",
    shortLabel: "QR Simple",
    category: "qr",
    scope: "local",
    countries: ["BO"],
    defaultCurrencies: ["BOB", "USD"],
    baseTrustScore: 10,
    verifiabilityHint:
      "Al escanear el QR, tu app bancaria muestra el nombre real del titular registrado en los documentos de la tienda.",
    buyerInstructions:
      "Escanea o descarga este QR desde tu app bancaria, verifica que el nombre coincida con el titular y paga el monto exacto.",
    identifierType: "qr_only",
    requiresBankName: false,
    bankPlaceholder: "Ej. Banco Unión, BNB, BMSC, BCP",
    supportsQrImage: true,
    requiresQrImage: true,
  },
  {
    code: "bo_bank_transfer",
    label: "Transferencia bancaria (Bolivia)",
    shortLabel: "Transferencia",
    category: "bank_transfer",
    scope: "local",
    countries: ["BO"],
    defaultCurrencies: ["BOB", "USD"],
    baseTrustScore: 8,
    verifiabilityHint:
      "Cuenta bancaria local con nombre de titular y número verificable.",
    buyerInstructions:
      "Realiza la transferencia o depósito bancario verificando que el titular coincida antes de enviar.",
    identifierType: "account_number",
    identifierLabel: "Número de cuenta",
    identifierPlaceholder: "Ej. 4010-123456-7",
    requiresBankName: true,
    bankPlaceholder: "Ej. Banco Mercantil Santa Cruz, BNB, Banco Unión",
    requiresAccountType: true,
    accountTypes: ["Caja de ahorro", "Cuenta corriente"],
    documentIdLabel: "CI / NIT (opcional)",
    documentIdPlaceholder: "Ej. 6841230 LP",
  },
  {
    code: "bo_yape",
    label: "Yape Bolivia",
    shortLabel: "Yape",
    category: "digital_wallet",
    scope: "local",
    countries: ["BO"],
    defaultCurrencies: ["BOB"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Yape muestra el nombre del titular al ingresar el celular o escanear el QR.",
    buyerInstructions:
      "Ingresa el número de celular o escanea el QR en Yape Bolivia y confirma que aparezca el nombre del titular.",
    identifierType: "phone",
    identifierLabel: "Número de celular Yape",
    identifierPlaceholder: "Ej. 71234567",
    supportsQrImage: true,
    requiresStorePhoneMatch: true,
  },
  {
    code: "bo_tigo_money",
    label: "Tigo Money",
    shortLabel: "Tigo Money",
    category: "digital_wallet",
    scope: "local",
    countries: ["BO"],
    defaultCurrencies: ["BOB"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Billetera vinculada a número de celular registrado con identidad.",
    buyerInstructions:
      "Envía el monto al número Tigo Money indicado y verifica el nombre del destinatario antes de confirmar.",
    identifierType: "phone",
    identifierLabel: "Número Tigo Money",
    identifierPlaceholder: "Ej. 75512345",
  },

  // ================= PERÚ (PE) =================
  {
    code: "pe_yape",
    label: "Yape (Perú)",
    shortLabel: "Yape",
    category: "digital_wallet",
    scope: "local",
    countries: ["PE"],
    defaultCurrencies: ["PEN"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Yape muestra el nombre real del titular antes de confirmar el envío.",
    buyerInstructions:
      "Yapea al número o QR indicado confirmando que el nombre coincida con el titular verificado.",
    identifierType: "phone",
    identifierLabel: "Número de celular Yape",
    identifierPlaceholder: "Ej. 987 654 321",
    supportsQrImage: true,
    requiresStorePhoneMatch: true,
  },
  {
    code: "pe_plin",
    label: "Plin (Perú)",
    shortLabel: "Plin",
    category: "digital_wallet",
    scope: "local",
    countries: ["PE"],
    defaultCurrencies: ["PEN"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Plin muestra el nombre del titular antes de confirmar la operación.",
    buyerInstructions:
      "Envía el pago por Plin al número o QR indicado verificando el nombre del titular.",
    identifierType: "phone",
    identifierLabel: "Número de celular Plin",
    identifierPlaceholder: "Ej. 987 654 321",
    supportsQrImage: true,
  },
  {
    code: "pe_bank_cci",
    label: "Transferencia bancaria / CCI",
    shortLabel: "Banco / CCI",
    category: "bank_transfer",
    scope: "local",
    countries: ["PE"],
    defaultCurrencies: ["PEN", "USD"],
    baseTrustScore: 8,
    verifiabilityHint:
      "Cuenta bancaria con CCI de 20 dígitos y titular verificable.",
    buyerInstructions:
      "Transfiere al número de cuenta o CCI (20 dígitos) verificando el nombre del titular.",
    identifierType: "cci",
    identifierLabel: "Número de cuenta o CCI (20 dígitos)",
    identifierPlaceholder: "Ej. 00219112345678901234",
    requiresBankName: true,
    bankPlaceholder: "Ej. BCP, Interbank, BBVA, Scotiabank",
    requiresAccountType: true,
    accountTypes: ["Cuenta de ahorros", "Cuenta corriente"],
    documentIdLabel: "DNI / RUC (opcional)",
    documentIdPlaceholder: "Ej. 45678912",
  },

  // ================= CHILE (CL) =================
  {
    code: "cl_bank_rut",
    label: "Transferencia bancaria / CuentaRUT",
    shortLabel: "Banco / CuentaRUT",
    category: "bank_transfer",
    scope: "local",
    countries: ["CL"],
    defaultCurrencies: ["CLP"],
    baseTrustScore: 8,
    verifiabilityHint:
      "Requiere RUT del titular, verificable directamente contra la identidad de la tienda.",
    buyerInstructions:
      "Transfiere usando el banco, tipo de cuenta, número y RUT indicados. Confirma el nombre del titular.",
    identifierType: "account_number",
    identifierLabel: "Número de cuenta",
    identifierPlaceholder: "Ej. 12345678",
    requiresBankName: true,
    bankPlaceholder: "Ej. BancoEstado, Banco de Chile, Santander, BCI",
    requiresAccountType: true,
    accountTypes: ["CuentaRUT", "Cuenta Vista", "Cuenta Corriente", "Cuenta de Ahorro"],
    requiresDocumentId: true,
    documentIdLabel: "RUT del titular",
    documentIdPlaceholder: "Ej. 12.345.678-9",
  },
  {
    code: "cl_mach",
    label: "MACH (Bci)",
    shortLabel: "MACH",
    category: "digital_wallet",
    scope: "local",
    countries: ["CL"],
    defaultCurrencies: ["CLP"],
    baseTrustScore: 7,
    verifiabilityHint:
      "MACH muestra el nombre del destinatario vinculado a su RUT.",
    buyerInstructions:
      "Paga por MACH al número o QR indicado confirmando el nombre del titular.",
    identifierType: "phone",
    identifierLabel: "Celular MACH",
    identifierPlaceholder: "Ej. 9 1234 5678",
    supportsQrImage: true,
  },
  {
    code: "cl_tenpo",
    label: "Tenpo",
    shortLabel: "Tenpo",
    category: "digital_wallet",
    scope: "local",
    countries: ["CL"],
    defaultCurrencies: ["CLP"],
    baseTrustScore: 7,
    verifiabilityHint: "Cuenta digital chilena vinculada a RUT y titular.",
    buyerInstructions:
      "Transfiere a la cuenta Tenpo indicada y verifica que el titular coincida.",
    identifierType: "phone",
    identifierLabel: "Celular o número Tenpo",
    identifierPlaceholder: "Ej. 9 1234 5678",
    documentIdLabel: "RUT del titular",
    documentIdPlaceholder: "Ej. 12.345.678-9",
  },

  // ================= ARGENTINA (AR) =================
  {
    code: "ar_cbu_alias",
    label: "Transferencia bancaria (CBU / Alias)",
    shortLabel: "CBU / Alias",
    category: "bank_transfer",
    scope: "local",
    countries: ["AR"],
    defaultCurrencies: ["ARS", "USD"],
    baseTrustScore: 8,
    verifiabilityHint:
      "El sistema bancario argentino muestra nombre completo y CUIT/CUIL antes de transferir.",
    buyerInstructions:
      "Copia el Alias o CBU (22 dígitos) y confirma que el nombre y CUIT/CUIL coincidan con la tienda.",
    identifierType: "cbu_cvu",
    identifierLabel: "Alias o CBU (22 dígitos)",
    identifierPlaceholder: "Ej. mi.tienda.ar o 0170099920000012345678",
    requiresBankName: true,
    bankPlaceholder: "Ej. Banco Galicia, Santander, BBVA, Nación",
    requiresDocumentId: true,
    documentIdLabel: "CUIT / CUIL",
    documentIdPlaceholder: "Ej. 20-34567890-1",
  },
  {
    code: "ar_mercadopago",
    label: "Mercado Pago (CVU / Alias / QR)",
    shortLabel: "Mercado Pago",
    category: "digital_wallet",
    scope: "local",
    countries: ["AR"],
    defaultCurrencies: ["ARS"],
    baseTrustScore: 8,
    verifiabilityHint:
      "Al transferir a CVU/Alias de Mercado Pago se muestra nombre legal y CUIT/CUIL.",
    buyerInstructions:
      "Transfiere al Alias/CVU o escanea el QR de Mercado Pago verificando el nombre y CUIT/CUIL.",
    identifierType: "cbu_cvu",
    identifierLabel: "Alias o CVU de Mercado Pago",
    identifierPlaceholder: "Ej. mitienda.mp o 0000003100012345678901",
    documentIdLabel: "CUIT / CUIL",
    documentIdPlaceholder: "Ej. 20-34567890-1",
    supportsQrImage: true,
  },
  {
    code: "ar_modo",
    label: "MODO / Billetera CVU",
    shortLabel: "MODO / CVU",
    category: "digital_wallet",
    scope: "local",
    countries: ["AR"],
    defaultCurrencies: ["ARS"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Transferencia inmediata mostrando titular y entidad bancaria.",
    buyerInstructions:
      "Envía el pago mediante MODO o CVU verificando el nombre del titular.",
    identifierType: "alias_or_key",
    identifierLabel: "Celular MODO, Alias o CVU",
    identifierPlaceholder: "Ej. 11 2345 6789 o alias.uala",
    supportsQrImage: true,
  },

  // ================= COLOMBIA (CO) =================
  {
    code: "co_bre_b",
    label: "Bre-B (Llave inmediata)",
    shortLabel: "Bre-B",
    category: "instant_transfer",
    scope: "local",
    countries: ["CO"],
    defaultCurrencies: ["COP"],
    baseTrustScore: 8,
    verifiabilityHint:
      "Sistema inmediato interoperable del Banco de la República con visualización de titular.",
    buyerInstructions:
      "Ingresa la Llave Bre-B o escanea el QR en tu banco/billetera y confirma el nombre del destinatario.",
    identifierType: "alias_or_key",
    identifierLabel: "Llave Bre-B (celular, cédula, correo o @llave)",
    identifierPlaceholder: "Ej. @mitienda o 3001234567",
    supportsQrImage: true,
  },
  {
    code: "co_nequi",
    label: "Nequi",
    shortLabel: "Nequi",
    category: "digital_wallet",
    scope: "local",
    countries: ["CO"],
    defaultCurrencies: ["COP"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Nequi muestra el nombre del titular vinculado al número de celular.",
    buyerInstructions:
      "Envía el pago por Nequi al número o QR indicado confirmando el nombre del titular.",
    identifierType: "phone",
    identifierLabel: "Número Nequi",
    identifierPlaceholder: "Ej. 300 123 4567",
    supportsQrImage: true,
  },
  {
    code: "co_daviplata",
    label: "Daviplata",
    shortLabel: "Daviplata",
    category: "digital_wallet",
    scope: "local",
    countries: ["CO"],
    defaultCurrencies: ["COP"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Daviplata muestra el nombre del destinatario al enviar al celular.",
    buyerInstructions:
      "Paga por Daviplata al número o QR indicado confirmando el nombre del titular.",
    identifierType: "phone",
    identifierLabel: "Número Daviplata",
    identifierPlaceholder: "Ej. 310 123 4567",
    supportsQrImage: true,
  },
  {
    code: "co_bank_transfer",
    label: "Transferencia bancaria (Colombia)",
    shortLabel: "Transferencia",
    category: "bank_transfer",
    scope: "local",
    countries: ["CO"],
    defaultCurrencies: ["COP"],
    baseTrustScore: 8,
    verifiabilityHint:
      "Cuenta bancaria con Cédula/NIT y nombre de titular verificable.",
    buyerInstructions:
      "Realiza la transferencia bancaria verificando el número de cuenta y el titular.",
    identifierType: "account_number",
    identifierLabel: "Número de cuenta",
    identifierPlaceholder: "Ej. 123-456789-01",
    requiresBankName: true,
    bankPlaceholder: "Ej. Bancolombia, Davivienda, Banco de Bogotá",
    requiresAccountType: true,
    accountTypes: ["Cuenta de ahorros", "Cuenta corriente"],
    documentIdLabel: "Cédula / NIT",
    documentIdPlaceholder: "Ej. 1020304050",
  },

  // ================= ECUADOR (EC) =================
  {
    code: "ec_deuna",
    label: "DeUna! (QR / Celular)",
    shortLabel: "DeUna!",
    category: "digital_wallet",
    scope: "local",
    countries: ["EC"],
    defaultCurrencies: ["USD"],
    baseTrustScore: 7,
    verifiabilityHint:
      "DeUna! muestra el nombre del comercio/titular al escanear o escribir el celular.",
    buyerInstructions:
      "Paga con DeUna! al celular o QR indicado y confirma que el nombre coincida con el titular.",
    identifierType: "phone",
    identifierLabel: "Número de celular DeUna!",
    identifierPlaceholder: "Ej. 099 123 4567",
    supportsQrImage: true,
  },
  {
    code: "ec_bank_transfer",
    label: "Transferencia bancaria (Ecuador)",
    shortLabel: "Transferencia",
    category: "bank_transfer",
    scope: "local",
    countries: ["EC"],
    defaultCurrencies: ["USD"],
    baseTrustScore: 8,
    verifiabilityHint:
      "Requiere Cédula/RUC del titular, verificable contra la identidad de la tienda.",
    buyerInstructions:
      "Transfiere al número de cuenta usando la Cédula/RUC y verifica el nombre del titular.",
    identifierType: "account_number",
    identifierLabel: "Número de cuenta",
    identifierPlaceholder: "Ej. 2201234567",
    requiresBankName: true,
    bankPlaceholder: "Ej. Banco Pichincha, Produbanco, Guayaquil, Pacífico",
    requiresAccountType: true,
    accountTypes: ["Cuenta de ahorros", "Cuenta corriente"],
    requiresDocumentId: true,
    documentIdLabel: "Cédula / RUC",
    documentIdPlaceholder: "Ej. 1712345678",
  },

  // ================= PARAGUAY (PY) =================
  {
    code: "py_spi_alias",
    label: "Alias SPI / SIPAP",
    shortLabel: "Alias SPI",
    category: "instant_transfer",
    scope: "local",
    countries: ["PY"],
    defaultCurrencies: ["PYG", "USD"],
    baseTrustScore: 8,
    verifiabilityHint:
      "El sistema SPI del BCP muestra el nombre completo del titular antes de confirmar.",
    buyerInstructions:
      "Ingresa el Alias SPI en tu banco/financiera y verifica que el nombre coincida con la tienda.",
    identifierType: "alias_or_key",
    identifierLabel: "Alias SPI (celular, CI/RUC o correo)",
    identifierPlaceholder: "Ej. 0981123456 o CI",
    requiresBankName: false,
    bankPlaceholder: "Ej. Ueno, Itaú, Continental, Familiar",
    supportsQrImage: true,
  },
  {
    code: "py_bank_transfer",
    label: "Transferencia bancaria (Paraguay)",
    shortLabel: "Transferencia",
    category: "bank_transfer",
    scope: "local",
    countries: ["PY"],
    defaultCurrencies: ["PYG", "USD"],
    baseTrustScore: 8,
    verifiabilityHint: "Cuenta bancaria con CI/RUC verificable.",
    buyerInstructions:
      "Transfiere a la cuenta indicada verificando el CI/RUC y nombre del titular.",
    identifierType: "account_number",
    identifierLabel: "Número de cuenta",
    identifierPlaceholder: "Ej. 700123456",
    requiresBankName: true,
    bankPlaceholder: "Ej. Banco Itaú, Ueno Bank, Banco Familiar, GNB",
    requiresDocumentId: true,
    documentIdLabel: "CI / RUC",
    documentIdPlaceholder: "Ej. 4123456",
  },
  {
    code: "py_wallet",
    label: "Tigo Money / Mango / Billetera Personal",
    shortLabel: "Billetera PY",
    category: "digital_wallet",
    scope: "local",
    countries: ["PY"],
    defaultCurrencies: ["PYG"],
    baseTrustScore: 7,
    verifiabilityHint: "Billetera vinculada al número de celular registrado.",
    buyerInstructions:
      "Envía el monto al celular de la billetera indicada verificando el titular.",
    identifierType: "phone",
    identifierLabel: "Número de celular",
    identifierPlaceholder: "Ej. 0981 123 456",
    requiresBankName: true,
    bankPlaceholder: "Ej. Tigo Money, Mango, Billetera Personal",
  },

  // ================= URUGUAY (UY) =================
  {
    code: "uy_bank_transfer",
    label: "Transferencia bancaria (Uruguay)",
    shortLabel: "Transferencia",
    category: "bank_transfer",
    scope: "local",
    countries: ["UY"],
    defaultCurrencies: ["UYU", "USD"],
    baseTrustScore: 8,
    verifiabilityHint: "Cuenta bancaria uruguaya con titular identificable.",
    buyerInstructions:
      "Realiza la transferencia bancaria verificando el banco, número de cuenta y titular.",
    identifierType: "account_number",
    identifierLabel: "Número de cuenta (incluye sucursal si aplica)",
    identifierPlaceholder: "Ej. 001512345-00001",
    requiresBankName: true,
    bankPlaceholder: "Ej. BROU, Itaú, Santander, Scotiabank, BBVA",
    requiresAccountType: true,
    accountTypes: ["Caja de ahorro", "Cuenta corriente"],
    documentIdLabel: "CI / RUT (opcional)",
    documentIdPlaceholder: "Ej. 4.123.456-7",
  },
  {
    code: "uy_prex",
    label: "Prex / MiDinero / OCA Blue",
    shortLabel: "Prex / Billetera",
    category: "digital_wallet",
    scope: "local",
    countries: ["UY"],
    defaultCurrencies: ["UYU", "USD"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Las transferencias entre cuentas muestran el nombre del titular.",
    buyerInstructions:
      "Transfiere al número de cuenta o celular indicado verificando el titular.",
    identifierType: "alias_or_key",
    identifierLabel: "Número de cuenta o celular",
    identifierPlaceholder: "Ej. 099 123 456 o Nro. Prex",
    requiresBankName: true,
    bankPlaceholder: "Ej. Prex, MiDinero, OCA Blue",
  },
  {
    code: "uy_toke",
    label: "Toke / QR Interoperable",
    shortLabel: "Toke / QR",
    category: "instant_transfer",
    scope: "local",
    countries: ["UY"],
    defaultCurrencies: ["UYU"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Pago inmediato local mostrando nombre del comercio/titular.",
    buyerInstructions:
      "Paga con Toke o escanea el QR verificando el nombre del titular.",
    identifierType: "alias_or_key",
    identifierLabel: "Celular o identificador Toke",
    identifierPlaceholder: "Ej. 099 123 456",
    supportsQrImage: true,
  },

  // ================= VENEZUELA (VE) =================
  {
    code: "ve_pago_movil",
    label: "Pago Móvil Interbancario",
    shortLabel: "Pago Móvil",
    category: "instant_transfer",
    scope: "local",
    countries: ["VE"],
    defaultCurrencies: ["VES", "USD"],
    baseTrustScore: 8,
    verifiabilityHint:
      "Exige Cédula/RIF, teléfono y banco: verificable directamente contra el dueño.",
    buyerInstructions:
      "Envía el Pago Móvil usando el banco, teléfono y Cédula/RIF exactos indicados.",
    identifierType: "phone",
    identifierLabel: "Teléfono Pago Móvil",
    identifierPlaceholder: "Ej. 0412-1234567",
    requiresBankName: true,
    bankPlaceholder: "Ej. Banco de Venezuela, Banesco, Mercantil, Provincial",
    requiresDocumentId: true,
    documentIdLabel: "Cédula / RIF",
    documentIdPlaceholder: "Ej. V-20123456 o J-40123456-7",
  },
  {
    code: "ve_bank_transfer",
    label: "Transferencia bancaria (Venezuela)",
    shortLabel: "Transferencia",
    category: "bank_transfer",
    scope: "local",
    countries: ["VE"],
    defaultCurrencies: ["VES"],
    baseTrustScore: 8,
    verifiabilityHint: "Cuenta bancaria de 20 dígitos con Cédula/RIF.",
    buyerInstructions:
      "Transfiere a la cuenta de 20 dígitos verificando el RIF/Cédula y titular.",
    identifierType: "account_number",
    identifierLabel: "Número de cuenta (20 dígitos)",
    identifierPlaceholder: "Ej. 0134-0000-00-0000000000",
    requiresBankName: true,
    bankPlaceholder: "Ej. Banesco, Mercantil, Banco de Venezuela",
    requiresDocumentId: true,
    documentIdLabel: "Cédula / RIF",
    documentIdPlaceholder: "Ej. V-20123456",
  },
  {
    code: "ve_zinli",
    label: "Zinli / Wally / El Dorado",
    shortLabel: "Zinli / Wally",
    category: "digital_wallet",
    scope: "local",
    countries: ["VE"],
    defaultCurrencies: ["USD", "USDT"],
    baseTrustScore: 6,
    verifiabilityHint:
      "Billetera USD con KYC: verifica que el nombre en la app coincida con el titular.",
    buyerInstructions:
      "Envía el pago al correo o usuario indicado confirmando el nombre del titular en la app.",
    identifierType: "alias_or_key",
    identifierLabel: "Correo o usuario de la billetera",
    identifierPlaceholder: "Ej. tienda@correo.com o @usuario",
    requiresBankName: true,
    bankPlaceholder: "Ej. Zinli, Wally, El Dorado",
  },

  // ================= BRASIL (BR) =================
  {
    code: "br_pix",
    label: "Pix (Chave Pix / QR)",
    shortLabel: "Pix",
    category: "instant_transfer",
    scope: "local",
    countries: ["BR"],
    defaultCurrencies: ["BRL"],
    baseTrustScore: 8,
    verifiabilityHint:
      "El Banco Central de Brasil muestra siempre nombre completo, CPF/CNPJ e institución antes de pagar.",
    buyerInstructions:
      "Copia la Chave Pix o escanea el QR y confirma el nombre completo y CPF/CNPJ antes de autorizar.",
    identifierType: "alias_or_key",
    identifierLabel: "Chave Pix (CPF/CNPJ, celular, e-mail o llave)",
    identifierPlaceholder: "Ej. 123.456.789-00 o +5511999999999",
    requiresDocumentId: false,
    documentIdLabel: "CPF / CNPJ (recomendado)",
    documentIdPlaceholder: "Ej. 123.456.789-00",
    supportsQrImage: true,
  },
  {
    code: "br_bank_transfer",
    label: "Transferencia bancaria (TED / Conta)",
    shortLabel: "Banco (TED)",
    category: "bank_transfer",
    scope: "local",
    countries: ["BR"],
    defaultCurrencies: ["BRL"],
    baseTrustScore: 8,
    verifiabilityHint: "Cuenta bancaria brasileña con CPF/CNPJ verificable.",
    buyerInstructions:
      "Realiza la transferencia usando banco, agencia, cuenta y CPF/CNPJ del titular.",
    identifierType: "account_number",
    identifierLabel: "Agencia y Conta",
    identifierPlaceholder: "Ej. Ag 0001 · Cc 123456-7",
    requiresBankName: true,
    bankPlaceholder: "Ej. Nubank, Itaú, Bradesco, Banco do Brasil",
    requiresDocumentId: true,
    documentIdLabel: "CPF / CNPJ",
    documentIdPlaceholder: "Ej. 123.456.789-00",
  },

  // ================= MÉXICO (MX) =================
  {
    code: "mx_spei",
    label: "Transferencia SPEI (CLABE)",
    shortLabel: "SPEI / CLABE",
    category: "bank_transfer",
    scope: "local",
    countries: ["MX"],
    defaultCurrencies: ["MXN"],
    baseTrustScore: 8,
    verifiabilityHint:
      "CLABE interbancaria de 18 dígitos con comprobante CEP oficial de Banxico.",
    buyerInstructions:
      "Copia la CLABE (18 dígitos) y transfiere por SPEI verificando el nombre del beneficiario.",
    identifierType: "clabe",
    identifierLabel: "CLABE interbancaria (18 dígitos)",
    identifierPlaceholder: "Ej. 012180015123456789",
    requiresBankName: true,
    bankPlaceholder: "Ej. BBVA, Santander, Banorte, Nu México, Mercado Pago",
  },
  {
    code: "mx_dimo_codi",
    label: "DiMo / CoDi (Celular o QR)",
    shortLabel: "DiMo / CoDi",
    category: "instant_transfer",
    scope: "local",
    countries: ["MX"],
    defaultCurrencies: ["MXN"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Riel inmediato de Banxico vinculado al número celular y banco del titular.",
    buyerInstructions:
      "Paga por DiMo al celular o escanea el QR CoDi confirmando el nombre del destinatario.",
    identifierType: "phone",
    identifierLabel: "Celular DiMo (10 dígitos)",
    identifierPlaceholder: "Ej. 55 1234 5678",
    supportsQrImage: true,
  },
  {
    code: "mx_mercadopago",
    label: "Mercado Pago México",
    shortLabel: "Mercado Pago",
    category: "digital_wallet",
    scope: "local",
    countries: ["MX"],
    defaultCurrencies: ["MXN"],
    baseTrustScore: 7,
    verifiabilityHint: "Cuenta Mercado Pago con CLABE o QR verificable.",
    buyerInstructions:
      "Transfiere a la CLABE o QR de Mercado Pago confirmando el titular.",
    identifierType: "alias_or_key",
    identifierLabel: "CLABE o correo Mercado Pago",
    identifierPlaceholder: "Ej. 722969010123456789",
    supportsQrImage: true,
  },

  // ================= EFECTIVO (LOCAL EN TODOS LOS PAÍSES) =================
  {
    code: "cash",
    label: "Efectivo / contra entrega",
    shortLabel: "Efectivo",
    category: "cash",
    scope: "local",
    countries: "ALL",
    defaultCurrencies: ["BOB", "PEN", "CLP", "ARS", "COP", "USD", "PYG", "UYU", "VES", "BRL", "MXN"],
    baseTrustScore: 8,
    verifiabilityHint:
      "Pago presencial: solo disponible para recojo, encuentro o delivery local.",
    buyerInstructions:
      "Pagarás directamente en efectivo al recibir o recoger tu pedido.",
    identifierType: "none",
  },

  // ================= BILLETERAS INTERNACIONALES / USD (EXTRA) =================
  {
    code: "intl_takenos",
    label: "Takenos (TakeTag / Correo)",
    shortLabel: "Takenos",
    category: "digital_wallet",
    scope: "international",
    countries: "ALL",
    defaultCurrencies: ["USD", "USDT"],
    baseTrustScore: 6,
    verifiabilityHint:
      "Transferencia interna por TakeTag o correo. Verifica en Takenos que el destinatario coincida con el titular.",
    buyerInstructions:
      "En Takenos → Enviar → Transferencia interna, ingresa el TakeTag o correo y verifica el nombre del titular antes de confirmar.",
    identifierType: "tag",
    identifierLabel: "TakeTag o correo registrado en Takenos",
    identifierPlaceholder: "Ej. @mitienda o pagos@mitienda.com",
    supportsQrImage: true,
  },
  {
    code: "intl_wallbit",
    label: "Wallbit ($Wallbit TAG)",
    shortLabel: "Wallbit",
    category: "digital_wallet",
    scope: "international",
    countries: "ALL",
    defaultCurrencies: ["USD"],
    baseTrustScore: 6,
    verifiabilityHint:
      "Transferencia interna por $Wallbit TAG. Confirma en la app que el titular coincida con el dueño de la tienda.",
    buyerInstructions:
      "En Wallbit → Retirar → Usuarios Wallbit, pega el $TAG y confirma el destinatario antes de enviar.",
    identifierType: "tag",
    identifierLabel: "Wallbit TAG (comienza con $)",
    identifierPlaceholder: "Ej. $juanperez",
  },
  {
    code: "intl_binance_pay",
    label: "Binance Pay (Pay ID / Correo)",
    shortLabel: "Binance Pay",
    category: "digital_wallet",
    scope: "international",
    countries: "ALL",
    defaultCurrencies: ["USDT", "USD"],
    baseTrustScore: 5,
    verifiabilityHint:
      "Binance Pay usa Pay ID o alias/apodo: más difícil de cotejar con nombre legal. Extrema precaución y confirma en el chat.",
    buyerInstructions:
      "En Binance Pay ingresa el Pay ID o escanea el QR. Verifica el alias con la tienda antes de enviar.",
    identifierType: "alias_or_key",
    identifierLabel: "Binance Pay ID, UID o correo",
    identifierPlaceholder: "Ej. 123456789 o correo@ejemplo.com",
    supportsQrImage: true,
  },
  {
    code: "intl_paypal",
    label: "PayPal",
    shortLabel: "PayPal",
    category: "digital_wallet",
    scope: "international",
    // PayPal en Bolivia (BO) y Paraguay (PY) es solo para enviar, no permite recibir pagos.
    countries: ["PE", "CL", "AR", "CO", "EC", "UY", "VE", "BR", "MX"],
    defaultCurrencies: ["USD"],
    baseTrustScore: 7,
    verifiabilityHint:
      "PayPal muestra el nombre real o razón social verificada antes de completar el pago.",
    buyerInstructions:
      "Envía el pago por PayPal al correo o enlace indicado confirmando el nombre del destinatario.",
    identifierType: "email",
    identifierLabel: "Correo de PayPal o enlace paypal.me",
    identifierPlaceholder: "Ej. pagos@mitienda.com o paypal.me/mitienda",
  },
  {
    code: "intl_zelle",
    label: "Zelle (USD)",
    shortLabel: "Zelle",
    category: "digital_wallet",
    scope: "international",
    // Uso comercial real principalmente en Venezuela y comercio con cuentas de EE. UU. (no habilitado en Bolivia).
    countries: ["VE", "MX", "CO", "EC"],
    defaultCurrencies: ["USD"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Zelle muestra el nombre legal registrado en el banco de EE. UU. antes de enviar.",
    buyerInstructions:
      "Ingresa el correo o teléfono en Zelle y verifica que el nombre legal coincida con el titular.",
    identifierType: "alias_or_key",
    identifierLabel: "Correo o teléfono registrado en Zelle",
    identifierPlaceholder: "Ej. pagos@mitienda.com o +1 305 123 4567",
  },
  {
    code: "intl_airtm",
    label: "Airtm",
    shortLabel: "Airtm",
    category: "digital_wallet",
    scope: "international",
    countries: "ALL",
    defaultCurrencies: ["USD"],
    baseTrustScore: 6,
    verifiabilityHint:
      "Billetera USD entre usuarios. Confirma que el perfil coincida con el titular de la tienda.",
    buyerInstructions:
      "Envía el monto en Airtm al correo o @usuario indicado confirmando el titular.",
    identifierType: "alias_or_key",
    identifierLabel: "Correo o @usuario Airtm",
    identifierPlaceholder: "Ej. @mitienda o pagos@mitienda.com",
  },
  {
    code: "intl_meru",
    label: "Meru",
    shortLabel: "Meru",
    category: "digital_wallet",
    scope: "international",
    countries: "ALL",
    defaultCurrencies: ["USD"],
    baseTrustScore: 6,
    verifiabilityHint:
      "Billetera digital USD con KYC. Verifica el nombre del destinatario en la app Meru.",
    buyerInstructions:
      "Envía el monto en Meru al @usuario o correo indicado confirmando el titular.",
    identifierType: "tag",
    identifierLabel: "@usuario o correo Meru",
    identifierPlaceholder: "Ej. @mitienda",
  },
  {
    code: "intl_wise",
    label: "Wise (Wisetag / Correo)",
    shortLabel: "Wise",
    category: "digital_wallet",
    scope: "international",
    // Recepción multidivisa de Wise no está soportada para residentes en Bolivia ni varios países andinos.
    countries: ["BR", "MX", "CL"],
    defaultCurrencies: ["USD"],
    baseTrustScore: 7,
    verifiabilityHint:
      "Wise muestra el nombre completo verificado del destinatario antes de enviar.",
    buyerInstructions:
      "En Wise busca el Wisetag o correo y confirma el nombre completo del titular.",
    identifierType: "tag",
    identifierLabel: "Wisetag o correo de Wise",
    identifierPlaceholder: "Ej. @juanperez o pagos@mitienda.com",
  },
] as const;

const PROVIDER_MAP = new Map<string, PaymentProviderDef>(
  PAYMENT_PROVIDERS.map((p) => [p.code, p]),
);

export function getPaymentProvider(code: string): PaymentProviderDef | undefined {
  return PROVIDER_MAP.get(code);
}

export function getPaymentProvidersForCountry(countryCode?: string | null): {
  local: PaymentProviderDef[];
  international: PaymentProviderDef[];
} {
  const upper = String(countryCode || "BO").toUpperCase() as RegistrationCountry;
  const local = PAYMENT_PROVIDERS.filter(
    (p) =>
      p.scope === "local" &&
      (p.countries === "ALL" || p.countries.includes(upper)),
  );
  const international = PAYMENT_PROVIDERS.filter(
    (p) =>
      p.scope === "international" &&
      (p.countries === "ALL" || p.countries.includes(upper)),
  );
  return { local, international };
}

export function normalizeNameForMatch(value?: string | null): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function holderMatchesRecipient(
  holderName?: string | null,
  recipientName?: string | null,
): boolean {
  const a = normalizeNameForMatch(holderName);
  const b = normalizeNameForMatch(recipientName);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return true;
  const tokensA = a.split(" ").filter((t) => t.length >= 2);
  const tokensB = b.split(" ").filter((t) => t.length >= 2);
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    const setB = new Set(tokensB);
    const overlap = tokensA.filter((t) => setB.has(t)).length;
    return overlap >= Math.min(2, tokensB.length);
  }
  return false;
}

/**
 * Computes a transparent 1..10 security/verifiability score for a configured
 * payment method so buyers immediately see how reliably they can verify the
 * business owner's identity before transferring money.
 */
export function computePaymentMethodTrustScore(
  method: Pick<
    StorePaymentMethodConfig,
    "provider_code" | "category" | "holder_name" | "holder_document_id"
  >,
  context: {
    recipientName?: string | null;
    recipientVerified?: boolean;
  },
): PaymentTrustScore {
  const provider = getPaymentProvider(method.provider_code);
  const recipientName = String(context.recipientName || "").trim();
  const recipientVerified = Boolean(context.recipientVerified);

  if (method.category === "cash" || method.provider_code === "cash") {
    return {
      score: 8,
      maxScore: 10,
      tier: "medium",
      badgeLabel: "8/10 · Pago presencial",
      reason: "Pagas al recibir o verificar el producto en persona.",
      matchesOwner: true,
    };
  }

  const base = provider?.baseTrustScore ?? (method.category === "bank_transfer" ? 8 : 6);
  const effectiveHolder = String(method.holder_name || recipientName).trim();
  const hasRecipient = recipientName.length >= 3;
  const matchesOwner = hasRecipient
    ? holderMatchesRecipient(effectiveHolder, recipientName)
    : false;
  const hasDocId = Boolean(String(method.holder_document_id || "").trim());

  let score = base;
  let reason =
    provider?.verifiabilityHint ||
    "Verifica que el nombre del titular coincida antes de transferir.";

  if (hasRecipient && !matchesOwner) {
    score = Math.max(2, base - 4);
    reason =
      "El titular declarado no coincide con el dueño registrado de la tienda. Extrema precaución.";
  } else if (method.category === "qr" && matchesOwner) {
    score = 10;
    reason = recipientVerified
      ? "QR bancario vinculado al titular verificado con documentos de la tienda."
      : "QR bancario vinculado al titular registrado en los documentos de la tienda.";
  } else if (matchesOwner) {
    if (recipientVerified) {
      score += 2;
      if (hasDocId && score < 10) score += 1;
      reason =
        score >= 9
          ? "Titular coincide con la identidad verificada del dueño y la entidad muestra datos reales."
          : "Titular coincide con la tienda, pero al usar tag/billetera debes confirmar el nombre en tu app antes de enviar.";
    } else {
      score = Math.min(7, base);
      reason =
        "El titular coincide, pero la verificación de identidad de la tienda aún está pendiente.";
    }
  } else if (!recipientVerified) {
    score = Math.min(6, base - 1);
    reason = "La tienda aún está en proceso de verificación de identidad.";
  }

  score = Math.max(1, Math.min(10, Math.round(score)));

  const tier: PaymentTrustScore["tier"] =
    score >= 9 ? "high" : score >= 7 ? "medium" : "caution";
  const badgeLabel =
    tier === "high"
      ? `${score}/10 · Alta confianza`
      : tier === "medium"
        ? `${score}/10 · Verificable`
        : `${score}/10 · Difícil de verificar`;

  return {
    score,
    maxScore: 10,
    tier,
    badgeLabel,
    reason,
    matchesOwner,
  };
}

export function safePaymentMediaUrl(raw?: string | null): string | null {
  const value = String(raw || "").trim();
  if (!value) return null;
  if (value.startsWith("/api/media/")) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:") return parsed.toString();
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatPaymentMethodLabel(codeOrCategory: string): string {
  const provider = getPaymentProvider(codeOrCategory);
  if (provider) return provider.shortLabel;
  const legacy: Record<string, string> = {
    qr: "QR",
    bank_transfer: "Transferencia",
    digital_wallet: "Billetera digital",
    instant_transfer: "Pago inmediato",
    cash: "Efectivo",
    other: "Coordinar en chat",
  };
  return legacy[codeOrCategory] || codeOrCategory;
}

/**
 * Maps selected provider codes during onboarding to the legacy 3-value array
 * expected by `onboard_seller` (`qr`, `bank_transfer`, `cash`), ensuring full
 * backward compatibility with existing RPC validations.
 */
export function toOnboardLegacyMethods(
  selectedProviderCodes: readonly string[],
): ("qr" | "bank_transfer" | "cash")[] {
  const out = new Set<"qr" | "bank_transfer" | "cash">();
  for (const code of selectedProviderCodes) {
    const provider = getPaymentProvider(code);
    if (!provider) continue;
    if (provider.category === "cash") out.add("cash");
    else if (provider.category === "qr") out.add("qr");
    else out.add("bank_transfer");
  }
  if (out.size === 0) out.add("bank_transfer");
  return Array.from(out);
}

export function validatePaymentMethodConfig(
  item: StorePaymentMethodConfig,
): string | null {
  const provider = getPaymentProvider(item.provider_code);
  const label = provider?.label || item.label || item.provider_code;

  if (item.category === "cash" || item.provider_code === "cash") {
    return null;
  }

  if (!String(item.holder_name || "").trim()) {
    return `Indica el nombre del titular en ${label}.`;
  }

  const idVal = String(item.identifier_value || "").trim();
  const hasQr = Boolean(String(item.qr_url || "").trim());

  if (provider?.requiresQrImage && !hasQr) {
    return `Sube la imagen del QR en ${label}.`;
  }

  if (
    provider &&
    provider.identifierType !== "none" &&
    provider.identifierType !== "qr_only" &&
    !idVal &&
    !(provider.supportsQrImage && hasQr)
  ) {
    return `Completa "${provider.identifierLabel || "identificador"}" en ${label}.`;
  }

  if (provider?.requiresBankName && !String(item.bank_name || "").trim()) {
    return `Indica el banco o entidad en ${label}.`;
  }

  if (
    provider?.requiresDocumentId &&
    !String(item.holder_document_id || "").trim()
  ) {
    return `Completa "${provider.documentIdLabel || "documento del titular"}" en ${label}.`;
  }

  // Format checks for structured identifiers
  if (idVal) {
    if (item.provider_code === "intl_wallbit" && !idVal.startsWith("$")) {
      return `El Wallbit TAG debe comenzar con $ (ej. $tu-usuario).`;
    }
    if (item.provider_code === "mx_spei") {
      const digits = idVal.replace(/\D/g, "");
      if (digits.length !== 18) {
        return `La CLABE SPEI en ${label} debe tener exactamente 18 dígitos.`;
      }
    }
    if (item.provider_code === "pe_bank_cci") {
      const digits = idVal.replace(/\D/g, "");
      if (digits.length < 10) {
        return `Ingresa un número de cuenta o CCI válido en ${label}.`;
      }
    }
  }

  return null;
}

/**
 * Builds a unified `StorePaymentMethodConfig[]` from either the new
 * `payment_methods_config` JSONB column or legacy Bolivia columns
 * (`payment_qr_url`, `payment_bank_accounts`, `accepted_payment_methods`).
 */
export function resolveStorePaymentMethods(store: {
  country_code?: string | null;
  currency_code?: string | null;
  payment_recipient_name?: string | null;
  payment_methods_config?: unknown;
  payment_qr_url?: string | null;
  payment_qr_bank_name?: string | null;
  payment_qr_expires_at?: string | null;
  payment_bank_accounts?: unknown;
  accepted_payment_methods?: string[] | null;
}): StorePaymentMethodConfig[] {
  if (
    Array.isArray(store.payment_methods_config) &&
    store.payment_methods_config.length > 0
  ) {
    return (store.payment_methods_config as StorePaymentMethodConfig[]).map(
      (m) => ({
        ...m,
        active: m.active !== false,
      }),
    );
  }

  const country = String(store.country_code || "BO").toUpperCase();
  const defaultCurrency =
    store.currency_code || COUNTRY_DEFAULT_CURRENCY[country] || "BOB";
  const holder = String(store.payment_recipient_name || "").trim();
  const accepted = Array.isArray(store.accepted_payment_methods)
    ? store.accepted_payment_methods
    : [];
  const items: StorePaymentMethodConfig[] = [];

  if (store.payment_qr_url) {
    items.push({
      id: "legacy-qr",
      provider_code: "bo_qr_simple",
      category: "qr",
      label: country === "BO" ? "QR Simple (Bancos Bolivia)" : "Pago con QR",
      holder_name: holder,
      identifier_type: "qr_only",
      bank_name: store.payment_qr_bank_name || null,
      currency_code: defaultCurrency,
      qr_url: store.payment_qr_url,
      qr_expires_at: store.payment_qr_expires_at || null,
      active: accepted.length === 0 || accepted.includes("qr"),
    });
  }

  if (Array.isArray(store.payment_bank_accounts)) {
    const bankProviderCode =
      getPaymentProvidersForCountry(country).local.find(
        (p) => p.category === "bank_transfer",
      )?.code || "bo_bank_transfer";
    for (const raw of store.payment_bank_accounts as Array<
      Record<string, unknown>
    >) {
      items.push({
        id: String(raw.id || `legacy-bank-${items.length}`),
        provider_code: bankProviderCode,
        category: "bank_transfer",
        label:
          getPaymentProvider(bankProviderCode)?.label ||
          "Transferencia bancaria",
        holder_name: String(raw.holder_name || holder),
        holder_document_id: raw.holder_document_id
          ? String(raw.holder_document_id)
          : null,
        identifier_type: "account_number",
        identifier_value: String(raw.account_number || ""),
        bank_name: String(raw.bank_name || ""),
        account_type: String(raw.account_type || "Caja de ahorro"),
        currency_code: String(raw.currency_code || defaultCurrency),
        note: raw.note ? String(raw.note) : null,
        active: accepted.length === 0 || accepted.includes("bank_transfer"),
      });
    }
  }

  if (accepted.includes("cash")) {
    items.push({
      id: "legacy-cash",
      provider_code: "cash",
      category: "cash",
      label: "Efectivo / contra entrega",
      holder_name: holder,
      identifier_type: "none",
      currency_code: defaultCurrency,
      active: true,
    });
  }

  return items;
}
