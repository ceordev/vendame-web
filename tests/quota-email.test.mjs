import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  quotaEmail,
  deliverQuotaEmail,
  sameSecret,
} from "../supabase/functions/free-quota-email/email.mjs";
const job = {
  id: "11111111-1111-4111-8111-111111111111",
  recipient: "owner@example.test",
  sender: "Vendame <hello@example.test>",
  store_name: "Diseño <script> & regalos",
  quota_limit: 10,
  used_count: 8,
  promote_pro: true,
};
test("quota notices state actual usage, escape store content, and honor promotional preferences", () => {
  const message = quotaEmail(job);
  assert.deepEqual(message.to, [job.recipient]);
  assert.match(message.text, /8 productos activos/);
  assert.match(message.text, /2 productos más/);
  assert.match(message.html, /&lt;script&gt; &amp;/);
  assert.doesNotMatch(message.html, /<script>/);
  assert.match(message.html, /Conocer Vendame Pro/);
  assert.match(message.html, /https:\/\/vendame.app\/pro/);
  const neutral = quotaEmail({ ...job, promote_pro: false });
  assert.doesNotMatch(neutral.text + neutral.html, /Vendame Pro|\/pro["\s<]/);
  assert.match(neutral.text, /Gestionar mis productos/);
  const full = quotaEmail({ ...job, used_count: 12, quota_limit: 10 });
  assert.match(full.subject, /alcanzó/);
  assert.match(full.text, /pausar publicaciones/);
  assert.doesNotMatch(full.text, /-2/);
});
test("provider retries use a stable idempotency key and require a delivery receipt", async () => {
  const calls = [];
  const fetcher = async (url, args) => {
    calls.push({ url, args });
    return Response.json({ id: "provider-receipt" });
  };
  assert.equal(await deliverQuotaEmail(job, "test-api-key", fetcher), "sent");
  assert.equal(await deliverQuotaEmail(job, "test-api-key", fetcher), "sent");
  assert.equal(
    calls[0].args.headers["Idempotency-Key"],
    calls[1].args.headers["Idempotency-Key"],
  );
  assert.deepEqual(JSON.parse(calls[0].args.body).to, [job.recipient]);
  assert.equal(
    await deliverQuotaEmail(job, "test-api-key", async () => Response.json({})),
    "retry",
  );
  for (const status of [401, 403, 408, 409, 425, 429, 500])
    assert.equal(
      await deliverQuotaEmail(
        job,
        "test-api-key",
        async () => new Response(null, { status }),
      ),
      "retry",
    );
  assert.equal(
    await deliverQuotaEmail(
      job,
      "test-api-key",
      async () => new Response(null, { status: 422 }),
    ),
    "failed",
  );
  assert.equal(
    await deliverQuotaEmail(job, "test-api-key", async () => {
      throw new Error("network");
    }),
    "retry",
  );
});
test("only the internal dispatcher secret authenticates a quota delivery request", async () => {
  assert.equal(await sameSecret("", ""), false);
  assert.equal(await sameSecret("wrong", "server-secret"), false);
  assert.equal(await sameSecret("server-secret", "server-secret"), true);
});

test("hosted Resend templates receive typed variables without inline HTML or text", async () => {
  const message = quotaEmail({ ...job, template_id: "vendame-quota-pro-v1" });
  assert.equal(message.template.id, "vendame-quota-pro-v1");
  assert.equal(message.html, undefined);
  assert.equal(message.text, undefined);
  assert.deepEqual(message.template.variables, {
    HEADLINE: message.subject,
    STORE_NAME: "Diseño &lt;script&gt; &amp; regalos",
    USED_COUNT: 8,
    QUOTA_LIMIT: 10,
    AVAILABILITY: "Puedes activar 2 productos más con tu cupo actual.",
  });
  for (const name of ["free-quota-notice"]) {
    const html = await readFile(new URL(`../supabase/templates/${name}.html`, import.meta.url), "utf8");
    const placeholders = [...new Set([...html.matchAll(/\{\{\{([A-Z_]+)\}\}\}/g)].map((match) => match[1]))].sort();
    assert.deepEqual(placeholders, Object.keys(message.template.variables).sort());
    const rendered = html.replace(/\{\{\{([A-Z_]+)\}\}\}/g, (_, key) => message.template.variables[key]);
    assert.doesNotMatch(rendered, /<script>|\{\{\{/);
    assert.match(rendered, /Conocer Vendame Pro/);
    assert.doesNotMatch(rendered, /Recibir ofertas|soporte prioritario/);
  }
});
