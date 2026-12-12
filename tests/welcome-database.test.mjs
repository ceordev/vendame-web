import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("welcome claims enforce confirmation, leases, retries, idempotency and service-only permissions", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',email_confirmed_at timestamptz,created_at timestamptz default now(),deleted_at timestamptz,banned_until timestamptz);create table public.account_deletion_requests(user_id uuid);`,
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612110004_welcome_email.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const id = "11111111-1111-4111-8111-111111111111";
    await db.query(
      `insert into auth.users(id,email) values($1,'buyer@example.test')`,
      [id],
    );
    const claim = async () =>
      (
        await db.query(
          `select public.claim_welcome_email($1,'Vendame <hello@example.test>') as job`,
          [id],
        )
      ).rows[0].job;
    assert.equal(await claim(), null);
    await db.query(
      "update auth.users set email_confirmed_at=now() where id=$1",
      [id],
    );
    const job = await claim();
    assert.equal(job.recipient, "buyer@example.test");
    assert.equal(await claim(), null);
    await db.query(`select public.record_welcome_email($1,$2,'retry')`, [
      id,
      job.lease_token,
    ]);
    assert.equal(await claim(), null);
    await db.query(
      `update public.welcome_email_deliveries set next_attempt_at=now()-interval '1 second'`,
    );
    const retry = await claim();
    assert.notEqual(job.lease_token, retry.lease_token);
    await db.query(`select public.record_welcome_email($1,$2,'sent')`, [
      id,
      job.lease_token,
    ]);
    assert.equal(
      (await db.query("select status from public.welcome_email_deliveries"))
        .rows[0].status,
      "sending",
    );
    await db.query(`select public.record_welcome_email($1,$2,'sent')`, [
      id,
      retry.lease_token,
    ]);
    assert.equal(await claim(), null);
    const row = (
      await db.query("select * from public.welcome_email_deliveries")
    ).rows[0];
    assert.equal(row.status, "sent");
    assert.equal(row.recipient, null);
    const permissions = (
      await db.query(
        `select has_function_privilege('anon','public.claim_welcome_email(uuid,text)','execute') as anon,has_function_privilege('authenticated','public.claim_welcome_email(uuid,text)','execute') as authenticated,has_function_privilege('service_role','public.claim_welcome_email(uuid,text)','execute') as service`,
      )
    ).rows[0];
    assert.deepEqual(permissions, {
      anon: false,
      authenticated: false,
      service: true,
    });
  } finally {
    await db.close();
  }
});
