import test from "node:test";
import assert from "node:assert/strict";
import { countries } from "../src/lib/registration.ts";
import {
  computePaymentMethodTrustScore,
  formatPaymentMethodLabel,
  getPaymentProvidersForCountry,
  resolveStorePaymentMethods,
  safePaymentMediaUrl,
  toOnboardLegacyMethods,
  validatePaymentMethodConfig,
} from "../src/lib/payment-methods.ts";

test("all 11 registration countries have local methods and international wallets including Takenos & Wallbit", () => {
  const countryCodes = Object.keys(countries);
  assert.equal(countryCodes.length, 11);

  for (const code of countryCodes) {
    const { local, international } = getPaymentProvidersForCountry(code);
    assert.ok(local.length >= 2, `${code} should have at least 2 local methods`);
    assert.ok(
      local.some((p) => p.code === "cash"),
      `${code} should include cash`,
    );
    assert.ok(
      international.some((p) => p.code === "intl_takenos"),
      `${code} should include Takenos`,
    );
    assert.ok(
      international.some((p) => p.code === "intl_wallbit"),
      `${code} should include Wallbit`,
    );
  }

  // Bolivia and Paraguay cannot receive via PayPal; Bolivia does not have Zelle or Wise receiving
  const boIntl = getPaymentProvidersForCountry("BO").international.map((p) => p.code);
  assert.ok(!boIntl.includes("intl_paypal"), "BO should not show PayPal");
  assert.ok(!boIntl.includes("intl_zelle"), "BO should not show Zelle");
  assert.ok(!boIntl.includes("intl_wise"), "BO should not show Wise");
  assert.ok(boIntl.includes("intl_takenos"));
  assert.ok(boIntl.includes("intl_wallbit"));
  assert.ok(boIntl.includes("intl_meru"));
  assert.ok(boIntl.includes("intl_airtm"));
  assert.ok(boIntl.includes("intl_binance_pay"));

  const pyIntl = getPaymentProvidersForCountry("PY").international.map((p) => p.code);
  assert.ok(!pyIntl.includes("intl_paypal"), "PY should not show PayPal");

  const veIntl = getPaymentProvidersForCountry("VE").international.map((p) => p.code);
  assert.ok(veIntl.includes("intl_zelle"), "VE should include Zelle");
  assert.ok(veIntl.includes("intl_paypal"), "VE should include PayPal");
});

test("trust score rewards bank accounts matching verified owner and warns on mismatched holder or harder-to-verify tags", () => {
  const qrPending = computePaymentMethodTrustScore(
    {
      provider_code: "bo_qr_simple",
      category: "qr",
      holder_name: "María López",
    },
    { recipientName: "Maria Lopez", recipientVerified: false },
  );
  assert.equal(qrPending.score, 10);
  assert.equal(qrPending.tier, "high");

  const bankVerified = computePaymentMethodTrustScore(
    {
      provider_code: "bo_bank_transfer",
      category: "bank_transfer",
      holder_name: "María López",
      holder_document_id: "6841230 LP",
    },
    { recipientName: "Maria Lopez", recipientVerified: true },
  );
  assert.equal(bankVerified.score, 10);
  assert.equal(bankVerified.tier, "high");
  assert.equal(bankVerified.matchesOwner, true);

  const wallbitVerified = computePaymentMethodTrustScore(
    {
      provider_code: "intl_wallbit",
      category: "digital_wallet",
      holder_name: "María López",
    },
    { recipientName: "Maria Lopez", recipientVerified: true },
  );
  assert.equal(wallbitVerified.score, 8);
  assert.equal(wallbitVerified.tier, "medium");

  const binanceVerified = computePaymentMethodTrustScore(
    {
      provider_code: "intl_binance_pay",
      category: "digital_wallet",
      holder_name: "María López",
    },
    { recipientName: "Maria Lopez", recipientVerified: true },
  );
  assert.equal(binanceVerified.score, 7);

  const mismatchedHolder = computePaymentMethodTrustScore(
    {
      provider_code: "intl_takenos",
      category: "digital_wallet",
      holder_name: "Carlos Tercero",
    },
    { recipientName: "Maria Lopez", recipientVerified: true },
  );
  assert.ok(mismatchedHolder.score <= 4);
  assert.equal(mismatchedHolder.tier, "caution");
  assert.equal(mismatchedHolder.matchesOwner, false);
});

