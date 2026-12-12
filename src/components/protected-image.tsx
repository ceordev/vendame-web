"use client";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
export function ProtectedImage({
  url,
  alt,
  showAction = false,
}: {
  url: string;
  alt: string;
  showAction?: boolean;
}) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    setSrc("");
    setError(false);
    let active = true;
    let objectUrl = "";
    const controller = new AbortController();
    (async () => {
      try {
        const { data } = await getSupabase()!.auth.getSession();
        if (!data.session) throw Error();
        const response = await fetch(
          `/api/media/file?url=${encodeURIComponent(url)}`,
          {
            headers: { Authorization: `Bearer ${data.session.access_token}` },
            signal: controller.signal,
          },
        );
        if (!response.ok) throw Error();
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) setSrc(objectUrl);
      } catch {
        if (active) setError(true);
      }
    })();
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return error ? (
    <span className="field-hint">No se pudo cargar {alt.toLowerCase()}.</span>
  ) : src ? (
    <a href={src} target="_blank" rel="noreferrer">
      <img src={src} alt={alt} className="proof-image" />
      {showAction && <span className="proof-open">Ampliar imagen ↗</span>}
    </a>
  ) : (
    <span className="field-hint">Cargando imagen…</span>
  );
}
