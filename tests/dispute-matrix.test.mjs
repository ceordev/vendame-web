import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const ids = {
  buyer: "11111111-1111-4111-8111-111111111111",
  seller: "22222222-2222-4222-8222-222222222222",
  store: "33333333-3333-4333-8333-333333333333",
  order: "77777777-7777-4777-8777-777777777777",
  product: "44444444-4444-4444-8444-444444444444",
  item: "88888888-8888-4888-8888-888888888888",
  variant: "99999999-9999-4999-8999-999999999999",
  variantItem: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  outsider: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  otherVariant: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  otherItem: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
};
const reasons = {
  buyer: [
    "productNotReceived",
    "wrongItem",
    "itemDamagedOrDefective",
    "counterfeit",
    "other",
  ],
  seller: [
    "buyerUnresponsive",
    "invalidDeliveryInformation",
    "buyerRequestedChange",
    "suspectedFraud",
    "abusiveBehavior",
    "other",
  ],
};
const kinds = [
  ["full_refund_no_return", false],
  ["partial_refund", false],
  ["return_full_refund", true],
  ["replacement", false],
  ["replacement", true],
  ["other", "buyer"],
  ["other", "seller"],
];
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
async function database() {
  const db = new PGlite();
  try {
    await db.exec(await read("./fixtures/dispute-schema.sql"));
    await db.exec(await read("./fixtures/dispute-functions.sql"));
    await db.exec(`
      create trigger sync_dispute_resolution_progress_trigger before update of status on dispute_resolution_proposals for each row execute function sync_dispute_resolution_progress();
      create trigger require_return_stock_decision_trigger before update of progress_status on dispute_resolution_proposals for each row execute function require_return_stock_decision();
      create trigger finalize_completed_dispute_resolution_trigger after update of progress_status on dispute_resolution_proposals for each row execute function finalize_completed_dispute_resolution();
      create trigger capture_resolution_currency before insert or update of currency,dispute_id on dispute_resolution_proposals for each row execute function capture_resolution_currency();
      create trigger capture_chat_event_currency before insert on chat_messages for each row execute function capture_chat_event_currency();
    `);
    for (const file of [
      "202612120009_order_tracking_events.sql",
      "202612120010_order_event_chronology.sql",
      "202612120011_dispute_agreement_guards.sql",
    ])
      await db.exec(await read("../supabase/migrations/" + file));
    await db.exec(`
      create trigger apply_return_stock_decision_trigger before update of status,stock_released_at on orders for each row execute function apply_return_stock_decision();
      create trigger restore_order_variant_stock_trigger after update of stock_released_at on orders for each row execute function restore_order_variant_stock();
      create trigger restore_returned_base_product_stock_trigger after update of status,stock_released_at on orders for each row execute function restore_returned_base_product_stock();
    `);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
const actor = (db, role) =>
  db.query("select set_config('test.user',$1,false)", [ids[role]]);
async function denied(db, fn, pattern = /./) {
  await db.exec("savepoint denied_action");
  try {
    await assert.rejects(fn, pattern);
  } finally {
    await db.exec(
      "rollback to savepoint denied_action;release savepoint denied_action",
    );
  }
}
async function seed(db, opener, reason, selected = false) {
  await actor(db, opener);
  await db.query("insert into stores(id,owner_id) values($1,$2)", [
    ids.store,
    ids.seller,
  ]);
  await db.query(
    "insert into products(id,title,stock) values($1,'Producto',5);",
    [ids.product],
  );
  await db.query("insert into product_variants(id,stock) values($1,1)", [
    ids.variant,
  ]);
  await db.query("insert into product_variants(id,stock) values($1,3)", [
    ids.otherVariant,
  ]);
  await db.query(
    "insert into orders(id,buyer_id,store_id,status,currency,total_amount,delivery_method,local_delivery_mode) values($1,$2,$3,'shipped','USD',170,'carrier','home_delivery')",
    [ids.order, ids.buyer, ids.store],
  );
  await db.query(
    "insert into order_items(id,order_id,product_id,quantity) values($1,$2,$3,2)",
    [ids.item, ids.order, ids.product],
  );
  await db.query(
    "insert into order_items(id,order_id,product_id,variant_id,quantity) values($1,$2,$3,$4,1)",
    [ids.variantItem, ids.order, ids.product, ids.variant],
  );
  await db.query(
    "insert into order_items(id,order_id,product_id,variant_id,quantity) values($1,$2,$3,$4,2)",
    [ids.otherItem, ids.order, ids.product, ids.otherVariant],
  );
  const result = await db.query(
    "select open_order_dispute($1,$2,$3::uuid[]) id",
    [
      ids.order,
      `${reason}: Detalles del problema`,
      selected ? [ids.variantItem] : [],
    ],
  );
  return result.rows[0].id;
}
async function propose(db, dispute, kind, needsReturn = false) {
  return (
    await db.query(
      "select propose_dispute_resolution_v2($1,$2,$3,'buyer',$4,'Condiciones de solución') id",
      [
        dispute,
        kind,
        kind === "partial_refund" ? 50 : null,
        needsReturn === true,
      ],
    )
  ).rows[0].id;
}
async function advance(db, id, kind, needsReturn, reporter) {
  const steps = [];
  if (needsReturn === true) {
    steps.push([
      "buyer",
      "return_shipped",
      () =>
        db.query(
          "select register_dispute_return($1,'GUIA-DEV','Transporte y fecha')",
          [id],
        ),
    ]);
    steps.push([
      "seller",
      "return_received",
      () =>
        db.query("select confirm_dispute_return_received_v2($1,true)", [id]),
    ]);
  }
  if (
    ["full_refund_no_return", "partial_refund", "return_full_refund"].includes(
      kind,
    )
  ) {
    steps.push([
      "seller",
      "refund_sent",
      () =>
        db.query("select register_dispute_refund($1,'TRANSFER-1',false)", [id]),
    ]);
    steps.push([
      "buyer",
      "completed",
      () =>
        db.query(
          "select advance_dispute_resolution($1,'confirm_refund_received')",
          [id],
        ),
    ]);
  } else if (kind === "replacement") {
    steps.push([
      "seller",
      "replacement_shipped",
      () =>
        db.query(
          "select register_dispute_replacement_v2($1,'GUIA-REP','Entrega acordada',false)",
          [id],
        ),
    ]);
    steps.push([
      "buyer",
      "completed",
      () =>
        db.query(
          "select advance_non_refund_dispute_resolution($1,'confirm_replacement_received')",
          [id],
        ),
    ]);
  } else {
    steps.push([
      reporter,
      "fulfillment_reported",
      () =>
        db.query(
          "select advance_non_refund_dispute_resolution($1,'report_other_fulfilled','REF-1','Acuerdo cumplido')",
          [id],
        ),
    ]);
    steps.push([
      reporter === "buyer" ? "seller" : "buyer",
      "completed",
      () =>
        db.query(
          "select advance_non_refund_dispute_resolution($1,'confirm_other_completed')",
          [id],
        ),
    ]);
  }
  for (const [role, next, call] of steps) {
    await actor(
      db,
      kind === "other" && next === "fulfillment_reported"
        ? "outsider"
        : role === "buyer"
          ? "seller"
          : "buyer",
    );
    await denied(db, call);
    await actor(db, role);
    await call();
    assert.equal(
      (
        await db.query(
          "select progress_status from dispute_resolution_proposals where id=$1",
          [id],
        )
      ).rows[0].progress_status,
      next,
    );
    const event = (
      await db.query(
        "select event_data from chat_messages where event_type='dispute_resolution_progress' order by created_at desc,id desc limit 1",
      )
    ).rows[0].event_data;
    assert.equal(event.progress_status, next);
    assert.equal(event.order_id, ids.order);
    assert.equal(event.currency, "USD");
  }
  return steps.length;
}
test("every reason × solution × proposing party × scope follows the real server RPCs", async (t) => {
  const db = await database();
  let cases = 0;
  try {
    for (const [opener, codes] of Object.entries(reasons))
      for (const reason of codes)
        await t.test(`${opener}: ${reason}`, async () => {
          for (const [kind, needsReturn] of kinds)
            for (const proposer of ["buyer", "seller"])
              for (const selected of [false, true]) {
                await db.exec("begin");
                try {
                  const dispute = await seed(db, opener, reason, selected);
                  await actor(db, "outsider");
                  await denied(
                    db,
                    () => propose(db, dispute, kind, needsReturn),
                    /access denied/i,
                  );
                  await actor(db, proposer);
                  const proposal = await propose(
                    db,
                    dispute,
                    kind,
                    needsReturn,
                  );
                  await denied(
                    db,
                    () =>
                      db.query("select respond_dispute_resolution($1,true)", [
                        proposal,
                      ]),
                    /other party/i,
                  );
                  await denied(
                    db,
                    () =>
                      db.query(
                        "select advance_dispute_resolution($1,'confirm_refund_received')",
                        [proposal],
                      ),
                    /not been accepted/i,
                  );
                  await actor(db, proposer === "buyer" ? "seller" : "buyer");
                  await db.query("select respond_dispute_resolution($1,true)", [
                    proposal,
                  ]);
                  await denied(
                    db,
                    () => propose(db, dispute, kind, needsReturn),
                    /acuerdo aceptado/,
                  );
                  await denied(db, () =>
                    db.query("select respond_dispute_resolution($1,true)", [
                      proposal,
                    ]),
                  );
                  const count = await advance(
                    db,
                    proposal,
                    kind,
                    needsReturn,
                    needsReturn,
                  );
                  const result = (
                    await db.query(
                      "select o.status as order_status,d.status as dispute_status from orders o join disputes d on d.order_id=o.id",
                    )
                  ).rows[0];
                  assert.equal(result.dispute_status, "closed");
                  assert.equal(
                    result.order_status,
                    ["full_refund_no_return", "return_full_refund"].includes(
                      kind,
                    )
                      ? "refunded"
                      : "completed",
                  );
                  assert.equal(
                    (
                      await db.query(
                        "select count(*)::integer n from chat_messages where event_type='dispute_resolution_progress'",
                      )
                    ).rows[0].n,
                    count,
                  );
                  assert.equal(
                    (
                      await db.query(
                        "select count(*)::integer n from chat_messages where event_type='order_received'",
                      )
                    ).rows[0].n,
                    0,
                  );
                  if (kind === "replacement") {
                    assert.equal(
                      (await db.query("select stock from products")).rows[0]
                        .stock,
                      selected ? 5 : needsReturn === true ? 5 : 3,
                    );
                    assert.equal(
                      (
                        await db.query(
                          "select stock from product_variants where id=$1",
                          [ids.variant],
                        )
                      ).rows[0].stock,
                      needsReturn === true ? 1 : 0,
                    );
                    assert.equal(
                      (
                        await db.query(
                          "select stock from product_variants where id=$1",
                          [ids.otherVariant],
                        )
                      ).rows[0].stock,
                      selected || needsReturn === true ? 3 : 1,
                    );
                  }
                  if (kind === "return_full_refund") {
                    assert.equal(
                      (await db.query("select stock from products")).rows[0]
                        .stock,
                      selected ? 5 : 7,
                    );
                    assert.equal(
                      (
                        await db.query(
                          "select stock from product_variants where id=$1",
                          [ids.variant],
                        )
                      ).rows[0].stock,
                      2,
                    );
                    assert.equal(
                      (
                        await db.query(
                          "select stock from product_variants where id=$1",
                          [ids.otherVariant],
                        )
                      ).rows[0].stock,
                      selected ? 3 : 5,
                    );
                  }
                  await denied(
                    db,
                    () => propose(db, dispute, kind, needsReturn),
                    /no longer active/i,
                  );
                  cases++;
                } catch (error) {
                  throw new Error(
                    `${reason}/${kind}/${needsReturn}/${proposer}/selected=${selected}: ${error.message}`,
                    { cause: error },
                  );
                } finally {
                  await db.exec("rollback");
                }
              }
        });
    assert.equal(cases, 308);
    t.diagnostic(
      `${cases} combinations checked with persisted events and role restrictions.`,
    );
  } finally {
    await db.close();
  }
});

test("rejection, superseding, insufficient stock and premature confirmations preserve the agreement", async () => {
  const db = await database();
  try {
    await db.exec("begin");
    const dispute = await seed(db, "buyer", "wrongItem", true);
    await actor(db, "seller");
    const old = await propose(db, dispute, "partial_refund");
    await actor(db, "buyer");
    await db.query("select respond_dispute_resolution($1,false)", [old]);
    const replaced = await propose(db, dispute, "partial_refund");
    const proposal = await propose(db, dispute, "replacement");
    assert.equal(
      (
        await db.query(
          "select status from dispute_resolution_proposals where id=$1",
          [replaced],
        )
      ).rows[0].status,
      "withdrawn",
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::integer n from chat_messages where event_type='dispute_resolution_withdrawn'",
        )
      ).rows[0].n,
      1,
    );
    await actor(db, "seller");
    await db.query("select respond_dispute_resolution($1,true)", [proposal]);
    await db.exec("update product_variants set stock=0");
    await denied(
      db,
      () =>
        db.query(
          "select register_dispute_replacement_v2($1,'GUIA-REP','Entrega',false)",
          [proposal],
        ),
      /inventario/,
    );
    await actor(db, "buyer");
    await denied(
      db,
      () =>
        db.query(
          "select advance_non_refund_dispute_resolution($1,'confirm_replacement_received')",
          [proposal],
        ),
      /stage/,
    );
    await actor(db, "seller");
    await db.query(
      "select register_dispute_replacement_v2($1,'GUIA-REP','Entrega',true)",
      [proposal],
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::integer n from inventory_stock_movements where movement_type='unregistered_replacement_entry'",
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (await db.query("select stock from product_variants")).rows[0].stock,
      0,
    );
    await denied(
      db,
      () =>
        db.query(
          "select register_dispute_replacement_v2($1,'GUIA-REP','Entrega',true)",
          [proposal],
        ),
      /stage/,
    );
    await actor(db, "buyer");
    await db.query(
      "select advance_non_refund_dispute_resolution($1,'confirm_replacement_received')",
      [proposal],
    );
    assert.equal(
      (await db.query("select status from orders")).rows[0].status,
      "completed",
    );
  } finally {
    await db.close();
  }
});

