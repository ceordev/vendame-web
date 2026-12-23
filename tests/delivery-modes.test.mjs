import { test } from "node:test";
import assert from "node:assert/strict";
import { countries } from "../src/lib/registration.ts";
import {
  AGENCY_ADDRESS_PREFIX,
  HOME_COURIER_ADDRESS_PREFIX,
  describeCarrierDeliveryMode,
  formatCarrierAddressForStorage,
  getCountryCarrierCopy,
  normalizeStoreDeliveryOptions,
} from "../src/lib/delivery-modes.ts";
import { getPaymentProvidersForCountry } from "../src/lib/payment-methods.ts";

test("all 11 countries have complete localized carrier home & agency copy, cities, currency, and payment methods", () => {
  const entries = Object.entries(countries);
  assert.equal(entries.length, 11);
  for (const [code, country] of entries) {
    const copy = getCountryCarrierCopy(code);
    assert.ok(copy.homeLabel.trim().length >= 8, `${code}: homeLabel`);
    assert.ok(copy.homeHint.trim().length >= 10, `${code}: homeHint`);
    assert.ok(copy.homeAddressLabel.trim().length >= 10, `${code}: homeAddressLabel`);
    assert.ok(copy.homeAddressPlaceholder.trim().length >= 10, `${code}: homeAddressPlaceholder`);
    assert.ok(copy.agencyLabel.trim().length >= 8, `${code}: agencyLabel`);
    assert.ok(copy.agencyHint.trim().length >= 10, `${code}: agencyHint`);
    assert.ok(copy.agencyAddressLabel.trim().length >= 10, `${code}: agencyAddressLabel`);
    assert.ok(copy.agencyAddressPlaceholder.trim().length >= 10, `${code}: agencyAddressPlaceholder`);
    assert.ok(copy.agencyNotice.includes("no llega a domicilio"), `${code}: agencyNotice clarifies non-door delivery`);

    assert.ok(country.cities.length >= 6, `${code}: has principal cities`);
    assert.ok(country.name.length >= 4, `${code}: country name`);

    const { local, international } = getPaymentProvidersForCountry(code);
    assert.ok(local.length >= 2, `${code}: has local payment providers`);
    assert.ok(local.some((p) => p.code === "cash"), `${code}: has cash payment option`);
    assert.ok(international.length >= 2, `${code}: has international wallets`);
  }
});

test("unknown or international country codes fall back safely to generic carrier copy and Spanish region names", () => {
  const dn = new Intl.DisplayNames(["es"], { type: "region" });
  for (const code of ["US", "ES", "CA", "JP"]) {
    const copy = getCountryCarrierCopy(code);
    assert.equal(copy.homeLabel, "Courier nacional a domicilio");
    assert.ok(copy.agencyNotice.includes("no llega a domicilio"));
    assert.notEqual(dn.of(code), code);
  }
});

test("normalizeStoreDeliveryOptions expands legacy carrier without duplicates and preserves custom selections", () => {
  assert.deepEqual(
    normalizeStoreDeliveryOptions(["local_delivery", "carrier"]),
    ["local_delivery", "carrier_home", "carrier_agency"],
  );
  assert.deepEqual(
    normalizeStoreDeliveryOptions(["carrier_agency", "store_pickup"]),
    ["carrier_agency", "store_pickup"],
  );
  assert.deepEqual(normalizeStoreDeliveryOptions([]), [
    "local_delivery",
    "store_pickup",
    "pickup",
    "carrier_home",
    "carrier_agency",
  ]);
});

test("carrier address formatting and description distinguish agency pickup from home courier without double-prefixing", () => {
  const agency = formatCarrierAddressForStorage(
    "carrier_agency",
    "Terminal Bimodal",
  );
  assert.equal(agency, `${AGENCY_ADDRESS_PREFIX}Terminal Bimodal`);
  assert.equal(
    formatCarrierAddressForStorage("carrier_agency", agency),
    agency,
  );
  assert.equal(
    describeCarrierDeliveryMode("carrier", "home_delivery", agency),
    "Encomienda / retiro en agencia o terminal",
  );

  const home = formatCarrierAddressForStorage(
    "carrier_home",
    "Av. Banzer km 4",
  );
  assert.equal(home, `${HOME_COURIER_ADDRESS_PREFIX}Av. Banzer km 4`);
  assert.equal(formatCarrierAddressForStorage("carrier_home", home), home);
  assert.equal(
    describeCarrierDeliveryMode("carrier", "home_delivery", home),
    "Courier nacional a domicilio",
  );

  assert.equal(
    describeCarrierDeliveryMode("carrier", "home_delivery", "Dirección vieja"),
    "Envío nacional / encomienda",
  );
  assert.equal(
    describeCarrierDeliveryMode("local_delivery", "store_pickup", null),
    "Recojo en tienda / punto",
  );
  assert.equal(
    describeCarrierDeliveryMode("pickup", "home_delivery", null),
    "Encuentro en persona",
  );
});
