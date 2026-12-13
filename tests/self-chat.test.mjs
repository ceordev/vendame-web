import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
test("self chat is rejected in the database, including upserts and legacy threads", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;
      create table stores(id uuid primary key,owner_id uuid not null);
      create table conversations(id uuid primary key default gen_random_uuid(),buyer_id uuid not null,store_id uuid references stores,product_id uuid,order_id uuid,unique(buyer_id,store_id));
      create table chat_messages(id uuid primary key default gen_random_uuid(),conversation_id uuid references conversations,content text);
      insert into stores values('${id(1)}','${id(10)}');
      insert into conversations(id,buyer_id,store_id) values('${id(20)}','${id(10)}','${id(1)}');
      insert into chat_messages(id,conversation_id,content) values('${id(30)}','${id(20)}','Historical self message');
      create function get_or_create_conversation(p_buyer_id uuid,p_store_id uuid,p_product_id uuid default null,p_order_id uuid default null) returns uuid language plpgsql security definer as $$
      declare v_id uuid;begin
        insert into conversations(buyer_id,store_id,product_id,order_id) values(p_buyer_id,p_store_id,p_product_id,p_order_id)
        on conflict(buyer_id,store_id) do update set product_id=coalesce(excluded.product_id,conversations.product_id),order_id=coalesce(excluded.order_id,conversations.order_id)
        returning id into v_id;return v_id;end;$$;
      grant usage on schema public to authenticated;
      grant all on stores,conversations,chat_messages to authenticated;`);
    await db.exec(
      await readFile(
        "supabase/migrations/202612120018_prevent_self_chat.sql",
        "utf8",
      ),
    );
    await db.exec("set role authenticated");
    const rejected = async (sql) =>
      assert.rejects(db.exec(sql), (error) => error.code === "23514");
    await t.test(
      "a direct insert and RPC upsert reject the stores own owner",
      async () => {
        await rejected(
          `insert into conversations(buyer_id,store_id) values('${id(10)}','${id(1)}')`,
        );
        await rejected(
          `select get_or_create_conversation('${id(10)}','${id(1)}')`,
        );
        assert.equal(
          (await db.query("select count(*)::int as total from conversations"))
            .rows[0].total,
          1,
        );
      },
    );
    await t.test(
      "legacy history is retained but new self messages are rejected",
      async () => {
        await rejected(
          `insert into chat_messages(conversation_id,content) values('${id(20)}','New self message')`,
        );
        assert.equal(
          (await db.query("select count(*)::int as total from chat_messages"))
            .rows[0].total,
          1,
        );
      },
    );
    await t.test(
      "normal buyer-store conversations still work and cannot be reassigned into self chat",
      async () => {
        const row = (
          await db.query(
            `select get_or_create_conversation('${id(11)}','${id(1)}') as id`,
          )
        ).rows[0];
        await db.exec(
          `insert into chat_messages(id,conversation_id,content) values('${id(31)}','${row.id}','Normal conversation')`,
        );
        assert.equal(
          (
            await db.query(
              `select get_or_create_conversation('${id(11)}','${id(1)}') as id`,
            )
          ).rows[0].id,
          row.id,
        );
        await rejected(
          `update conversations set buyer_id='${id(10)}' where id='${row.id}'`,
        );
        await rejected(
          `update chat_messages set conversation_id='${id(20)}' where id='${id(31)}'`,
        );
      },
    );
  } finally {
    await db.close();
  }
});
