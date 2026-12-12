import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const buyer = "11111111-1111-4111-8111-111111111111";
const seller = "22222222-2222-4222-8222-222222222222";
const store = "33333333-3333-4333-8333-333333333333";
const order = "77777777-7777-4777-8777-777777777777";
async function database() {
  const db = new PGlite();
  await db.exec(`
    create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.user',true),'')::uuid$$;
    create table stores(id uuid primary key,owner_id uuid);
    create table orders(id uuid primary key,buyer_id uuid,store_id uuid,status text,currency text,delivery_method text,local_delivery_mode text,delivery_notes text);
    create table conversations(id uuid primary key default gen_random_uuid(),buyer_id uuid,store_id uuid,order_id uuid,created_at timestamptz default now(),unique(buyer_id,store_id));
    create table shipments(order_id uuid unique,carrier text,tracking_number text,estimated_delivery_text text,delivery_notes text,label_photo_url text,package_photo_url text);
    create table order_cancellations(order_id uuid,reason text,refund_amount numeric,status text);
    create table disputes(id uuid default gen_random_uuid(),order_id uuid unique,opened_by uuid,reason text,status text,mediator_id uuid,resolution_notes text,resolved_at timestamptz,updated_at timestamptz);
    create table dispute_resolution_proposals(dispute_id uuid,status text,progress_status text);
    create table chat_messages(id uuid default gen_random_uuid(),conversation_id uuid,sender_id uuid,content text,message_type text default 'user',event_type text,event_data jsonb default '{}',system_order_id uuid,is_read boolean,created_at timestamptz default now());
    create unique index chat_messages_order_event_unique on chat_messages(conversation_id,system_order_id,event_type) where message_type='system_event' and system_order_id is not null;
    alter table chat_messages enable row level security;
    create policy chat_messages_sender_insert on chat_messages for insert to authenticated with check(true);
    grant usage on schema auth to authenticated;
    grant select on conversations,stores to authenticated;
    grant insert on chat_messages to authenticated;
    create table order_items(id uuid,order_id uuid,product_id uuid,quantity integer,variant_name_snapshot text,variant_color_snapshot text);
    create table products(id uuid,title text);
    create table dispute_items(dispute_id uuid,order_item_id uuid);
  `);
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612120009_order_tracking_events.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(await readFile(new URL("../supabase/migrations/202612120010_order_event_chronology.sql", import.meta.url), "utf8"));
  await db.query("select set_config('test.user',$1,false)", [seller]);
  await db.query("insert into stores values($1,$2)", [store, seller]);
  return db;
}
async function create(db, id = order, status = "payment_received") {
  await db.query(
    "insert into orders values($1,$2,$3,$4,'BOB','carrier','home_delivery','Entrega acordada')",
    [id, buyer, store, status],
  );
}
async function events(db) {
  return (
    await db.query(
      "select event_type,event_data,system_order_id,content from chat_messages order by created_at,id",
    )
  ).rows;
}

