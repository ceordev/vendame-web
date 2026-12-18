import { createServerSupabaseClient } from "@/lib/supabase-server";
import { getMediaApiUrl } from "@/lib/server-env";
import {
  getBearerToken,
  readLimitedBody,
  RequestError,
  fetchWithoutRedirects,
} from "@/lib/http-server";
const kinds = new Set([
  "identity",
  "products",
  "profiles",
  "proofs",
  "claims",
  "chat",
]);
type Props = { params: Promise<{ kind: string }> };
async function forward(
  request: Request,
  params: Props["params"],
  remove: boolean,
) {
  const { kind } = await params;
  if (!kinds.has(kind))
    return Response.json(
      { error: "Tipo de archivo no válido." },
      { status: 400 },
    );
  const token = getBearerToken(request);
  if (!token)
    return Response.json(
      { error: "Inicia sesión para continuar." },
      { status: 401 },
    );
  try {
    const base = getMediaApiUrl();
    if (!base)
      throw new RequestError(
        "El servicio de archivos no está disponible.",
        503,
      );
    const db = createServerSupabaseClient();
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user)
      return Response.json(
        { error: "Tu sesión venció. Ingresa nuevamente." },
        { status: 401 },
      );
    const endpoint = new URL(`/v1/images/${kind}`, base);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    let body: ArrayBuffer | undefined;
    if (remove) {
      const path = new URL(request.url).searchParams.get("path");
      if (!path)
        return Response.json({ error: "Falta el archivo." }, { status: 400 });
      endpoint.searchParams.set("path", path);
    } else {
      const incomingType = (request.headers.get("content-type") || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (incomingType !== "image/jpeg" && incomingType !== "image/webp")
        return Response.json({ error: "Formato no válido." }, { status: 415 });
      body = await readLimitedBody(request, 20 * 1024 * 1024);
      headers["Content-Type"] = incomingType;
      const resource = request.headers.get("x-resource-id");
      if (resource) headers["X-Resource-Id"] = resource;
    }
    const result = await fetchWithoutRedirects(endpoint, {
      method: remove ? "DELETE" : "POST",
      headers,
      body,
      signal: AbortSignal.timeout(45000),
      cache: "no-store",
    });
    const responseHeaders = { "Cache-Control": "private, no-store" };
    if (result.status === 204)
      return new Response(null, { status: 204, headers: responseHeaders });
    if (!result.ok) {
      return Response.json(
        {
          error:
            "No se pudo completar la operación. Revisa tu sesión, el archivo y los permisos del recurso.",
        },
        { status: result.status, headers: responseHeaders },
      );
    }
    const payload = await result.json();
    return Response.json(
      remove ? { ok: true } : { path: payload.path, url: payload.url },
      { status: result.status, headers: responseHeaders },
    );
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json(
        { error: error.message },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json(
      {
        error:
          "No se pudo completar la operación con el archivo. Vuelve a intentarlo.",
      },
      { status: 502 },
    );
  }
}
export async function POST(request: Request, { params }: Props) {
  return forward(request, params, false);
}
export async function DELETE(request: Request, { params }: Props) {
  return forward(request, params, true);
}
