import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("free defaults to 6 products and 2 variants; Pro defaults to 4 variants and admin controls both", async () => {
  const db = new PGlite();
  const user = "11111111-1111-4111-8111-111111111111",
    store = "33333333-3333-4333-8333-333333333333",
    plan = "55555555-5555-4555-8555-555555555555",
    product = "66666666-6666-4666-8666-666666666666";
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create type public.product_condition as enum ('new','used','refurbished');
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.user',true),'')::uuid$$;
      create function admin_require() returns void language plpgsql as $$begin if current_setting('test.admin',true) is distinct from 'true' then raise exception 'Acceso exclusivo para administradores' using errcode='42501';end if;end$$;
      create table commerce_settings(key text primary key,value jsonb not null,description text not null,updated_by uuid,updated_at timestamptz not null default now());
      create table admin_audit_log(id uuid default gen_random_uuid(),actor_id uuid not null,action text not null,entity_id uuid not null,details jsonb not null,created_at timestamptz default now());
      create table stores(id uuid primary key,owner_id uuid);
      create table products(id uuid primary key default gen_random_uuid(),store_id uuid,is_visible boolean default true,title text,description text,price numeric,category text,condition public.product_condition default 'new',stock integer default 1,shipping_cost numeric default 0,allows_national_shipping boolean default false,is_unique_item boolean default false,available_colors text[] default '{}');
      create table product_images(id uuid primary key default gen_random_uuid(),product_id uuid,url text,position integer,is_primary boolean);
      create table product_variants(id uuid primary key default gen_random_uuid(),product_id uuid,name text,color text,available_colors text[],description text,image_url text,price numeric,stock integer,position integer,is_active boolean default true);
      create table subscription_plans(id uuid primary key,active boolean,product_limit integer);
      create table seller_subscriptions(store_id uuid,plan_id uuid,status text,starts_at timestamptz,ends_at timestamptz);
      create table store_product_limit_overrides(store_id uuid primary key,product_limit integer,expires_at timestamptz);
    `);
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612140001_free_quota_and_variant_limits.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query("select set_config('test.user',$1,false)", [user]);
    await db.query("select set_config('test.admin','true',false)");
    await db.query("insert into stores values($1,$2)", [store, user]);
    await db.query("insert into products(id,store_id,title) values($1,$2,'Producto base')", [product, store]);

    const freeLimits = (await db.query("select admin_get_free_plan_limits() v")).rows[0].v;
    assert.deepEqual(freeLimits, { product_limit: 6, variant_limit: 2 });

    const freeQuota = (await db.query("select get_my_product_quota() v")).rows[0].v;
    assert.equal(freeQuota.limit, 6);
    assert.equal(freeQuota.variant_limit, 2);

    const baseProduct = {
      title: "Zapatillas urbanas",
      description: "Zapatillas cómodas de prueba",
      price: 120,
      category: "Moda",
      condition: "new",
      stock: 5,
      shipping_cost: 0,
      allows_national_shipping: false,
      is_unique_item: false,
      is_visible: true,
      available_colors: [],
    };
    const mkVariant = (n) => ({
      name: `Talla ${n}`,
      price: 120,
      stock: 2,
      available_colors: [],
    });

    // Free allows 2 variants, rejects 3
    await db.query("select save_my_product_editor($1,$2,$3,$4)", [
      product,
      JSON.stringify(baseProduct),
      JSON.stringify(["https://example.test/1.jpg"]),
      JSON.stringify([mkVariant(1), mkVariant(2)]),
    ]);
    await assert.rejects(
      () =>
        db.query("select save_my_product_editor($1,$2,$3,$4)", [
          product,
          JSON.stringify(baseProduct),
          JSON.stringify(["https://example.test/1.jpg"]),
          JSON.stringify([mkVariant(1), mkVariant(2), mkVariant(3)]),
        ]),
      /hasta 2 variantes/,
    );

    // Pro subscription enables 4 variants by default
    await db.query("insert into subscription_plans(id,active,product_limit) values($1,true,100)", [plan]);
    await db.query(
      "insert into seller_subscriptions values($1,$2,'active',now()-interval '1 day',now()+interval '1 month')",
      [store, plan],
    );
    const proQuota = (await db.query("select get_my_product_quota() v")).rows[0].v;
    assert.equal(proQuota.limit, 100);
    assert.equal(proQuota.variant_limit, 4);

    await db.query("select save_my_product_editor($1,$2,$3,$4)", [
      product,
      JSON.stringify(baseProduct),
      JSON.stringify(["https://example.test/1.jpg"]),
      JSON.stringify([mkVariant(1), mkVariant(2), mkVariant(3), mkVariant(4)]),
    ]);
    await assert.rejects(
      () =>
        db.query("select save_my_product_editor($1,$2,$3,$4)", [
          product,
          JSON.stringify(baseProduct),
          JSON.stringify(["https://example.test/1.jpg"]),
          JSON.stringify([mkVariant(1), mkVariant(2), mkVariant(3), mkVariant(4), mkVariant(5)]),
        ]),
      /hasta 4 variantes/,
    );

    // Admin can customize Pro plan limits and Free limits
    await db.query("select admin_set_plan_limits($1,$2,$3,$4)", [plan, 200, 6, "Ajuste comercial Pro"]);
    const updatedPro = (await db.query("select get_my_product_quota() v")).rows[0].v;
    assert.equal(updatedPro.limit, 200);
    assert.equal(updatedPro.variant_limit, 6);

    await db.query("select admin_set_free_plan_limits($1,$2)", [8, 3]);
    const updatedFree = (await db.query("select admin_get_free_plan_limits() v")).rows[0].v;
    assert.deepEqual(updatedFree, { product_limit: 8, variant_limit: 3 });
  } finally {
    await db.close();
  }
});
