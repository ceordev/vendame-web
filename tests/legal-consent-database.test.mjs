import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("legal versioning and immutable consent log enforce V1->V2->V3 re-acceptance and append-only security", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (
        id uuid primary key,
        email text
      );
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table public.stores (
        id uuid primary key,
        owner_id uuid not null references auth.users(id),
        name text not null
      );
      create table public.seller_subscriptions (
        id uuid primary key default gen_random_uuid(),
        store_id uuid unique not null references public.stores(id),
        status text not null default 'active'
      );
    `);

    const migration = await readFile(
      new URL(
        "../supabase/migrations/202612280001_legal_documents_and_consents.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await db.exec(migration);

    // 1. Verify V1 (inactive) and V2 (active) seed rows
    const versions = await db.query(
      `select document_slug, version_code, version_label, is_active, requires_reacceptance
       from public.legal_document_versions
       order by version_code, document_slug`,
    );
    const v1Rows = versions.rows.filter((r) => r.version_code === "2026-12-08.2");
    const v2Rows = versions.rows.filter((r) => r.version_code === "2026-12-28.1");
    assert.equal(v1Rows.length, 4);
    assert.ok(v1Rows.every((r) => r.is_active === false));
    assert.equal(v2Rows.length, 5);
    assert.ok(v2Rows.every((r) => r.is_active === true && r.requires_reacceptance === true));

    const buyerId = "11111111-1111-4111-8111-111111111111";
    const sellerId = "22222222-2222-4222-8222-222222222222";
    const storeId = "33333333-3333-4333-8333-333333333333";

    await db.exec(`
      insert into auth.users (id, email) values
        ('${buyerId}', 'buyer@example.com'),
        ('${sellerId}', 'seller@example.com');
      insert into public.stores (id, owner_id, name) values
        ('${storeId}', '${sellerId}', 'Tienda Legal');
      insert into public.seller_subscriptions (store_id, status) values
        ('${storeId}', 'active');
    `);

    // 2. Buyer needs terminos, compradores, privacidad
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${buyerId}';`);
    const buyerBefore = await db.query(`select public.get_my_legal_status() as status`);
    assert.equal(buyerBefore.rows[0].status.requires_acceptance, true);
    assert.deepEqual(
      buyerBefore.rows[0].status.pending_documents.map((d) => d.slug),
      ["terminos", "compradores", "privacidad"],
    );

    // Record buyer consent with server timestamp, IP, UA, and document hashes
    const recorded = await db.query(
      `select public.record_legal_consent(
        'signup',
        array['terminos', 'compradores', 'privacidad'],
        '2026-12-28.1',
        null,
        '203.0.113.10',
        'TestBrowser/1.0',
        'web',
        '{"is_adult_confirmed":true}'::jsonb
      ) as consent`,
    );
    const consentRow = recorded.rows[0].consent;
    assert.equal(consentRow.user_id, buyerId);
    assert.equal(consentRow.legal_version, "2026-12-28.1");
    assert.equal(consentRow.version_label, "V2");
    assert.equal(consentRow.ip_address, "203.0.113.10");
    assert.equal(consentRow.user_agent, "TestBrowser/1.0");
    assert.ok(consentRow.accepted_at);
    assert.ok(consentRow.document_hashes.terminos);
    assert.ok(consentRow.document_hashes.privacidad);

    const buyerAfter = await db.query(`select public.get_my_legal_status() as status`);
    assert.equal(buyerAfter.rows[0].status.requires_acceptance, false);
    assert.equal(buyerAfter.rows[0].status.pending_documents.length, 0);

    // 3. Authenticated user CANNOT update, delete, or directly insert into legal_consents
    await assert.rejects(
      () => db.exec(`update public.legal_consents set ip_address = '0.0.0.0'`),
      /permission denied/i,
    );
    await assert.rejects(
      () => db.exec(`delete from public.legal_consents`),
      /permission denied/i,
    );
    await assert.rejects(
      () =>
        db.exec(
          `insert into public.legal_consents (user_id, consent_type, documents, legal_version)
           values ('${buyerId}', 'signup', array['terminos'], '2026-12-28.1')`,
        ),
      /permission denied/i,
    );

    // 4. Seller with Pro subscription needs vendedores and pro in addition to base docs
    await db.exec(`set request.jwt.claim.sub = '${sellerId}';`);
    const sellerBefore = await db.query(`select public.get_my_legal_status() as status`);
    assert.equal(sellerBefore.rows[0].status.requires_acceptance, true);
    assert.deepEqual(
      sellerBefore.rows[0].status.pending_documents.map((d) => d.slug),
      ["terminos", "compradores", "privacidad", "vendedores", "pro"],
    );

    // 5. Publishing V3 as service_role deactivates V2 and forces buyer to re-accept
    await db.exec(`reset role; set role service_role;`);
    await db.query(
      `select public.publish_legal_version(
        'terminos',
        '2027-01-15.1',
        'V3',
        'Términos de uso de Vendame',
        'Actualización V3 de prueba.',
        'deadbeef',
        true
      )`,
    );

    const activeTerms = await db.query(
      `select version_code, version_label from public.legal_document_versions
       where document_slug = 'terminos' and is_active = true`,
    );
    assert.equal(activeTerms.rows.length, 1);
    assert.equal(activeTerms.rows[0].version_code, "2027-01-15.1");
    assert.equal(activeTerms.rows[0].version_label, "V3");

    await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '${buyerId}';`);
    const buyerAfterV3 = await db.query(`select public.get_my_legal_status() as status`);
    assert.equal(buyerAfterV3.rows[0].status.requires_acceptance, true);
    assert.equal(buyerAfterV3.rows[0].status.latest_version, "2027-01-15.1");
    assert.equal(buyerAfterV3.rows[0].status.latest_label, "V3");
    assert.deepEqual(
      buyerAfterV3.rows[0].status.pending_documents.map((d) => d.slug),
      ["terminos"],
    );
  } finally {
    await db.close();
  }
});
