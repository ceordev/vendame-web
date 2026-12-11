import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { checkDeployment } from "../scripts/check-deployment.mjs";

async function withCatalog(t, body, status = 200, headers = {}) {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    assert.equal(request.headers.authorization, undefined);
    response.writeHead(status, {
      "Content-Type": "application/json",
      ...headers,
    });
    response.end(typeof body === "string" ? body : JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return { url: `http://127.0.0.1:${server.address().port}`, requests };
}

test("an empty live catalog is healthy and is checked without authentication", async (t) => {
  const fixture = await withCatalog(t, {
    mode: "live",
    products: [],
    total: 0,
  });
  assert.deepEqual(await checkDeployment(fixture.url), {
    ok: true,
    status: 200,
    total: 0,
    returned: 0,
  });
  assert.deepEqual(fixture.requests, ["/api/catalog?offset=0"]);
});

test("the check returns counts without disclosing product data", async (t) => {
  const fixture = await withCatalog(t, {
    mode: "live",
    products: [{ title: "Private test marker" }],
    total: 4,
  });
  assert.deepEqual(await checkDeployment(fixture.url), {
    ok: true,
    status: 200,
    total: 4,
    returned: 1,
  });
});

test("missing and invalid build configuration have actionable codes", async (t) => {
  for (const errorCode of ["CONFIGURATION_MISSING", "CONFIGURATION_INVALID"]) {
    const fixture = await withCatalog(
      t,
      {
        mode: "live",
        products: [],
        total: 0,
        error: "Not available",
        errorCode,
      },
      503,
    );
    assert.deepEqual(await checkDeployment(fixture.url), {
      ok: false,
      status: 503,
      code: errorCode,
    });
  }
});

test("a query failure never looks like a healthy empty catalog", async (t) => {
  const fixture = await withCatalog(
    t,
    {
      mode: "live",
      products: [],
      total: 0,
      error: "Not available",
      errorCode: "CATALOG_QUERY_FAILED",
    },
    503,
  );
  assert.deepEqual(await checkDeployment(fixture.url), {
    ok: false,
    status: 503,
    code: "CATALOG_QUERY_FAILED",
  });
});

test("older deployments and unknown errors are reported without raw details", async (t) => {
  const fixture = await withCatalog(
    t,
    {
      mode: "live",
      products: [],
      total: 0,
      error: "Sensitive provider detail",
      errorCode: "Sensitive provider detail",
    },
    503,
  );
  assert.deepEqual(await checkDeployment(fixture.url), {
    ok: false,
    status: 503,
    code: "CATALOG_UNAVAILABLE",
  });
});

test("non-JSON and invalid catalog responses are rejected", async (t) => {
  for (const body of [
    "<html>upstream error</html>",
    { mode: "live", products: [], total: -1 },
    null,
  ]) {
    const fixture = await withCatalog(t, body);
    assert.deepEqual(await checkDeployment(fixture.url), {
      ok: false,
      status: 200,
      code: "INVALID_RESPONSE",
    });
  }
});

test("a success HTTP status cannot hide a catalog error", async (t) => {
  const fixture = await withCatalog(t, {
    mode: "live",
    products: [],
    total: 0,
    error: "Failed",
  });
  assert.equal((await checkDeployment(fixture.url)).ok, false);
});

test("redirects are not followed", async (t) => {
  const fixture = await withCatalog(t, {}, 302, {
    Location: "/another-endpoint",
  });
  assert.deepEqual(await checkDeployment(fixture.url), {
    ok: false,
    code: "REQUEST_FAILED",
  });
  assert.deepEqual(fixture.requests, ["/api/catalog?offset=0"]);
});

test("credentials, parameters and insecure remote URLs are rejected before fetching", async () => {
  for (const url of [
    "not a URL",
    "https://user:password@example.test",
    "https://example.test?token=dummy",
    "https://example.test#token",
    "http://example.test",
    "file:///tmp/file",
  ]) {
    assert.deepEqual(await checkDeployment(url), {
      ok: false,
      code: "INVALID_URL",
    });
  }
});
