import { parseServiceUrl } from "./service-url";

export function getMediaApiUrl(): URL | null {
  const value = process.env.MEDIA_API_URL?.trim();
  if (!value) return null;

  try {
    return parseServiceUrl(value);
  } catch {
    throw new Error(
      "El servicio de archivos requiere HTTPS, o HTTP en localhost, sin credenciales ni parámetros en la URL.",
    );
  }
}
