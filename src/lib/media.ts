import { getFreshAccessToken } from "./supabase";
export type MediaKind =
  "identity" | "products" | "profiles" | "proofs" | "claims" | "chat";
export type UploadedImage = { path: string; url: string };
let workerAcceptsWebp = true;
function encodeCanvas(
  canvas: HTMLCanvasElement,
  mime: "image/webp" | "image/jpeg",
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => (blob && blob.type === mime ? resolve(blob) : resolve(null)),
        mime,
        quality,
      );
    } catch {
      resolve(null);
    }
  });
}
async function authHeaders(forceRefresh = false) {
  const token = await getFreshAccessToken(forceRefresh);
  if (!token) throw new Error("Inicia sesión para subir archivos.");
  return { Authorization: `Bearer ${token}` };
}
export async function uploadImage(
  file: File,
  kind: MediaKind,
  resourceId?: string,
): Promise<UploadedImage> {
  if (!file.size || file.size > 20 * 1024 * 1024)
    throw new Error("La imagen debe pesar menos de 20 MB.");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Selecciona una imagen JPG, PNG o WebP.");
  const sizes = {
    identity: 1920,
    products: 1600,
    profiles: 640,
    proofs: 1920,
    claims: 1920,
    chat: 1280,
  };
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(
    1,
    sizes[kind] / Math.max(bitmap.width, bitmap.height),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("No se pudo preparar la imagen.");
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encodeAsJpeg = (quality: number) => {
    const jpegCanvas = document.createElement("canvas");
    jpegCanvas.width = canvas.width;
    jpegCanvas.height = canvas.height;
    const jCtx = jpegCanvas.getContext("2d");
    if (!jCtx) return Promise.resolve(null);
    jCtx.fillStyle = "#fff";
    jCtx.fillRect(0, 0, jpegCanvas.width, jpegCanvas.height);
    jCtx.drawImage(canvas, 0, 0);
    return encodeCanvas(jpegCanvas, "image/jpeg", quality);
  };
  let contentType: "image/webp" | "image/jpeg" = "image/jpeg";
  let image: Blob | null = null;
  if (workerAcceptsWebp) {
    const webpBlob = await encodeCanvas(
      canvas,
      "image/webp",
      kind === "chat" ? 0.74 : 0.82,
    );
    if (webpBlob) {
      image = webpBlob;
      contentType = "image/webp";
    }
  }
  if (!image) {
    image = await encodeAsJpeg(kind === "chat" ? 0.76 : 0.84);
    contentType = "image/jpeg";
  }
  if (!image) throw new Error("No se pudo preparar la imagen.");
  const sendUpload = async (
    blob: Blob,
    mime: "image/webp" | "image/jpeg",
    forceRefresh = false,
  ) => {
    const headers: Record<string, string> = {
      ...(await authHeaders(forceRefresh)),
      "Content-Type": mime,
    };
    if (resourceId) headers["X-Resource-Id"] = resourceId;
    return fetch(`/api/media/${kind}`, {
      method: "POST",
      headers,
      body: blob,
    });
  };
  let response = await sendUpload(image, contentType, false);
  if (response.status === 401) {
    response = await sendUpload(image, contentType, true);
  }
  if (response.status === 415 && contentType === "image/webp") {
    workerAcceptsWebp = false;
    const jpegBlob = await encodeAsJpeg(kind === "chat" ? 0.76 : 0.84);
    if (!jpegBlob) throw new Error("No se pudo preparar la imagen.");
    response = await sendUpload(jpegBlob, "image/jpeg", false);
    if (response.status === 401) {
      response = await sendUpload(jpegBlob, "image/jpeg", true);
    }
  }
  const data = await response.json();
  if (!response.ok || !data.path || !data.url)
    throw new Error(data.error || "No se pudo subir la imagen.");
  return data;
}
export async function deleteImage(image: UploadedImage, kind: MediaKind) {
  const sendDelete = async (forceRefresh = false) =>
    fetch(`/api/media/${kind}?path=${encodeURIComponent(image.path)}`, {
      method: "DELETE",
      headers: await authHeaders(forceRefresh),
    });
  let response = await sendDelete(false);
  if (response.status === 401) {
    response = await sendDelete(true);
  }
  if (!response.ok) throw new Error("No se pudo quitar el archivo.");
}
export function extractMediaPath(
  rawUrl: string | null | undefined,
  kind: MediaKind,
): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    const prefixPublic = `/v1/public/${kind}/`;
    const prefixPrivate = `/v1/private/${kind}/`;
    const prefix = parsed.pathname.startsWith(prefixPublic)
      ? prefixPublic
      : parsed.pathname.startsWith(prefixPrivate)
        ? prefixPrivate
        : null;
    if (!prefix) return null;
    const encoded = parsed.pathname.slice(prefix.length);
    if (!encoded) return null;
    return encoded
      .split("/")
      .map((segment) => decodeURIComponent(segment))
      .join("/");
  } catch {
    return null;
  }
}
export async function deleteImageByUrl(
  rawUrl: string | null | undefined,
  kind: MediaKind,
): Promise<void> {
  const path = extractMediaPath(rawUrl, kind);
  if (!path || !rawUrl) return;
  await deleteImage({ path, url: rawUrl }, kind).catch(() => {});
}
