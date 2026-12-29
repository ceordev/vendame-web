"use client";
import { useEffect, useRef, useState } from "react";
import { getFreshAccessToken } from "@/lib/supabase";
import { Dialog } from "./dialog";
import { useShop } from "./providers";

const MAX_PROTECTED_CACHE = 60;
let protectedCacheOwner: string | null = null;
const protectedImageCache = new Map<string, string>();

function clearProtectedCache() {
  for (const objectUrl of protectedImageCache.values()) {
    URL.revokeObjectURL(objectUrl);
  }
  protectedImageCache.clear();
}

function ensureCacheOwner(ownerId: string | null) {
  if (protectedCacheOwner !== ownerId) {
    clearProtectedCache();
    protectedCacheOwner = ownerId;
  }
}

function readProtectedCache(ownerId: string | null, url: string): string | null {
  if (!ownerId) return null;
  ensureCacheOwner(ownerId);
  const hit = protectedImageCache.get(url);
  if (!hit) return null;
  // Refresh LRU recency
  protectedImageCache.delete(url);
  protectedImageCache.set(url, hit);
  return hit;
}

function writeProtectedCache(
  ownerId: string | null,
  url: string,
  objectUrl: string,
) {
  if (!ownerId) {
    URL.revokeObjectURL(objectUrl);
    return;
  }
  ensureCacheOwner(ownerId);
  if (protectedImageCache.has(url)) {
    const prev = protectedImageCache.get(url);
    if (prev && prev !== objectUrl) URL.revokeObjectURL(prev);
    protectedImageCache.delete(url);
  } else if (protectedImageCache.size >= MAX_PROTECTED_CACHE) {
    const oldestKey = protectedImageCache.keys().next().value;
    if (oldestKey) {
      const oldestUrl = protectedImageCache.get(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
      protectedImageCache.delete(oldestKey);
    }
  }
  protectedImageCache.set(url, objectUrl);
}

export function ProtectedImage({
  url,
  alt,
  showAction = false,
  largeZoom = false,
  onClick,
}: {
  url: string;
  alt: string;
  showAction?: boolean;
  largeZoom?: boolean;
  onClick?: () => void;
}) {
  const { user } = useShop();
  const ownerId = user?.id || null;
  const [src, setSrc] = useState(() => readProtectedCache(ownerId, url) || "");
  const [error, setError] = useState(false);
  const [visible, setVisible] = useState(() =>
    Boolean(readProtectedCache(ownerId, url)),
  );
  const [zooming, setZooming] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const hostRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    ensureCacheOwner(ownerId);
    const cached = readProtectedCache(ownerId, url);
    if (cached) {
      setSrc(cached);
      setError(false);
      setVisible(true);
      return;
    }
    setSrc("");
    setError(false);
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    setVisible(false);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ownerId, url]);

  useEffect(() => {
    if (!visible || !ownerId) return;
    const cached = readProtectedCache(ownerId, url);
    if (cached) {
      setSrc(cached);
      setError(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    (async () => {
      try {
        const loadWithToken = async (forceRefresh = false) => {
          const token = await getFreshAccessToken(forceRefresh);
          if (!token) throw Error();
          return fetch(`/api/media/file?url=${encodeURIComponent(url)}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          });
        };
        let response = await loadWithToken(false);
        if (response.status === 401) {
          response = await loadWithToken(true);
        }
        if (!response.ok) throw Error();
        const objectUrl = URL.createObjectURL(await response.blob());
        writeProtectedCache(ownerId, url, objectUrl);
        if (active) setSrc(objectUrl);
      } catch {
        if (active && !controller.signal.aborted) setError(true);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [ownerId, url, visible]);

  return (
    <span
      ref={hostRef}
      className={`protected-image-wrap${largeZoom ? " is-large-zoom" : ""}`}
    >
      {error ? (
        <span className="field-hint">
          No se pudo cargar {alt.toLowerCase()}.
        </span>
      ) : src ? (
        largeZoom ? (
          <div className="proof-zoom-viewer">
            <div
              className={`proof-zoom-stage${zooming ? " is-zooming" : ""}`}
              onMouseEnter={() => setZooming(true)}
              onMouseLeave={() => setZooming(false)}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = Math.max(
                  0,
                  Math.min(100, ((e.clientX - rect.left) / rect.width) * 100),
                );
                const y = Math.max(
                  0,
                  Math.min(100, ((e.clientY - rect.top) / rect.height) * 100),
                );
                setZoomOrigin({ x, y });
              }}
            >
              <img
                src={src}
                alt={alt}
                className="proof-zoom-image"
                style={{
                  transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                }}
              />
            </div>
            <div className="proof-zoom-footer">
              <span className="field-hint" style={{ margin: 0 }}>
                Pasa el cursor sobre la imagen para acercar con lupa.
              </span>
              {showAction && (
                <a
                  href={src}
                  target="_blank"
                  rel="noreferrer"
                  className="text-link"
                >
                  Abrir en pestaña nueva ↗
                </a>
              )}
            </div>
          </div>
        ) : onClick ? (
          <button
            type="button"
            className="protected-image-btn"
            onClick={onClick}
            aria-label={`Ampliar ${alt.toLowerCase()}`}
          >
            <img
              src={src}
              alt={alt}
              className="proof-image"
              loading="lazy"
              decoding="async"
            />
          </button>
        ) : (
          <a href={src} target="_blank" rel="noreferrer">
            <img
              src={src}
              alt={alt}
              className="proof-image"
              loading="lazy"
              decoding="async"
            />
            {showAction && <span className="proof-open">Ampliar imagen ↗</span>}
          </a>
        )
      ) : (
        <span className="field-hint">Cargando imagen…</span>
      )}
    </span>
  );
}

export function PaymentProofTrigger({
  url,
  label = "Ver comprobante de pago adjunto",
  style,
}: {
  url: string;
  label?: string;
  style?: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="text-link"
        style={style}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      <Dialog
        open={open}
        title="Comprobante de pago"
        className="proof-viewer-dialog"
        onClose={() => setOpen(false)}
      >
        <ProtectedImage
          url={url}
          alt="Comprobante de pago"
          showAction
          largeZoom
        />
      </Dialog>
    </>
  );
}
