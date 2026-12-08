export function getMediaApiUrl(): URL | null {
  const value = process.env.MEDIA_API_URL?.trim();
  if (!value) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      "La URL del servicio de archivos no tiene un formato válido.",
    );
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "El servicio de archivos requiere una URL HTTP(S) sin credenciales ni parámetros.",
    );
  }
  return url;
}
