import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";
function load(file) {
  const module = { exports: {} };
  const local = createRequire(file);
  const source = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  new Function("require", "module", "exports", source)(
    (name) =>
      name.startsWith(".")
        ? load(resolve(dirname(file), name + ".ts"))
        : local(name),
    module,
    module.exports,
  );
  return module.exports;
}
const { getOrderSteps } = load(resolve("src/lib/order-progress.ts"));
const order = (changes) => ({
  status: "payment_received",
  delivery_method: "carrier",
  local_delivery_mode: "home_delivery",
  shipments: [],
  order_cancellations: [],
  disputes: [],
  ...changes,
});
const claim = (type, progress, changes = {}) => ({
  status: "chat_resolution",
  dispute_resolution_proposals: [
    {
      status: "accepted",
      resolution_type: type,
      progress_status: progress,
      ...changes,
    },
  ],
});
test("ordinary completed purchases show payment, dispatch and confirmed completion", () => {
  assert.deepEqual(
    getOrderSteps(order({ status: "completed" }), []).map((s) => [
      s.key,
      s.done,
    ]),
    [
      ["payment", true],
      ["shipping", true],
      ["completed", true],
    ],
  );
  assert.ok(
    getOrderSteps(order({ status: "pending_payment" }), []).every(
      (s) => !s.done,
    ),
  );
});
test("shipping labels distinguish transport, home delivery, meeting and store collection", () => {
  for (const [method, local, title] of [
    ["carrier", "home_delivery", "Pedido despachado"],
    ["local_delivery", "home_delivery", "En camino a tu domicilio"],
    ["pickup", "home_delivery", "Listo para el encuentro"],
    ["local_delivery", "store_pickup", "Listo para recoger"],
  ]) {
    const step = getOrderSteps(
      order({
        status: "shipped",
        delivery_method: method,
        local_delivery_mode: local,
      }),
      [],
    )[1];
    assert.equal(step.title, title);
    assert.equal(step.done, true);
  }
});
test("refunds and replacement settlements never invent an original dispatch or delivery", () => {
  for (const [type, status] of [
    ["partial_refund", "completed"],
    ["full_refund_no_return", "refunded"],
    ["replacement", "completed"],
    ["other", "completed"],
  ]) {
    const steps = getOrderSteps(
      order({ status, disputes: [claim(type, "completed")] }),
      [],
    );
    assert.equal(
      steps.some((s) => s.key === "shipping"),
      false,
    );
    assert.equal(
      steps.some((s) => s.key === "completed"),
      false,
    );
    assert.ok(steps.every((s) => s.done));
  }
});
test("a real original dispatch remains visible even after a refund", () => {
  const steps = getOrderSteps(
    order({
      status: "refunded",
      disputes: [claim("full_refund_no_return", "completed")],
    }),
    [{ event_type: "order_shipped" }],
  );
  assert.equal(steps.find((s) => s.key === "shipping").done, true);
});
test("return receipt does not mark the refund sent or received ahead of time", () => {
  const steps = getOrderSteps(
    order({ disputes: [claim("return_full_refund", "return_received")] }),
    [],
  );
  assert.equal(steps.find((s) => s.key === "return_shipped").done, true);
  assert.equal(steps.find((s) => s.key === "return_received").done, true);
  assert.equal(steps.find((s) => s.key === "refund_sent").done, false);
  assert.equal(steps.find((s) => s.key === "refund_received").done, false);
});
test("replacement returns appear only when the accepted agreement requires the original", () => {
  for (const requiresReturn of [false, true]) {
    const steps = getOrderSteps(
      order({
        disputes: [
          claim("replacement", "replacement_shipped", {
            replacement_requires_return: requiresReturn,
          }),
        ],
      }),
      [],
    );
    assert.equal(
      steps.some((s) => s.key === "return_received"),
      requiresReturn,
    );
    assert.equal(steps.find((s) => s.key === "replacement_shipped").done, true);
    assert.equal(
      steps.find((s) => s.key === "replacement_received").done,
      false,
    );
  }
});
test("paid cancellations wait for both refund registration and buyer confirmation", () => {
  const row = {
    refund_amount: 25,
    reason: "Cancelación acordada",
    direct_refund_sent_at: "2026-12-12",
  };
  const steps = getOrderSteps(
    order({ status: "cancelled", order_cancellations: [row] }),
    [],
  );
  assert.equal(steps.find((s) => s.key === "refund_sent").done, true);
  assert.equal(steps.find((s) => s.key === "refund_received").done, false);
  const unpaid = getOrderSteps(
    order({ status: "cancelled", order_cancellations: [{ refund_amount: 0 }] }),
    [],
  );
  assert.deepEqual(
    unpaid.map((s) => s.key),
    ["cancelled"],
  );
});
test("a rejected proposal returns to finding a solution, without claiming an accepted agreement", () => {
  const steps = getOrderSteps(
    order({
      disputes: [
        {
          status: "chat_resolution",
          dispute_resolution_proposals: [{ status: "rejected" }],
        },
      ],
    }),
    [],
  );
  assert.equal(steps.find((s) => s.key === "proposal").done, false);
  assert.equal(steps.find((s) => s.key === "agreement").done, false);
});
