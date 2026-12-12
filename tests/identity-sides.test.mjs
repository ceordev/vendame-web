import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("two-sided onboarding validates private paths and stores the CI reverse atomically", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table stores(id uuid primary key default gen_random_uuid(),owner_id uuid);
 create table identity_verifications(profile_id uuid,ci_document_path text,nit_document_path text,doc_back_url text,status text);
 create function public.onboard_seller(p_store_name text,p_store_description text,p_city text,p_category text,p_verification_type text,p_document_number text,p_document_path text,p_seller_type text,p_owner_name text,p_payment_recipient_name text,p_accepted_payment_methods text[],p_physical_address text default null,p_latitude double precision default null,p_longitude double precision default null,p_ci_document_number text default null,p_ci_document_path text default null,p_nit_legal_name text default null)
 returns uuid language plpgsql set search_path=public as $$declare v_id uuid;begin insert into stores(owner_id) values(auth.uid()) returning id into v_id;if p_store_name<>'simulate-missing-identity' then insert into identity_verifications(profile_id,ci_document_path,nit_document_path,doc_back_url,status) values(auth.uid(),p_ci_document_path,case when p_seller_type='store' then p_document_path end,null,'pending');end if;return v_id;end$$;`);
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612110007_identity_document_sides.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const user = "11111111-1111-4111-8111-111111111111",
      front = `identity/${user}/22222222-2222-4222-8222-222222222222_front.jpg`,
      back = `identity/${user}/33333333-3333-4333-8333-333333333333_front.jpg`,
      nit = `identity/${user}/44444444-4444-4444-8444-444444444444_front.jpg`;
    const submit = async (backPath, name = "Tienda") =>
      db.query(
        `select public.onboard_seller(p_ci_back_document_path=>$1,p_store_name=>$2,p_store_description=>'Descripción del negocio',p_city=>'La Paz',p_category=>'Tecnología',p_verification_type=>'nit',p_document_number=>'123456',p_document_path=>$3,p_seller_type=>'store',p_owner_name=>'Persona',p_payment_recipient_name=>'Empresa',p_accepted_payment_methods=>array['cash'],p_ci_document_number=>'123456',p_ci_document_path=>$4,p_nit_legal_name=>'Empresa')`,
        [backPath, name, nit, front],
      );
    await assert.rejects(submit(back), /Inicia sesión/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
    for (const invalid of [
      null,
      "",
      front,
      nit,
      back.replace(user, "55555555-5555-4555-8555-555555555555"),
      "https://public.example.test/ci.jpg",
    ])
      await assert.rejects(submit(invalid), /reverso|separados/);
    await assert.rejects(
      submit(back, "simulate-missing-identity"),
      /registrar/,
    );
    assert.equal(
      (await db.query("select count(*)::int as n from stores")).rows[0].n,
      0,
    );
    await submit(back);
    const row = (await db.query("select * from identity_verifications"))
      .rows[0];
    assert.equal(row.ci_document_path, front);
    assert.equal(row.ci_document_back_path, back);
    assert.equal(row.doc_back_url, back);
    assert.equal(row.nit_document_path, nit);
  } finally {
    await db.close();
  }
});
