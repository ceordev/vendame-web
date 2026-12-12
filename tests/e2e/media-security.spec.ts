import { test, expect } from "@playwright/test";

const backend = "http://127.0.0.1:3200";
const authorization = "Bearer isolated-contract-token";

test.beforeEach(async ({ request }) => {
  await request.post(`${backend}/__control`, { data: {} });
});

test("media endpoints reject missing credentials without forwarding requests", async ({
  request,
}) => {
  expect(
    (
      await request.get("/api/media/file", {
        params: { url: `${backend}/v1/private/identity/example.jpg` },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post("/api/media/identity", {
        headers: { "Content-Type": "image/jpeg" },
        data: Buffer.from([1]),
      })
    ).status(),
  ).toBe(401);
  expect(
    (await request.delete("/api/media/identity?path=example.jpg")).status(),
  ).toBe(401);
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(state.calls).toHaveLength(0);
});

test("private-file proxy rejects external origins, URL credentials and unrelated endpoints before forwarding a bearer token", async ({
  request,
}) => {
  for (const url of [
    "",
    "not-a-url",
    "https://example.test/v1/private/identity/example.jpg",
    "http://127.0.0.1:3200.evil.test/v1/private/identity/example.jpg",
    "http://user:password@127.0.0.1:3200/v1/private/identity/example.jpg",
    `${backend}/__control`,
    `${backend}/v1/private/identity/../../../__control`,
    `${backend}/v1/private/unsupported/example.jpg`,
  ]) {
    const response = await request.get("/api/media/file", {
      headers: { Authorization: authorization },
      params: { url },
    });
    expect(response.status()).toBe(400);
  }
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(state.calls).toHaveLength(0);
});

test("account responses block framing and MIME sniffing without disclosing the referring path to other sites", async ({
  request,
}) => {
  const response = await request.get("/cuenta");
  expect(response.status()).toBe(200);
  expect(response.headers()["x-frame-options"]).toBe("DENY");
  expect(response.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["referrer-policy"]).toBe(
    "strict-origin-when-cross-origin",
  );
});

test("authorized private files are never cached and expose only the requested resource", async ({
  request,
}) => {
  const response = await request.get("/api/media/file", {
    headers: { Authorization: authorization },
    params: { url: `${backend}/v1/private/identity/example.jpg` },
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(state.calls).toEqual([
    expect.objectContaining({
      path: "/v1/private/identity/example.jpg",
      authorization,
    }),
  ]);
});
