"use client";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { requirePro } from "@/lib/pro-access";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";

type StoreProfile = {
  name: string;
  description: string;
  city: string;
  public_status?: string;
  instagram_url?: string;
  facebook_url?: string;
  tiktok_url?: string;
  whatsapp_url?: string;
  website_url?: string;
  business_mode: string;
  physical_address?: string;
  latitude?: number;
  longitude?: number;
  logo_url?: string;
  banner_url?: string;
  primary_color?: string;
  accent_color?: string;
  emphasis_color?: string;
  banner_position_y?: number;
  logo_position_x?: number;
  logo_position_y?: number;
};
export function ProStoreEditor({ storeId }: { storeId: string }) {
  const [store, setStore] = useState<StoreProfile | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setError("");
    setStore(null);
    void (async () => {
      try {
        await requirePro();
        const result = await getSupabase()!
          .from("stores")
          .select(
            "name,description,city,public_status,instagram_url,facebook_url,tiktok_url,whatsapp_url,website_url,business_mode,physical_address,latitude,longitude,logo_url,banner_url,primary_color:brand_primary_color,accent_color:brand_accent_color,emphasis_color:brand_emphasis_color,banner_position_y,logo_position_x,logo_position_y",
          )
          .eq("id", storeId)
          .single();
        if (result.error) throw result.error;
        if (!cancelled) setStore(result.data);
      } catch {
        if (!cancelled)
          setError(
            "No se pudo cargar la identidad de tu tienda. Revisa tu suscripción e intenta nuevamente.",
          );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storeId, retry]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !store) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setMessage("");
    const uploads: { image: UploadedImage; kind: "profiles" | "products" }[] =
      [];
    let saved = false;
    try {
      await requirePro();
      const values: Record<string, unknown> = {};
      for (const name of [
        "name",
        "description",
        "city",
        "public_status",
        "instagram_url",
        "facebook_url",
        "tiktok_url",
        "whatsapp_url",
        "website_url",
        "business_mode",
        "physical_address",
        "primary_color",
        "accent_color",
        "emphasis_color",
      ])
        values[`p_${name}`] = String(form.get(name) || "").trim() || null;
      for (const name of ["latitude", "longitude"])
        values[`p_${name}`] = form.get(name) ? Number(form.get(name)) : null;
      for (const name of [
        "banner_position_y",
        "logo_position_x",
        "logo_position_y",
      ])
        values[`p_${name}`] = Number(form.get(name) || 0);
      for (const kind of ["logo", "banner"] as const) {
        const file = form.get(kind) as File;
        let url = store[`${kind}_url`] || null;
        if (file?.size) {
          const image = await uploadImage(
            file,
            kind === "logo" ? "profiles" : "products",
          );
          uploads.push({
            image,
            kind: kind === "logo" ? "profiles" : "products",
          });
          url = image.url;
        }
        values[`p_${kind}_url`] = url;
      }
      const result = await getSupabase()!.rpc(
        "update_my_store_pro_profile",
        values,
      );
      if (result.error) throw result.error;
      saved = true;
      setMessage("Identidad de tu tienda actualizada.");
      setRetry((n) => n + 1);
    } catch {
      if (!saved)
        await Promise.all(
          uploads.map(({ image, kind }) =>
            deleteImage(image, kind).catch(() => {}),
          ),
        );
      setError(
        "No se pudo guardar. Revisa los datos, enlaces y tu suscripción vigente.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="content-card form-stack">
      <h2>Identidad comercial Pro</h2>
      {error && (
        <p className="field-error" role="alert">
          {error}
          <button className="text-link" onClick={() => setRetry((n) => n + 1)}>
            Reintentar
          </button>
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!store ? (
        !error && <p role="status">Cargando presentación…</p>
      ) : (
        <form className="form-stack" onSubmit={save}>
          <fieldset className="pro-form-grid" disabled={busy}>
            <label>
              Nombre de la tienda
              <input
                name="name"
                defaultValue={store.name}
                minLength={2}
                maxLength={90}
                required
              />
            </label>
            <label>
              Ciudad de la tienda
              <input
                name="city"
                defaultValue={store.city}
                minLength={2}
                maxLength={90}
                required
              />
            </label>
            <label className="pro-wide">
              Descripción
              <textarea
                name="description"
                defaultValue={store.description}
                minLength={20}
                maxLength={600}
                required
              />
            </label>
            <label>
              Novedad pública
              <input
                name="public_status"
                defaultValue={store.public_status || ""}
                maxLength={280}
              />
            </label>
            <label>
              Logo
              <input
                name="logo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
              />
              {store.logo_url && (
                <img
                  src={store.logo_url}
                  alt="Logo actual"
                  width={72}
                  height={72}
                />
              )}
            </label>
            <label>
              Banner
              <input
                name="banner"
                type="file"
                accept="image/jpeg,image/png,image/webp"
              />
              {store.banner_url && (
                <img
                  src={store.banner_url}
                  alt="Banner actual"
                  className="pro-banner-preview"
                />
              )}
            </label>
            {[
              ["primary_color", "Color principal", "#6D4AFF"],
              ["accent_color", "Color de fondo", "#EEE9FF"],
              ["emphasis_color", "Color de énfasis", "#6D4AFF"],
            ].map(([name, label, fallback]) => (
              <label key={name}>
                {label}
                <input
                  type="color"
                  name={name}
                  defaultValue={
                    (store[name as keyof StoreProfile] as string) || fallback
                  }
                />
              </label>
            ))}
            {[
              ["instagram_url", "Instagram"],
              ["facebook_url", "Facebook"],
              ["tiktok_url", "TikTok"],
              ["whatsapp_url", "WhatsApp"],
              ["website_url", "Sitio web"],
            ].map(([name, label]) => (
              <label key={name}>
                {label}
                <input
                  type="url"
                  name={name}
                  defaultValue={
                    (store[name as keyof StoreProfile] as string) || ""
                  }
                  maxLength={500}
                  placeholder="https://"
                />
              </label>
            ))}
            <label>
              Modalidad
              <select name="business_mode" defaultValue={store.business_mode}>
                {[
                  ["virtual", "Virtual"],
                  ["physical", "Física"],
                  ["hybrid", "Híbrida"],
                ].map(([v, l]) => (
                  <option value={v} key={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Dirección física
              <input
                name="physical_address"
                defaultValue={store.physical_address || ""}
                maxLength={180}
              />
            </label>
            <label>
              Latitud
              <input
                type="number"
                name="latitude"
                min={-90}
                max={90}
                step="any"
                defaultValue={store.latitude ?? ""}
              />
            </label>
            <label>
              Longitud
              <input
                type="number"
                name="longitude"
                min={-180}
                max={180}
                step="any"
                defaultValue={store.longitude ?? ""}
              />
            </label>
            {[
              ["banner_position_y", "Encuadre vertical del banner"],
              ["logo_position_x", "Encuadre horizontal del logo"],
              ["logo_position_y", "Encuadre vertical del logo"],
            ].map(([name, label]) => (
              <label key={name}>
                {label}
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  name={name}
                  defaultValue={Number(store[name as keyof StoreProfile] || 0)}
                />
              </label>
            ))}
            <button className="button primary">
              {busy ? "Guardando…" : "Guardar identidad Pro"}
            </button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
