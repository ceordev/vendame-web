import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("regional prices and private sales notes preserve quotes and enforce authorization", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table public.profiles(id uuid primary key,full_name text,phone text);
      create table public.stores(id uuid primary key,owner_id uuid,name text);
      create table public.account_deletion_requests(user_id uuid);
      create table public.subscription_plans(id uuid primary key,name text,price numeric,base_price numeric,discount_type text default 'none',discount_value numeric default 0,interval_months int,active boolean,product_limit int,created_at timestamptz default now());
      create table public.admin_audit_log(actor_id uuid,action text,entity_id uuid,details jsonb);
      create table public.subscription_payments(amount numeric);insert into public.subscription_payments values(59);
      create function public.get_app_downloads() returns jsonb language sql as $$select '{}'::jsonb$$;
      create function public.admin_require() returns void language plpgsql as $$begin if current_setting('test.is_admin',true) is distinct from 'true' then raise exception 'Admin required';end if;end$$;
      create function public.admin_list(text,text,text,integer) returns jsonb language sql as $$select jsonb_build_object('rows',coalesce(jsonb_agg(jsonb_build_object('id',id)),'[]')) from public.subscription_plans$$;
      create function public.admin_price_after_discount(numeric,text,numeric) returns numeric language sql as $$select $1$$;
      create function public.admin_action(text,uuid,jsonb) returns uuid language plpgsql as $$begin update public.subscription_plans set price=($3->>'price')::numeric where id=$2;return $2;end$$;
      insert into public.subscription_plans(id,name,price,interval_months,active,product_limit) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Véndame Pro',59,1,true,100);
      insert into auth.users values('11111111-1111-4111-8111-111111111111','buyer@example.test',now(),null,null);`);
    for (const file of [
      "202612110005_regional_pro_prices.sql",
      "202612110006_pro_sales_notes.sql",
    ])
      await db.exec(
        await readFile(
          new URL(`../supabase/migrations/${file}`, import.meta.url),
          "utf8",
        ),
      );
    const plan = (await db.query("select * from public.subscription_plans"))
      .rows[0];
    assert.equal(Number(plan.price), 79);
    assert.equal(Number(plan.international_price), 7.99);
    assert.equal(
      Number(
        (await db.query("select amount from public.subscription_payments"))
          .rows[0].amount,
      ),
      59,
    );
    const offer = (
      await db.query("select public.get_public_storefront_offer() as offer")
    ).rows[0].offer;
    assert.equal(offer.plans[0].international_price, 7.99);
    const params = [
      plan.id,
      "22222222-2222-4222-8222-222222222222",
      "Perú",
      "Quiero contratar Pro para mi negocio.",
    ];
    const request = async (values = params) =>
      (
        await db.query(
          "select public.request_pro_sales_contact($1,$2,$3,$4) as id",
          values,
        )
      ).rows[0].id;
    await assert.rejects(request, /Inicia sesión/);
    await db.query(
      "select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false)",
    );
    await assert.rejects(
      request([plan.id, params[1], "Bolivia", params[3]]),
      /Revisa/,
    );
    const id = await request();
    assert.equal(await request(), id);
    await db.exec(
      "update public.subscription_plans set international_price=9.99",
    );
    assert.equal(
      await request([
        plan.id,
        "33333333-3333-4333-8333-333333333333",
        "Chile",
        params[3],
      ]),
      id,
    );
    assert.equal(
      Number(
        (await db.query("select amount from public.pro_sales_requests")).rows[0]
          .amount,
      ),
      7.99,
    );
    await assert.rejects(
      db.query("select public.admin_pro_sales_requests()"),
      /Admin required/,
    );
    await db.exec("select set_config('test.is_admin','true',false)");
    await db.query(
      "select public.admin_update_pro_sales_request($1,'contacted','Solicitada información adicional')",
      [id],
    );
    const list = (
      await db.query("select public.admin_pro_sales_requests() as result")
    ).rows[0].result;
    assert.equal(list.total, 1);
    assert.equal(list.rows[0].email, "buyer@example.test");
    assert.equal(
      list.rows[0].internal_note,
      "Solicitada información adicional",
    );
    await assert.rejects(
      db.query("select public.admin_save_plan_pricing($1,$2::jsonb)", [
        plan.id,
        JSON.stringify({ base_price: 79, international_price: -2 }),
      ]),
      /precio internacional/,
    );
    const permissions = (
      await db.query(
        "select has_function_privilege('anon','public.request_pro_sales_contact(uuid,uuid,text,text)','execute') as anon,has_table_privilege('authenticated','public.pro_sales_requests','select') as can_read",
      )
    ).rows[0];
    assert.deepEqual(permissions, { anon: false, can_read: false });
  } finally {
    await db.close();
  }
});
