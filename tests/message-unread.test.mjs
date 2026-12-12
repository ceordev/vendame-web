import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
test("unread totals are private, exclude own/read messages, and separate purchases from store conversations", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.user',true),'')::uuid$$;
      create table stores(id uuid primary key,owner_id uuid);
      create table conversations(id uuid primary key,store_id uuid references stores,buyer_id uuid);
      create table chat_messages(id uuid primary key default gen_random_uuid(),conversation_id uuid references conversations,sender_id uuid,is_read boolean not null default false);
      insert into stores values('${id(101)}','${id(1)}'),('${id(103)}','${id(3)}');
      insert into conversations values('${id(201)}','${id(101)}','${id(2)}'),('${id(202)}','${id(103)}','${id(1)}'),('${id(203)}','${id(103)}','${id(4)}');`);
    for (const [conversation, sender, count] of [
      [201, 2, 2],
      [201, 1, 5],
      [202, 3, 3],
      [202, 1, 1],
      [203, 4, 7],
      [203, 3, 2],
    ])
      await db.exec(
        `insert into chat_messages(conversation_id,sender_id) select '${id(conversation)}','${id(sender)}' from generate_series(1,${count});`,
      );
    await db.exec(
      `insert into chat_messages(conversation_id,sender_id,is_read) values('${id(201)}','${id(2)}',true);`,
    );
    await db.exec(
      await readFile(
        "supabase/migrations/202612120017_chat_unread_counts.sql",
        "utf8",
      ),
    );
    const login = async (n) => {
      await db.exec(
        `reset role;select set_config('test.user','${id(n)}',false);set role authenticated;`,
      );
    };
    const counts = async () =>
      (await db.query("select get_my_chat_unread_counts() as counts")).rows[0]
        .counts;
    await t.test(
      "the same account has independent buyer and seller counters",
      async () => {
        for (const [user, expected] of [
          [1, { total: 5, buyer: 3, seller: 2 }],
          [2, { total: 5, buyer: 5, seller: 0 }],
          [3, { total: 8, buyer: 0, seller: 8 }],
          [4, { total: 2, buyer: 2, seller: 0 }],
          [5, { total: 0, buyer: 0, seller: 0 }],
        ]) {
          await login(user);
          assert.deepEqual(await counts(), expected);
        }
      },
    );
    await t.test(
      "confirming read messages clears only the recipients counters",
      async () => {
        await db.exec(
          `reset role;update chat_messages set is_read=true where (conversation_id='${id(201)}' and sender_id='${id(2)}') or (conversation_id='${id(202)}' and sender_id='${id(3)}');`,
        );
        await login(1);
        assert.deepEqual(await counts(), { total: 0, buyer: 0, seller: 0 });
        await login(2);
        assert.equal((await counts()).total, 5);
      },
    );
    await t.test(
      "guests cannot call the RPC and users cannot read underlying private tables",
      async () => {
        await db.exec("reset role;set role anon;");
        await assert.rejects(counts, /permission denied/);
        await login(5);
        await assert.rejects(
          db.query("select * from chat_messages"),
          /permission denied/,
        );
        await db.exec(
          "reset role;select set_config('test.user','',false);set role authenticated;",
        );
        assert.deepEqual(await counts(), { total: 0, buyer: 0, seller: 0 });
      },
    );
  } finally {
    await db.close();
  }
});
