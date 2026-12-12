const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function parseServiceUrl(value: string): URL {
  const url = new URL(value);
  if (
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && loopbackHosts.has(url.hostname))) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("INVALID_SERVICE_URL");
  }
  return url;
}