test("order creation, preparation, delivery and receipt are durable and idempotent", async () => {
  const db = await database();
  try {
    await create(db, order, "pending_payment");
    await db.exec(
      "update orders set status='payment_received';update orders set status='processing';insert into shipments(order_id,carrier,tracking_number,estimated_delivery_text) select id,'Transporte','GUIA-42','Mañana' from orders;update orders set status='shipped';update orders set status='shipped';update orders set status='delivered';update orders set status='completed'",
    );
    const rows = await events(db);
    assert.deepEqual(
      rows.map((x) => x.event_type),
      [
        "order_created",
        "order_payment_received",
        "order_processing",
        "order_shipped",
        "order_delivered",
        "order_received",
        "order_completed",
      ],
    );
    assert.equal(rows[3].event_data.tracking_number, "GUIA-42");
    assert.ok(
      rows.every(
        (x) => x.system_order_id === order && x.event_data.order_id === order,
      ),
    );
  } finally {
    await db.close();
  }
});
test("older orders still append to the buyer/store chat after another order becomes its context", async () => {
  const db = await database();
  try {
    await create(db);
    const second = "99999999-9999-4999-8999-999999999999";
    await create(db, second);
    await db.query("update conversations set order_id=$1", [second]);
    await db.query(
      "insert into order_cancellations values($1,'Cambio de planes',170,'pending_direct_refund')",
      [order],
    );
    await db.query("update orders set status='cancelled' where id=$1", [order]);
    await db.query("update orders set status='refunded' where id=$1", [order]);
    const rows = await events(db);
    assert.deepEqual(
      rows.slice(2).map((x) => x.event_type),
      ["order_cancelled", "order_refunded"],
    );
    assert.equal(rows[2].event_data.reason, "Cambio de planes");
    assert.equal(rows[2].event_data.amount, 170);
    assert.equal(
      (await db.query("select count(*)::integer n from conversations")).rows[0]
        .n,
      1,
    );
  } finally {
    await db.close();
  }
});
test("tracking corrections append snapshots and leave the original dispatch intact", async () => {
  const db = await database();
  try {
    await create(db);
    await db.query(
      "insert into shipments(order_id,tracking_number) values($1,'ORIGINAL')",
      [order],
    );
    await db.exec(
      "update orders set status='shipped';update shipments set tracking_number='CORREGIDO';update shipments set tracking_number='CORREGIDO'",
    );
    const rows = await events(db);
    assert.equal(rows[1].event_data.tracking_number, "ORIGINAL");
    assert.equal(rows[2].event_type, "shipment_updated");
    assert.equal(rows[2].event_data.tracking_number, "CORREGIDO");
    assert.equal(rows.length, 3);
  } finally {
    await db.close();
  }
});
test("active disputes block receipt and dispatch, while agreement completion never claims a delivery", async () => {
  const db = await database();
  try {
    await create(db);
    await db.query(
      "insert into disputes(order_id,status) values($1,'chat_resolution')",
      [order],
    );
    await assert.rejects(
      db.exec("update orders set status='shipped'"),
      /reclamo/,
    );
    await assert.rejects(
      db.exec("update orders set status='completed'"),
      /reclamo/,
    );
    await db.exec(
      "update disputes set status='closed';update orders set status='shipped';insert into dispute_resolution_proposals select id,'accepted','completed' from disputes;update orders set status='completed'",
    );
    const rows = await events(db);
    assert.ok(!rows.some((x) => x.event_type === "order_received"));
    assert.equal(rows.at(-1).event_type, "order_completed");
  } finally {
    await db.close();
  }
});
test("chat clients can send normal messages but cannot forge order events", async () => {
  const db = await database();
  try {
    await create(db);
    await db.exec("set role authenticated");
    await db.query(
      "insert into chat_messages(conversation_id,sender_id,content) select id,$1,'Mensaje normal' from conversations",
      [seller],
    );
    await assert.rejects(
      db.query(
        "insert into chat_messages(conversation_id,sender_id,content,message_type,event_type) select id,$1,'Pago falso','system_event','order_payment_received' from conversations",
        [seller],
      ),
      /row-level security/,
    );
    await assert.rejects(
      db.query(
        'insert into chat_messages(conversation_id,sender_id,event_data) select id,$1,\'{"order_id":"fake"}\' from conversations',
        [seller],
      ),
      /row-level security/,
    );
  } finally {
    await db.close();
  }
});
test("a claim cannot overwrite an active claim or an existing chat snapshot", async () => {
  const db = await database();
  try {
    await create(db);
    await db.query("select open_order_dispute($1,'Producto dañado','{}')", [
      order,
    ]);
    await assert.rejects(
      db.query("select open_order_dispute($1,'Otro motivo','{}')", [order]),
      /ya tiene un reclamo/,
    );
    await db.exec("update disputes set status='closed'");
    await db.query("select open_order_dispute($1,'Nueva incidencia','{}')", [
      order,
    ]);
    const rows = (await events(db)).filter(
      (x) => x.event_type === "dispute_opened",
    );
    assert.equal(rows.length, 2);
    assert.equal(rows[0].event_data.reason, "Producto dañado");
    assert.equal(rows[1].event_data.reason, "Nueva incidencia");
  } finally {
    await db.close();
  }
});
