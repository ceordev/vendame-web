"use client";
import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Copy, Download, Share2 } from "lucide-react";
import { getFreshAccessToken } from "@/lib/supabase";

const DEFAULT_QR_LOGO = "/brand/isotipo.png";

function makeCircularLogoDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 128;
        const pad = 8;
        const inner = size - pad * 2;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable"));
          return;
        }
        // Crisp white circular halo behind the store logo
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, inner / 2, 0, Math.PI * 2);
        ctx.clip();

        // Cover-crop centered square
        const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
        const sx = ((img.naturalWidth || img.width) - side) / 2;
        const sy = ((img.naturalHeight || img.height) - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, pad, pad, inner, inner);
        ctx.restore();

        resolve(canvas.toDataURL("image/png"));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Image load failed"));
    };
    img.src = objectUrl;
  });
}

export function StoreShare({
  storeId,
  name,
  isPro = false,
  logoUrl,
}: {
  storeId: string;
  name: string;
  isPro?: boolean;
  logoUrl?: string | null;
}) {
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState("");
  const [logoSrc, setLogoSrc] = useState(DEFAULT_QR_LOGO);
  const [isCustomLogo, setIsCustomLogo] = useState(false);
  const [logoReady, setLogoReady] = useState(false);
  const qr = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    setUrl(new URL(`/tienda/${storeId}`, window.location.origin).href);
  }, [storeId]);
  useEffect(() => {
    let cancelled = false;
    const rawLogo = isPro ? String(logoUrl || "").trim() : "";
    if (!rawLogo) {
      setLogoSrc((prev) => {
        if (prev !== DEFAULT_QR_LOGO) setLogoReady(false);
        return DEFAULT_QR_LOGO;
      });
      setIsCustomLogo(false);
      return;
    }
    setLogoReady(false);
    async function loadStoreLogo() {
      try {
        let blob: Blob | null = null;
        if (rawLogo.startsWith("/") && !rawLogo.startsWith("//")) {
          const res = await fetch(rawLogo);
          if (res.ok) blob = await res.blob();
        } else {
          const token = await getFreshAccessToken(false);
          if (token) {
            const proxyUrl = `/api/media/file?url=${encodeURIComponent(rawLogo)}`;
            let res = await fetch(proxyUrl, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (res.status === 401) {
              const fresh = await getFreshAccessToken(true);
              if (fresh) {
                res = await fetch(proxyUrl, {
                  headers: { Authorization: `Bearer ${fresh}` },
                });
              }
            }
            if (res.ok) blob = await res.blob();
          }
          if (!blob) {
            const direct = await fetch(rawLogo, { mode: "cors" });
            if (direct.ok) blob = await direct.blob();
          }
        }
        if (!blob) throw new Error("No logo blob");
        const dataUrl = await makeCircularLogoDataUrl(blob);
        if (!cancelled) {
          setLogoSrc(dataUrl);
          setIsCustomLogo(true);
        }
      } catch {
        if (!cancelled) {
          setLogoSrc(DEFAULT_QR_LOGO);
          setIsCustomLogo(false);
          setLogoReady(true);
        }
      }
    }
    void loadStoreLogo();
    return () => {
      cancelled = true;
    };
  }, [isPro, logoUrl]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Enlace copiado.");
    } catch {
      setMessage("Selecciona el enlace y cópialo para compartirlo.");
    }
  }
  async function share() {
    try {
      if (navigator.share)
        await navigator.share({
          title: name,
          text: `Visita ${name} en Vendame`,
          url,
        });
      else await copy();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setMessage("No se pudo abrir el menú. Puedes copiar el enlace.");
    }
  }
  return (
    <section className="content-card store-share" aria-label="Compartir tienda">
      <div>
        <span className="eyebrow muted">TU TIENDA, A UN ESCANEO</span>
        <h2>El link de mi tienda</h2>
        <p>
          Comparte tu catálogo en redes, mensajes o impreso. El enlace sigue
          siendo el mismo cuando actualizas tus productos.
        </p>
        <label>
          Enlace de la tienda
          <input value={url} readOnly onFocus={(e) => e.target.select()} />
        </label>
        <div className="seller-nav">
          <button
            type="button"
            className="button primary"
            onClick={() => void share()}
            disabled={!url}
          >
            <Share2 size={17} />
            Compartir tienda
          </button>
          <button
            type="button"
            className="button outlined"
            onClick={() => void copy()}
            disabled={!url}
          >
            <Copy size={17} />
            Copiar enlace
          </button>
          <button
            type="button"
            className="button outlined"
            disabled={!url || !logoReady}
            onClick={() => {
              try {
                const link = document.createElement("a");
                link.download = `vendame-tienda-${storeId}.png`;
                link.href = qr.current!.toDataURL("image/png");
                link.click();
              } catch {
                setMessage("No se pudo descargar el QR. Intenta nuevamente.");
              }
            }}
          >
            <Download size={17} />
            Descargar QR
          </button>
        </div>
        <p role="status">{message}</p>
      </div>
      {url && (
        <div className="store-qr">
          <QRCodeCanvas
            key={logoSrc}
            ref={qr}
            value={url}
            size={280}
            level="H"
            marginSize={4}
            imageSettings={{
              src: logoSrc,
              width: isCustomLogo ? 48 : 38,
              height: isCustomLogo ? 48 : 38,
              excavate: true,
              crossOrigin: "anonymous",
            }}
            title={`QR para visitar ${name}`}
          />
          <strong>{name}</strong>
          <span>Encuéntranos en Vendame</span>
          <img
            key={`preload-${logoSrc}`}
            src={logoSrc}
            alt=""
            width={1}
            height={1}
            style={{ display: "none" }}
            onLoad={() => setLogoReady(true)}
            onError={() => {
              if (logoSrc !== DEFAULT_QR_LOGO) {
                setLogoSrc(DEFAULT_QR_LOGO);
                setIsCustomLogo(false);
              } else {
                setMessage("No se pudo cargar el logo del QR.");
              }
            }}
          />
        </div>
      )}
    </section>
  );
}
