import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("admin allowance is audited, applies to shared quotas, and preserves paid plans and existing products", async (t) => {
  const db = new PGlite();
  const user = "11111111-1111-4111-8111-111111111111",
    store = "33333333-3333-4333-8333-333333333333",
    paid = "44444444-4444-4444-8444-444444444444",
    plan = "55555555-5555-4555-8555-555555555555";
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.user',true),'')::uuid$$;
      create function admin_require() returns void language plpgsql as $$begin if current_setting('test.admin',true) is distinct from 'true' then raise exception 'Acceso exclusivo para administradores' using errcode='42501';end if;end$$;
      create table commerce_settings(key text primary key,value jsonb not null,description text not null,updated_by uuid,updated_at timestamptz not null default now());
      create table admin_audit_log(id uuid default gen_random_uuid(),actor_id uuid not null,action text not null,entity_id uuid not null,details jsonb not null,created_at timestamptz default now());
      create table stores(id uuid primary key,owner_id uuid);
      create table products(id uuid primary key default gen_random_uuid(),store_id uuid,is_visible boolean default true,title text);
      create table subscription_plans(id uuid primary key,active boolean,product_limit integer);
      create table seller_subscriptions(store_id uuid,plan_id uuid,status text,starts_at timestamptz,ends_at timestamptz);
      create table store_product_limit_overrides(store_id uuid primary key,product_limit integer,expires_at timestamptz);
    `);
    await db.exec(
      await readFile(
        new URL("./fixtures/product-quota-functions.sql", import.meta.url),
        "utf8",
      ),
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612120012_admin_free_product_limit.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query("select set_config('test.user',$1,false)", [user]);
    const get = async () =>
      (await db.query("select admin_get_free_product_limit() value")).rows[0]
        .value;
    const set = (value) =>
      db.query("select admin_set_free_product_limit($1)", [value]);
    const quota = async () =>
      (await db.query("select get_my_product_quota() value")).rows[0].value;
    await t.test(
      "only administrators read and change the allowance; invalid limits cannot change configuration",
      async () => {
        await assert.rejects(get, /administradores/);
        await assert.rejects(() => set(20), /administradores/);
        await db.exec("select set_config('test.admin','true',false)");
        assert.equal(await get(), 10);
        for (const value of [null, -1, 0, 10001])
          await assert.rejects(() => set(value), /límite entero/);
        assert.equal(
          (await db.query("select count(*)::integer n from commerce_settings"))
            .rows[0].n,
          0,
        );
        await set(4);
        await set(4);
        let logs = (await db.query("select * from admin_audit_log")).rows;
        assert.equal(logs.length, 1);
        assert.equal(logs[0].actor_id, user);
        assert.deepEqual(logs[0].details, {
          setting: "free_product_limit",
          previous_limit: 10,
          limit: 4,
        });
        await set(10000);
        assert.equal(await get(), 10000);
        await set(6);
        assert.equal(await get(), 6);
      },
    );
    await t.test(
      "lowering the allowance preserves edits but prevents new active listings and reactivation",
      async () => {
        await db.query("insert into stores values($1,$2)", [store, user]);
        await db.query(
          "insert into products(store_id,title) select $1,'Producto '||n from generate_series(1,5) n",
          [store],
        );
        await db.query(
          "insert into products(store_id,is_visible) values($1,false),($1,false)",
          [store],
        );
        assert.deepEqual(await quota(), {
          store_id: store,
          limit: 6,
          used: 5,
          remaining: 1,
          source: "free",
        });
        await set(3);
        await db.exec(
          "update products set is_visible=true,title='Editado' where id=(select id from products where is_visible limit 1)",
        );
        assert.equal((await quota()).used, 5);
        assert.equal((await quota()).remaining, 0);
        await assert.rejects(
          () => db.query("insert into products(store_id) values($1)", [store]),
          /límite de 3/,
        );
        await db.query(
          "insert into products(store_id,is_visible) values($1,false)",
          [store],
        );
        await db.exec(
          "update products set is_visible=false where id in (select id from products where is_visible limit 3)",
        );
        await db.query("insert into products(store_id) values($1)", [store]);
        assert.equal((await quota()).used, 3);
        await assert.rejects(
          () =>
            db.exec(
              "update products set is_visible=true where id=(select id from products where not is_visible limit 1)",
            ),
          /límite de 3/,
        );
      },
    );
    await t.test(
      "Pro and store exceptions keep precedence; expiry falls back to the configured free allowance",
      async () => {
        await db.query("insert into subscription_plans values($1,true,125)", [
          plan,
        ]);
        await db.query(
          "insert into seller_subscriptions values($1,$2,'active',now()-interval '1 day',now()+interval '1 month')",
          [paid, plan],
        );
        const effective = async () =>
          (await db.query("select effective_store_product_limit($1) n", [paid]))
            .rows[0].n;
        assert.equal(await effective(), 125);
        await db.query(
          "insert into store_product_limit_overrides values($1,8,null)",
          [paid],
        );
        assert.equal(await effective(), 8);
        await db.exec(
          "update store_product_limit_overrides set expires_at=now()-interval '1 day'",
        );
        assert.equal(await effective(), 125);
        await db.exec(
          "update seller_subscriptions set ends_at=now()-interval '1 hour'",
        );
        assert.equal(await effective(), 3);
        await set(7);
        assert.equal(await effective(), 7);
        assert.equal((await quota()).limit, 7);
      },
    );
  } finally {
    await db.close();
  }
});
