/**
 * Cloudflare Image Transformations helper for public media served from
 * media.vendame.app.
 *
 * Uses only two fixed widths (400 and 960) to maximize Edge cache hits and
 * keep monthly unique transformation counts minimal (free tier: 5,000/mo).
 * `onerror=redirect` guarantees automatic fallback to the original R2 asset
 * if transformations are unavailable or quota is exceeded.
 */
export type MediaImagePreset = "card" | "detail";

const PRESET_WIDTH: Record<MediaImagePreset, number> = {
  card: 400,
  detail: 960,
};

const MEDIA_HOSTS = new Set(["media.vendame.app"]);

export function optimizedMediaUrl(
  rawUrl: string | undefined,
  preset: MediaImagePreset = "card",
): string | undefined {
  if (!rawUrl) return rawUrl;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  if (
    parsed.protocol !== "https:" ||
    !MEDIA_HOSTS.has(parsed.hostname.toLowerCase()) ||
    !parsed.pathname.startsWith("/v1/public/") ||
    parsed.pathname.includes("/cdn-cgi/image/")
  ) {
    return rawUrl;
  }
  const width = PRESET_WIDTH[preset];
  const params = `width=${width},quality=80,format=auto,fit=scale-down,onerror=redirect`;
  return `${parsed.origin}/cdn-cgi/image/${params}${parsed.pathname}${parsed.search}`;
}
