// Read-only public catalog check. Does not load .env files or send credentials.
export async function checkDeployment(value) {
  let url;
  try {
    url = new URL(value);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error();
    if (
      url.protocol === "http:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
      throw new Error();
  } catch {
    return { ok: false, code: "INVALID_URL" };
  }

  try {
    const response = await fetch(new URL("/api/catalog?offset=0", url.origin), {
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    let result;
    try {
      result = await response.json();
    } catch {
      return { ok: false, status: response.status, code: "INVALID_RESPONSE" };
    }
    if (
      !result ||
      result.mode !== "live" ||
      !Array.isArray(result.products) ||
      !Number.isSafeInteger(result.total) ||
      result.total < 0
    ) {
      return { ok: false, status: response.status, code: "INVALID_RESPONSE" };
    }
    if (!response.ok || result.error || result.errorCode) {
      const knownCodes = [
        "CONFIGURATION_MISSING",
        "CONFIGURATION_INVALID",
        "CATALOG_QUERY_FAILED",
      ];
      return {
        ok: false,
        status: response.status,
        code: knownCodes.includes(result.errorCode)
          ? result.errorCode
          : "CATALOG_UNAVAILABLE",
      };
    }
    return {
      ok: true,
      status: response.status,
      total: result.total,
      returned: result.products.length,
    };
  } catch {
    return { ok: false, code: "REQUEST_FAILED" };
  }
}

import { pathToFileURL } from "node:url";

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.length !== 3) {
    console.error("Uso: npm run check:deployment -- https://tu-dominio");
    process.exitCode = 2;
  } else {
    const result = await checkDeployment(process.argv[2]);
    console.log(JSON.stringify(result));
    process.exitCode = result.ok ? 0 : 1;
  }
}
