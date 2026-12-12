import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
const module = { exports: {} };
const source = ts.transpileModule(readFileSync("src/lib/disputes.ts", "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
new Function("require", "module", "exports", source)(
  createRequire(import.meta.url),
  module,
  module.exports,
);
const {
  buyerDisputeReasons,
  sellerDisputeReasons,
  disputeReasonOptions,
  buildDisputeReason,
  formatDisputeReason,
} = module.exports;
test("all app reason keys round-trip with descriptions and stay separated by role", () => {
  for (const buyer of [true, false]) {
    const reasons = buyer ? buyerDisputeReasons : sellerDisputeReasons;
    assert.deepEqual(disputeReasonOptions(buyer), Object.entries(reasons));
    for (const [code, label] of Object.entries(reasons)) {
      const raw = buildDisputeReason(
        code,
        "  Detalles: conserva el resto del texto  ",
        buyer,
      );
      assert.equal(raw, `${code}: Detalles: conserva el resto del texto`);
      assert.equal(
        formatDisputeReason(raw),
        `${label}: Detalles: conserva el resto del texto`,
      );
    }
  }
  assert.throws(() =>
    buildDisputeReason("buyerUnresponsive", "Descripción válida", true),
  );
  assert.throws(() =>
    buildDisputeReason("productNotReceived", "Descripción válida", false),
  );
  for (const code of ["__proto__", "toString", "unknown"])
    assert.throws(() => buildDisputeReason(code, "Descripción válida", true));
  for (const details of ["   ", "1234", "a".repeat(1001)])
    assert.throws(() => buildDisputeReason("other", details, true));
});
test("existing free-text claims and unknown historical keys remain readable", () => {
  for (const raw of [
    "El artículo llegó roto",
    "Otro motivo: detalle libre",
    "unknown: descripción antigua",
  ])
    assert.equal(formatDisputeReason(raw), raw);
  assert.equal(
    formatDisputeReason("wrongItem"),
    "Producto diferente al publicado",
  );
});
