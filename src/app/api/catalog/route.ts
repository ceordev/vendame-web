import { queryCatalog } from "@/lib/catalog";
import { getBearerToken } from "@/lib/http-server";
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token = getBearerToken(request);
  const offset = Number(params.get("offset") || 0);
  const rawMax = params.get("max")?.trim();
  const max = rawMax ? Number(rawMax) : undefined;
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > Number.MAX_SAFE_INTEGER - 39 ||
    (max !== undefined && (!Number.isFinite(max) || max < 0))
  ) {
    return Response.json(
      { error: "Los filtros numéricos no son válidos." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const result = await queryCatalog(
    {
      category: params.get("category") || undefined,
      city: params.get("city") || undefined,
      condition: params.get("condition") || undefined,
      q: params.get("q") || undefined,
      max,
      sort: params.get("sort") || undefined,
      offset,
      storeId: params.get("store") || undefined,
    },
    token,
  );
  const isPublic = !token;
  return Response.json(result, {
    status: result.error ? 503 : 200,
    headers: {
      "Cache-Control": result.error
        ? "no-store"
        : isPublic
          ? "public, s-maxage=30, stale-while-revalidate=60"
          : "private, no-store",
      Vary: "Authorization",
    },
  });
}
