import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
test("active-store publication preserves visibility, admin decisions and tenant boundaries", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.user',true),'')::uuid$$;
      create function admin_is_member() returns boolean language sql stable as $$select coalesce(auth.uid()='${id(99)}'::uuid,false)$$;
      create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),deleted_at timestamptz,banned_until timestamptz);
      create table stores(id uuid primary key,owner_id uuid,status text);
      create table account_deletion_requests(user_id uuid);
      create table admin_audit_log(id uuid primary key default gen_random_uuid(),action text,entity_id uuid,details jsonb,created_at timestamptz default now());
      create table products(id uuid primary key default gen_random_uuid(),store_id uuid references stores,
        title text default 'Test product',description text default 'Test description',category text default 'Test',
        tags text[] default '{}',available_colors text[] default '{}',is_visible boolean default true,
        moderation_status text not null default 'pending' check(moderation_status in ('pending','approved','rejected')),
        moderation_revision bigint not null default 0);
      create table product_images(id uuid primary key default gen_random_uuid(),product_id uuid references products,url text);
      create table product_variants(id uuid primary key default gen_random_uuid(),product_id uuid references products,name text);
      create function enforce_product_moderation() returns trigger language plpgsql as $$begin return new;end$$;
      create trigger enforce_product_moderation before insert or update on products for each row execute function enforce_product_moderation();
      create function requeue_product_moderation() returns trigger language plpgsql as $$begin return null;end$$;
      create trigger images_requeue_moderation after insert or update or delete on product_images for each row execute function requeue_product_moderation();
      create trigger variants_requeue_moderation after insert or update or delete on product_variants for each row execute function requeue_product_moderation();
      grant usage on schema auth to anon,authenticated;
      grant select on stores to anon,authenticated;
      grant select,insert,update,delete on products,product_images,product_variants to authenticated;
      grant select on products to anon;
      alter table products enable row level security;
      create policy product_read on products for select using (
        exists(select 1 from stores s where s.id=store_id and (s.owner_id=auth.uid() or admin_is_member()
          or (s.status='active' and is_visible and moderation_status='approved'))));
      create policy product_insert on products for insert to authenticated with check(exists(select 1 from stores s where s.id=store_id and s.owner_id=auth.uid()));
      create policy product_update on products for update to authenticated using (admin_is_member() or exists(select 1 from stores s where s.id=store_id and s.owner_id=auth.uid()))
        with check(admin_is_member() or exists(select 1 from stores s where s.id=store_id and s.owner_id=auth.uid()));
    `);
    for (let n = 1; n <= 7; n++) {
      await db.query("insert into auth.users(id) values($1)", [id(n)]);
      await db.query("insert into stores values($1,$2,$3)", [
        id(100 + n),
        id(n),
        n === 2 ? "pending" : n === 3 ? "suspended" : "active",
      ]);
    }
    await db.query(
      "update auth.users set banned_until=now()+interval '1 day' where id=$1",
      [id(4)],
    );
    await db.query(
      "update auth.users set email_confirmed_at=null where id=$1",
      [id(5)],
    );
    await db.query("update auth.users set deleted_at=now() where id=$1", [
      id(6),
    ]);
    await db.query("insert into account_deletion_requests values($1)", [id(7)]);
    for (const [n, status, visible, store] of [
      [201, "pending", true, 101],
      [202, "pending", false, 101],
      [203, "rejected", true, 101],
      [204, "pending", true, 101],
      [205, "pending", true, 102],
    ])
      await db.query(
        "insert into products(id,moderation_status,is_visible,store_id) values($1,$2,$3,$4)",
        [id(n), status, visible, id(store)],
      );
    await db.query(
      "insert into admin_audit_log(action,entity_id,details) values('product_moderation',$1,'{\"decision\":\"rejected\"}')",
      [id(204)],
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612120016_active_store_product_publication.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const row = async (n) =>
      (await db.query("select * from products where id=$1", [id(n)])).rows[0];
    const login = async (n) => {
      await db.exec("reset role");
      await db.query("select set_config('test.user',$1,false)", [id(n)]);
      await db.exec("set role authenticated");
    };
    await t.test(
      "the backfill releases ordinary pending listings while preserving hidden listings and admin rejections",
      async () => {
        assert.equal((await row(201)).moderation_status, "approved");
        assert.equal((await row(202)).moderation_status, "approved");
        assert.equal((await row(202)).is_visible, false);
        assert.equal((await row(203)).moderation_status, "rejected");
        assert.equal((await row(204)).moderation_status, "pending");
        assert.equal((await row(205)).moderation_status, "pending");
      },
    );
    await t.test(
      "owners publish new products and photo/variant edits keep approved status with fresh revisions",
      async () => {
        await login(1);
        await db.query("insert into products(id,store_id) values($1,$2)", [
          id(210),
          id(101),
        ]);
        assert.equal((await row(210)).moderation_status, "approved");
        for (const sql of [
          `insert into product_images(id,product_id,url) values('${id(310)}','${id(210)}','image.jpg')`,
          `update product_images set url='other.jpg' where id='${id(310)}'`,
          `delete from product_images where id='${id(310)}'`,
          `insert into product_variants(id,product_id,name) values('${id(311)}','${id(210)}','Small')`,
          `update product_variants set name='Large' where id='${id(311)}'`,
          `delete from product_variants where id='${id(311)}'`,
        ]) {
          const before = await row(210);
          await db.exec(sql);
          const after = await row(210);
          assert.equal(after.moderation_status, "approved");
          assert.equal(
            Number(after.moderation_revision),
            Number(before.moderation_revision) + 1,
          );
        }
        await db.query(
          "update products set title='Updated title' where id=$1",
          [id(210)],
        );
        assert.equal((await row(210)).moderation_status, "approved");
      },
    );
    await t.test(
      "pending/suspended stores and invalid seller accounts cannot self-approve products",
      async () => {
        for (let n = 2; n <= 7; n++) {
          await login(n);
          await db.query(
            "insert into products(id,store_id,moderation_status) values($1,$2,'approved')",
            [id(220 + n), id(100 + n)],
          );
          assert.equal((await row(220 + n)).moderation_status, "pending");
          await assert.rejects(
            () =>
              db.query(
                "update products set moderation_status='approved' where id=$1",
                [id(220 + n)],
              ),
            /administración/,
          );
        }
      },
    );
    await t.test(
      "a seller cannot undo moderation, even through photo changes or old pending rejection records",
      async () => {
        await login(1);
        for (const n of [203, 204]) {
          await db.query(
            "update products set title='Corrected title' where id=$1",
            [id(n)],
          );
          assert.equal((await row(n)).moderation_status, "rejected");
          await db.query(
            "insert into product_images(product_id,url) values($1,'replacement.jpg')",
            [id(n)],
          );
          assert.equal((await row(n)).moderation_status, "rejected");
          await assert.rejects(
            () =>
              db.query(
                "update products set moderation_status='approved' where id=$1",
                [id(n)],
              ),
            /administración/,
          );
        }
        await login(99);
        await db.query(
          "update products set moderation_status='approved' where id=$1",
          [id(203)],
        );
        assert.equal((await row(203)).moderation_status, "approved");
      },
    );
    await t.test(
      "RLS denies cross-store writes and clients cannot call privileged eligibility helpers",
      async () => {
        await login(2);
        assert.equal(
          (
            await db.query(
              "update products set title='Foreign edit' where id=$1 returning id",
              [id(210)],
            )
          ).rows.length,
          0,
        );
        await assert.rejects(
          () =>
            db.query("insert into products(store_id) values($1)", [id(101)]),
          /row-level security/,
        );
        await assert.rejects(
          () =>
            db.query("select store_allows_automatic_product_publication($1)", [
              id(101),
            ]),
          /permission denied/,
        );
        await db.exec("reset role");
        await db.query("select set_config('test.user','',false)");
        await db.exec("set role anon");
        const ids = (await db.query("select id from products")).rows.map(
          (r) => r.id,
        );
        assert.ok(ids.includes(id(201)));
        assert.ok(!ids.includes(id(202)));
        assert.ok(!ids.includes(id(205)));
        assert.ok(!ids.includes(id(204)));
      },
    );
  } finally {
    await db.close();
  }
});
