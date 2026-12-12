import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("public availability exposes only name/status of pending and active stores", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create table stores(id uuid,owner_id uuid,status text,name text,private_document text);create table account_deletion_requests(user_id uuid)",
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202612110008_pending_storefront_status.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const id = "11111111-1111-4111-8111-111111111111",
      owner = "22222222-2222-4222-8222-222222222222";
    await db.query(
      "insert into stores values($1,$2,'pending','Tienda','private-path')",
      [id, owner],
    );
    const read = async () =>
      (await db.query("select get_storefront_availability($1) as result", [id]))
        .rows[0].result;
    assert.deepEqual(await read(), { status: "pending", name: "Tienda" });
    await db.exec("update stores set status='suspended'");
    assert.equal(await read(), null);
    await db.exec("update stores set status='active'");
    assert.equal((await read()).status, "active");
    await db.query("insert into account_deletion_requests values($1)", [owner]);
    assert.equal(await read(), null);
  } finally {
    await db.close();
  }
});
