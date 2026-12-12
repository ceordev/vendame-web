import { test } from "node:test";
import assert from "node:assert/strict";
import {
  welcomeEmail,
  deliverWelcome,
} from "../supabase/functions/welcome-email/email.mjs";
const job = {
  user_id: "account-test",
  recipient: "buyer@example.test",
  display_name: "<script>alert(1)</script>",
  sender: "Vendame <hello@example.test>",
};
test("welcome escapes profile names and uses only the claimed recipient", () => {
  const email = welcomeEmail(job);
  assert.deepEqual(email.to, [job.recipient]);
  assert(!email.html.includes("<script>"));
  assert(email.html.includes("&lt;script&gt;"));
  assert(email.html.includes("https://vendame.app/explorar"));
});
test("delivery uses a stable idempotency key and requires a provider receipt", async () => {
  let received;
  const fetcher = async (_url, options) => {
    received = options;
    return Response.json({ id: "receipt" });
  };
  assert.equal(await deliverWelcome(job, "test-key", fetcher), "sent");
  assert.equal(received.headers["Idempotency-Key"], "welcome/account-test");
  assert.equal(JSON.parse(received.body).to[0], job.recipient);
  assert.equal(
    await deliverWelcome(job, "test-key", async () => Response.json({})),
    "retry",
  );
});
test("temporary failures retry and permanent failures stop without exposing provider errors", async () => {
  for (const status of [401, 403, 408, 429, 500])
    assert.equal(
      await deliverWelcome(
        job,
        "test-key",
        async () => new Response("private error", { status }),
      ),
      "retry",
    );
  assert.equal(
    await deliverWelcome(
      job,
      "test-key",
      async () => new Response("", { status: 422 }),
    ),
    "failed",
  );
  assert.equal(
    await deliverWelcome(job, "test-key", async () => {
      throw Error("timeout");
    }),
    "retry",
  );
});
