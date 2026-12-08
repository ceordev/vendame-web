"use client";
import { useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { categories, cities, categoryLabel } from "@/lib/types";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
export function SellerOnboarding({ onCreated }: { onCreated: () => void }) {
  const [type, setType] = useState("casual");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const methods = form.getAll("methods");
    if (!methods.length) {
      setError("Selecciona al menos un método de pago.");
      return;
    }
    setBusy(true);
    const uploads: UploadedImage[] = [];
    try {
      const ci = await uploadImage(form.get("ci_file") as File, "identity");
      uploads.push(ci);
      let nit: UploadedImage | undefined;
      if (type === "store") {
        nit = await uploadImage(form.get("nit_file") as File, "identity");
        uploads.push(nit);
      }
      const { error } = await getSupabase()!.rpc("onboard_seller", {
        p_store_name: String(form.get("store_name")).trim(),
        p_owner_name: String(form.get("owner_name")).trim(),
        p_payment_recipient_name: String(
          form.get(type === "store" ? "legal_name" : "owner_name"),
        ).trim(),
        p_store_description: String(form.get("description")).trim(),
        p_city: String(form.get("city")),
        p_category: String(form.get("category")),
        p_verification_type: type === "store" ? "nit" : "ci",
        p_document_number:
          type === "store"
            ? String(form.get("nit_number")).trim()
            : String(form.get("ci_number")).trim(),
        p_document_path: nit?.path || ci.path,
        p_ci_document_number: String(form.get("ci_number")).trim(),
        p_ci_document_path: ci.path,
        p_nit_legal_name:
          type === "store" ? String(form.get("legal_name")).trim() : null,
        p_seller_type: type,
        p_accepted_payment_methods: methods,
        p_physical_address: String(form.get("address") || "").trim() || null,
        p_latitude: null,
        p_longitude: null,
      });
      if (error) throw error;
      onCreated();
    } catch (e) {
      await Promise.allSettled(
        uploads.map((image) => deleteImage(image, "identity")),
      );
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo crear tu tienda. Revisa tus datos y vuelve a intentarlo.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="seller-onboarding">
      <div className="page-heading">
        <h1>Dale un lugar a lo que vendes</h1>
        <p>
          Crea tu tienda con la misma cuenta de Vendame. Los documentos son
          privados y la revisión puede tomar hasta 72 horas hábiles.
        </p>
      </div>
      <form className="content-card form-stack" onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend>Tu negocio</legend>
          <label>
            Tipo de vendedor
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="casual">Casual · Vendo artículos propios</option>
              <option value="entrepreneur">
                Emprendedor · Tengo un negocio
              </option>
              <option value="store">Tienda · Tengo un negocio con NIT</option>
            </select>
          </label>
          <label>
            Nombre de tu tienda o catálogo
            <input name="store_name" minLength={3} maxLength={80} required />
          </label>
          <label>
            Nombre completo del titular o representante
            <input
              name="owner_name"
              minLength={3}
              maxLength={100}
              required
              autoComplete="name"
            />
          </label>
          <label>
            Descripción
            <textarea
              name="description"
              minLength={10}
              maxLength={1000}
              required
              rows={4}
            />
          </label>
          <label>
            Ciudad de despacho
            <select name="city" required defaultValue="">
              <option disabled value="">
                Selecciona tu ciudad
              </option>
              {cities.slice(1).map((city) => (
                <option key={city}>{city}</option>
              ))}
            </select>
          </label>
          <label>
            Categoría principal
            <select name="category" required>
              {categories.slice(1).map((category) => (
                <option key={category} value={category}>
                  {categoryLabel(category)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Dirección del local (opcional)
            <input name="address" maxLength={250} />
          </label>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Identidad</legend>
          <label>
            Número de CI y extensión
            <input name="ci_number" minLength={4} maxLength={40} required />
          </label>
          <label>
            Foto frontal del CI
            <input
              name="ci_file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              required
            />
          </label>
          {type === "store" && (
            <>
              <label>
                Razón social
                <input
                  name="legal_name"
                  minLength={3}
                  maxLength={120}
                  required
                />
              </label>
              <label>
                Número de NIT
                <input
                  name="nit_number"
                  inputMode="numeric"
                  pattern="[0-9]+"
                  required
                />
              </label>
              <label>
                Documento de NIT
                <input
                  name="nit_file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  required
                />
              </label>
            </>
          )}
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Pagos que aceptas coordinar</legend>
          {[
            ["cash", "Efectivo"],
            ["qr", "QR"],
            ["bank_transfer", "Transferencia bancaria"],
          ].map(([value, label]) => (
            <label key={value} className="check-label">
              <input type="checkbox" name="methods" value={value} />
              {label}
            </label>
          ))}
          <p className="field-hint">
            Los cobros deben ir a nombre del titular verificado o de la razón
            social correspondiente. Vendame no recibe ni custodia los pagos.
          </p>
          <label className="check-label">
            <input type="checkbox" required />
            <span>
              Acepto los{" "}
              <Link
                href="/legal/vendedores"
                target="_blank"
                className="text-link"
              >
                términos para vendedores
              </Link>{" "}
              y la{" "}
              <Link
                href="/legal/privacidad"
                target="_blank"
                className="text-link"
              >
                política de privacidad
              </Link>
              .
            </span>
          </label>
        </fieldset>
        {error && (
          <p className="form-status form-error" role="alert">
            {error}
          </p>
        )}
        <button className="button primary" disabled={busy}>
          {busy ? "Guardando información…" : "Crear mi tienda"}
        </button>
      </form>
    </section>
  );
}
