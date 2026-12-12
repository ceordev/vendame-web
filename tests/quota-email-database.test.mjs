import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const user = "11111111-1111-4111-8111-111111111111",
  store = "33333333-3333-4333-8333-333333333333",
  plan = "55555555-5555-4555-8555-555555555555";
async function database() {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb,deleted_at timestamptz,banned_until timestamptz);
      create table stores(id uuid primary key,owner_id uuid,name text,status text);
      create table products(id uuid primary key default gen_random_uuid(),store_id uuid,is_visible boolean default true,title text);
      create table commerce_settings(key text primary key,value jsonb);insert into commerce_settings values('free_product_limit','10');
      create table store_product_limit_overrides(store_id uuid,product_limit integer,expires_at timestamptz);
      create table subscription_plans(id uuid primary key,active boolean,product_limit integer);
      create table seller_subscriptions(store_id uuid,plan_id uuid,status text,starts_at timestamptz,ends_at timestamptz);
      create table account_deletion_requests(user_id uuid);
      create table notification_preferences(user_id uuid,app text,marketing_enabled boolean,primary key(user_id,app));
      create schema vault;create table vault.secrets(id uuid default gen_random_uuid(),name text unique,secret text,description text);
      create view vault.decrypted_secrets as select name,secret as decrypted_secret from vault.secrets;
      create function vault.create_secret(secret text,name text,description text) returns uuid language sql as $$insert into vault.secrets(secret,name,description) values($1,$2,$3) returning id$$;
      insert into vault.secrets(name,secret) values('push_dispatch_url','https://example.test/functions/v1/push-dispatch');
      create schema net;create table net.calls(id bigint generated always as identity,url text,headers jsonb,body jsonb);
      create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds integer default 1000) returns bigint language sql as $$insert into net.calls(url,body,headers) values($1,$2,$4) returning id$$;
      create schema cron;create table cron.job(jobname text,schedule text,command text);
      create function cron.schedule(text,text,text) returns bigint language plpgsql as $$begin insert into cron.job values($1,$2,$3);return 1;end$$;
    `);
    await db.exec(
      await readFile(
        new URL("./fixtures/product-quota-functions.sql", import.meta.url),
        "utf8",
      ),
    );
    for (const migration of [
      "202612120013_free_quota_email_outbox.sql",
      "202612120014_free_quota_email_dispatch.sql",
      "202612120015_quota_resend_templates.sql",
    ])
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + migration, import.meta.url),
          "utf8",
        ),
      );
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,'owner@example.test',now(),'{\"full_name\":\"Persona\"}')",
      [user],
    );
    await db.query("insert into stores values($1,$2,'Mi tienda','active')", [
      store,
      user,
    ]);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
const add = (db, count = 1) =>
  db.query(
    "insert into products(store_id) select $1 from generate_series(1,$2::integer)",
    [store, count],
  );
const claim = async (db) =>
  (
    await db.query(
      "select claim_free_quota_emails('Vendame <hello@example.test>',5) job",
    )
  ).rows.map((row) => row.job);
const record = (db, job, result) =>
  db.query("select record_free_quota_email($1,$2,$3)", [
    job.id,
    job.lease_token,
    result,
  ]);
const delivery = async (db) =>
  (
    await db.query(
      "select * from free_quota_email_deliveries order by created_at,id",
    )
  ).rows;

const claimTemplate = async (db, template = "quota-notice-v1") =>
  (await db.query("select claim_free_quota_emails_v2('Vendame <hello@example.test>',$1,5) job", [template])).rows.map((row) => row.job);

test("one quota template ignores marketing preferences and stays frozen across retries and migrations", async () => {
  const db = await database();
  try {
    await add(db, 8);
    await assert.rejects(() => claimTemplate(db, "invalid template!"), /INVALID_QUOTA_TEMPLATE_ID/);
    assert.equal((await delivery(db))[0].attempts, 0);
    const notice = (await claimTemplate(db))[0];
    assert.equal(notice.promote_pro, true);
    assert.equal(notice.template_id, "quota-notice-v1");
    await record(db, notice, "retry");
    await db.exec("update free_quota_email_deliveries set next_attempt_at=now()-interval '1 second'");
    assert.equal((await claimTemplate(db, "quota-notice-v2"))[0].template_id, "quota-notice-v1");
    await db.query("insert into notification_preferences values($1,'seller',true)", [user]);
    await db.exec("update commerce_settings set value='9';select enqueue_free_quota_email_candidates()");
    const pro = (await claimTemplate(db))[0];
    assert.equal(pro.template_id, "quota-notice-v1");
    await record(db, pro, "retry");
    await db.exec("update free_quota_email_deliveries set next_attempt_at=now()-interval '1 second' where quota_limit=9");
    await db.exec("update notification_preferences set marketing_enabled=false");
    assert.equal((await claimTemplate(db, "quota-notice-v2"))[0].template_id, "quota-notice-v1");
    await db.exec("update commerce_settings set value='8';select enqueue_free_quota_email_candidates()");
    const inline = (await claim(db))[0];
    await record(db, inline, "retry");
    await db.exec("update free_quota_email_deliveries set next_attempt_at=now()-interval '1 second' where quota_limit=8");
    assert.equal((await claimTemplate(db))[0].template_id, null);
    await db.exec("set role authenticated");
    await assert.rejects(() => claimTemplate(db), /permission denied/);
    await db.exec("reset role");
  } finally { await db.close(); }
});

test("80% queues one shared-platform notice and a successful send cannot be repeated", async () => {
  const db = await database();
  try {
    await add(db, 7);
    await db.query(
      "insert into products(store_id,is_visible) select $1,false from generate_series(1,10)",
      [store],
    );
    assert.equal((await delivery(db)).length, 0);
    await add(db);
    assert.equal((await delivery(db)).length, 1);
    assert.equal(
      (await db.query("select count(*)::integer n from net.calls")).rows[0].n,
      1,
    );
    const jobs = await claim(db);
    assert.equal(jobs.length, 1);
    const job = jobs[0];
    assert.equal(job.quota_limit, 10);
    assert.equal(job.used_count, 8);
    assert.equal(job.recipient, "owner@example.test");
    assert.equal(job.promote_pro, true);
    assert.equal((await claim(db)).length, 0);
    await record(db, { ...job, lease_token: plan }, "sent");
    assert.equal((await delivery(db))[0].status, "sending");
    await record(db, job, "sent");
    await add(db, 2);
    assert.equal((await claim(db)).length, 0);
    assert.equal((await delivery(db)).length, 1);
    assert.equal((await delivery(db))[0].recipient, null);
    await db.exec("update commerce_settings set value='12'");
    await db.exec("select enqueue_free_quota_email_candidates()");
    assert.equal((await delivery(db)).length, 2);
    const later = (await claim(db))[0];
    assert.equal(later.quota_limit, 12);
    assert.equal(later.used_count, 10);
    assert.equal(
      (await db.query("select count(*)::integer n from cron.job")).rows[0].n,
      2,
    );
  } finally {
    await db.close();
  }
});
test("retries retain the same payload and leases recover without stale acknowledgements", async () => {
  const db = await database();
  try {
    await add(db, 8);
    const first = (await claim(db))[0];
    await record(db, first, "retry");
    assert.equal((await claim(db)).length, 0);
    await add(db);
    await db.exec(
      "update free_quota_email_deliveries set next_attempt_at=now()-interval '1 second'",
    );
    const retry = (await claim(db))[0];
    assert.equal(retry.id, first.id);
    assert.equal(retry.used_count, 8);
    await db.exec(
      "update free_quota_email_deliveries set lease_until=now()-interval '1 second'",
    );
    const recovered = (await claim(db))[0];
    assert.equal(recovered.id, first.id);
    assert.notEqual(recovered.lease_token, retry.lease_token);
    await record(db, retry, "sent");
    assert.equal((await delivery(db))[0].status, "sending");
    await record(db, recovered, "sent");
    assert.equal((await delivery(db))[0].status, "sent");
  } finally {
    await db.close();
  }
});
test("Pro, changed usage, invalid accounts and recipient changes cancel stale deliveries; preferences do not", async () => {
  const db = await database();
  try {
    await add(db, 8);
    await db.query("insert into subscription_plans values($1,true,100)", [
      plan,
    ]);
    await db.query(
      "insert into seller_subscriptions values($1,$2,'active',now()-interval '1 day',now()+interval '1 month')",
      [store, plan],
    );
    assert.equal((await claim(db)).length, 0);
    assert.equal((await delivery(db))[0].status, "cancelled");
    await db.exec(
      "update seller_subscriptions set ends_at=now()-interval '1 day';select enqueue_free_quota_email_candidates()",
    );
    await db.exec(
      "delete from products where id=(select id from products limit 1)",
    );
    assert.equal((await delivery(db))[0].status, "cancelled");
    await add(db);
    await db.query("insert into account_deletion_requests values($1)", [user]);
    assert.equal((await claim(db)).length, 0);
    await db.exec(
      "delete from account_deletion_requests;select enqueue_free_quota_email_candidates()",
    );
    await db.query(
      "insert into notification_preferences values($1,'main',true),($1,'seller',false)",
      [user],
    );
    let job = (await claim(db))[0];
    assert.equal(job.promote_pro, true);
    await record(db, job, "retry");
    await db.exec(
      "update auth.users set email='different@example.test';update free_quota_email_deliveries set next_attempt_at=now()-interval '1 second'",
    );
    assert.equal((await claim(db)).length, 0);
    assert.equal((await delivery(db))[0].status, "cancelled");
    await db.exec(
      "update commerce_settings set value='9';delete from notification_preferences where app='seller';select enqueue_free_quota_email_candidates()",
    );
    job = (await claim(db))[0];
    assert.equal(job.promote_pro, true);
    assert.equal(job.recipient, "different@example.test");
    await record(db, job, "retry");
    await db.exec(
      "update notification_preferences set marketing_enabled=false;update free_quota_email_deliveries set next_attempt_at=now()-interval '1 second'",
    );
    assert.equal((await claim(db)).length, 1);
    assert.equal(
      (await delivery(db)).find((row) => row.id === job.id).status,
      "sending",
    );
  } finally {
    await db.close();
  }
});
test("ordinary accounts cannot read the queue, claim deliveries or obtain dispatcher credentials", async () => {
  const db = await database();
  try {
    await add(db, 8);
    await db.exec("set role authenticated");
    await assert.rejects(() => claim(db), /permission denied/);
    await assert.rejects(
      () => db.exec("select * from free_quota_email_deliveries"),
      /permission denied/,
    );
    await assert.rejects(
      () => db.exec("select free_quota_email_runtime_config()"),
      /permission denied/,
    );
    await db.exec("reset role;set role service_role");
    assert.equal((await claim(db)).length, 1);
  } finally {
    await db.close();
  }
});

test("suspended or unconfirmed accounts never queue mail and retries stop before provider idempotency expires", async () => {
  const db = await database();
  try {
    for (const change of [
      "update stores set status='suspended'",
      "update auth.users set email_confirmed_at=null",
      "update auth.users set deleted_at=now()",
      "update auth.users set banned_until=now()+interval '1 day'",
    ]) {
      await db.exec("begin");
      try {
        await db.exec(change);
        await add(db, 8);
        assert.equal((await delivery(db)).length, 0);
      } finally {
        await db.exec("rollback");
      }
    }
    await add(db, 8);
    await db.exec("update free_quota_email_deliveries set attempts=8");
    assert.equal((await claim(db)).length, 0);
    assert.equal((await delivery(db))[0].status, "failed");
    await db.exec(
      "update free_quota_email_deliveries set status='pending',attempts=1,first_attempt_at=now()-interval '24 hours'",
    );
    assert.equal((await claim(db)).length, 0);
    assert.equal((await delivery(db))[0].status, "failed");
  } finally {
    await db.close();
  }
});