test("restock decisions apply only to affected products and never restore units twice", async () => {
  const db = await database();
  try {
    for (const kind of ["return_full_refund", "full_refund_no_return"])
      for (const restore of [false, true])
        for (const selected of [false, true]) {
          await db.exec("begin");
          try {
            const dispute = await seed(
              db,
              "buyer",
              "itemDamagedOrDefective",
              selected,
            );
            await actor(db, "seller");
            const proposal = await propose(db, dispute, kind);
            await actor(db, "buyer");
            await db.query("select respond_dispute_resolution($1,true)", [
              proposal,
            ]);
            if (kind === "return_full_refund") {
              await db.query(
                "select register_dispute_return($1,'GUIA-1','Fecha y transporte')",
                [proposal],
              );
              await actor(db, "seller");
              await db.query(
                "select confirm_dispute_return_received_v2($1,$2)",
                [proposal, restore],
              );
            }
            await actor(db, "seller");
            await db.query("select register_dispute_refund($1,'REF-1',$2)", [
              proposal,
              restore,
            ]);
            await actor(db, "buyer");
            await db.query(
              "select advance_dispute_resolution($1,'confirm_refund_received')",
              [proposal],
            );
            assert.equal(
              (await db.query("select stock from products")).rows[0].stock,
              restore && !selected ? 7 : 5,
            );
            assert.equal(
              (
                await db.query(
                  "select stock from product_variants where id=$1",
                  [ids.variant],
                )
              ).rows[0].stock,
              restore ? 2 : 1,
            );
            assert.equal(
              (
                await db.query(
                  "select stock from product_variants where id=$1",
                  [ids.otherVariant],
                )
              ).rows[0].stock,
              restore && !selected ? 5 : 3,
            );
            if (!restore)
              assert.equal(
                (await db.query("select stock_released_at from orders")).rows[0]
                  .stock_released_at,
                null,
              );
            await denied(db, () =>
              db.query(
                "select advance_dispute_resolution($1,'confirm_refund_received')",
                [proposal],
              ),
            );
          } finally {
            await db.exec("rollback");
          }
        }
  } finally {
    await db.close();
  }
});
