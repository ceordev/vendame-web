import { getMediaApiUrl } from "@/lib/server-env";
import { getBearerToken, fetchWithoutRedirects } from "@/lib/http-server";

export async function GET(request: Request) {
  const token = getBearerToken(request);
  if (!token) return new Response(null, { status: 401 });
  try {
    const base = getMediaApiUrl();
    if (!base) return new Response(null, { status: 503 });
    let url: URL;
    try {
      url = new URL(new URL(request.url).searchParams.get("url") || "");
    } catch {
      return new Response(null, { status: 400 });
    }
    if (
      url.origin !== base.origin ||
      url.username ||
      url.password ||
      !/^\/v1\/(private|public)\/(identity|products|profiles|proofs|claims|chat)\//.test(
        url.pathname,
      )
    )
      return new Response(null, { status: 400 });
    const isPublicAsset = url.pathname.startsWith("/v1/public/");
    const response = await fetchWithoutRedirects(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
      cache: isPublicAsset ? "force-cache" : "no-store",
    });
    if (!response.ok) return new Response(null, { status: response.status });
    return new Response(response.body, {
      headers: {
        "Content-Type": response.headers.get("content-type") || "image/jpeg",
        "Cache-Control": isPublicAsset
          ? "public, max-age=31536000, immutable"
          : "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
