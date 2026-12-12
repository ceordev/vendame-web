"use client";
import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Copy, Download, Share2 } from "lucide-react";

export function StoreShare({
  storeId,
  name,
}: {
  storeId: string;
  name: string;
}) {
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState("");
  const [logoReady, setLogoReady] = useState(false);
  const qr = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    setUrl(new URL(`/tienda/${storeId}`, window.location.origin).href);
  }, [storeId]);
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
            ref={qr}
            value={url}
            size={280}
            level="H"
            marginSize={4}
            imageSettings={{
              src: "/brand/isotipo.png",
              width: 38,
              height: 38,
              excavate: true,
              crossOrigin: "anonymous",
            }}
            title={`QR para visitar ${name}`}
          />
          <strong>{name}</strong>
          <span>Encuéntranos en Vendame</span>
          <img
            src="/brand/isotipo.png"
            alt=""
            width={1}
            height={1}
            style={{ display: "none" }}
            onLoad={() => setLogoReady(true)}
            onError={() => setMessage("No se pudo cargar el logo del QR.")}
          />
        </div>
      )}
    </section>
  );
}