test("validation enforces Wallbit $TAG, SPEI 18-digit CLABE, and required document IDs", () => {
  const badWallbit = validatePaymentMethodConfig({
    id: "1",
    provider_code: "intl_wallbit",
    category: "digital_wallet",
    label: "Wallbit",
    holder_name: "Ana Gómez",
    identifier_type: "tag",
    identifier_value: "anagomez",
    currency_code: "USD",
    active: true,
  });
  assert.match(badWallbit || "", /\$/);

  const okWallbit = validatePaymentMethodConfig({
    id: "1",
    provider_code: "intl_wallbit",
    category: "digital_wallet",
    label: "Wallbit",
    holder_name: "Ana Gómez",
    identifier_type: "tag",
    identifier_value: "$anagomez",
    currency_code: "USD",
    active: true,
  });
  assert.equal(okWallbit, null);

  const badSpei = validatePaymentMethodConfig({
    id: "2",
    provider_code: "mx_spei",
    category: "bank_transfer",
    label: "SPEI",
    holder_name: "Ana Gómez",
    bank_name: "BBVA",
    identifier_type: "clabe",
    identifier_value: "12345",
    currency_code: "MXN",
    active: true,
  });
  assert.match(badSpei || "", /18 dígitos/);

  const badChileBank = validatePaymentMethodConfig({
    id: "3",
    provider_code: "cl_bank_rut",
    category: "bank_transfer",
    label: "CuentaRUT",
    holder_name: "Ana Gómez",
    bank_name: "BancoEstado",
    identifier_type: "account_number",
    identifier_value: "12345678",
    holder_document_id: "",
    currency_code: "CLP",
    active: true,
  });
  assert.match(badChileBank || "", /RUT/);
});

test("legacy Bolivia store fields resolve cleanly and onboarding maps to legacy RPC categories", () => {
  const resolved = resolveStorePaymentMethods({
    country_code: "BO",
    currency_code: "BOB",
    payment_recipient_name: "Tienda Norte",
    payment_qr_url: "https://example.com/qr.png",
    payment_qr_bank_name: "BNB",
    payment_bank_accounts: [
      {
        id: "b1",
        bank_name: "BMSC",
        account_type: "Caja de ahorro",
        account_number: "4010-12345",
        currency_code: "BOB",
      },
    ],
    accepted_payment_methods: ["qr", "bank_transfer", "cash"],
  });

  assert.equal(resolved.length, 3);
  assert.equal(resolved[0].provider_code, "bo_qr_simple");
  assert.equal(resolved[1].provider_code, "bo_bank_transfer");
  assert.equal(resolved[2].provider_code, "cash");

  assert.equal(formatPaymentMethodLabel("intl_takenos"), "Takenos");
  assert.equal(formatPaymentMethodLabel("intl_wallbit"), "Wallbit");
  assert.equal(formatPaymentMethodLabel("pe_yape"), "Yape");

  const legacy = toOnboardLegacyMethods(["intl_takenos", "intl_wallbit", "cash"]);
  assert.deepEqual(legacy.sort(), ["bank_transfer", "cash"]);
});

test("safePaymentMediaUrl blocks javascript/data/insecure URLs and allows https or internal media routes", () => {
  assert.equal(safePaymentMediaUrl("javascript:alert(1)"), null);
  assert.equal(safePaymentMediaUrl("data:image/svg+xml,<svg/>"), null);
  assert.equal(safePaymentMediaUrl("http://evil.example/qr.png"), null);
  assert.equal(
    safePaymentMediaUrl("https://media.vendame.app/products/qr.webp"),
    "https://media.vendame.app/products/qr.webp",
  );
  assert.equal(
    safePaymentMediaUrl("/api/media/file?path=products/qr.webp"),
    "/api/media/file?path=products/qr.webp",
  );
});
