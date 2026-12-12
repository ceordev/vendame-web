"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Heart,
  MessageCircle,
  ShoppingBag,
  Store,
  LogOut,
  KeyRound,
} from "lucide-react";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { countries, type RegistrationCountry } from "@/lib/registration";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
type PersonalProfile = {
  full_name: string;
  phone: string;
  city: string;
  avatar_url?: string;
  stores?: { id: string; name: string } | { id: string; name: string }[];
};
export function Profile() {
  const { user, notice } = useShop();
  const country = Object.hasOwn(
    countries,
    String(user?.user_metadata?.country_code),
  )
    ? (user!.user_metadata.country_code as RegistrationCountry)
    : "BO";
  const [profile, setProfile] = useState<PersonalProfile | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!user) return;
    setError("");
    try {
      const { data, error } = await getSupabase()!.rpc("get_my_profile");
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error("Missing profile");
      setProfile(row);
    } catch {
      setError("No se pudo cargar tu perfil. Intenta nuevamente.");
    }
  }, [user]);
  useEffect(() => {
    void load();
  }, [load]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || busy) return;
    const form = new FormData(event.currentTarget);
    if (
      String(form.get("name") || "").trim().length < 3 ||
      String(form.get("phone") || "").replace(/\D/g, "").length < 8
    ) {
      notice("Revisa tu nombre y un celular válido de al menos 8 dígitos.");
      return;
    }
    setBusy(true);
    let image: UploadedImage | undefined;
    try {
      const file = form.get("avatar") as File;
      if (file?.size) image = await uploadImage(file, "profiles");
      const { error } = await getSupabase()!
        .from("profiles")
        .update({
          full_name: String(form.get("name")).trim(),
          phone: String(form.get("phone")).trim(),
          city: String(form.get("city")),
          ...(image ? { avatar_url: image.url } : {}),
        })
        .eq("id", user.id);
      if (error) throw error;
      await load();
      notice("Datos actualizados");
    } catch {
      if (image) await deleteImage(image, "profiles").catch(() => {});
      notice("No se pudieron actualizar tus datos.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container page-shell">
      <div className="account-dashboard">
        <div className="page-heading">
          <span className="eyebrow muted">TU ESPACIO EN VENDAME</span>
          <h1>
            {profile ? `Hola, ${profile.full_name.split(" ")[0]}` : "Mi cuenta"}
          </h1>
          <p>{user?.email}</p>
        </div>
        {error ? (
          <div className="form-status form-error" role="alert">
            {error}
            <button className="text-link" onClick={() => void load()}>
              Reintentar
            </button>
          </div>
        ) : !profile ? (
          <p className="loading">Cargando perfil…</p>
        ) : (
          <form className="content-card form-stack" onSubmit={save}>
            <h2>Mis datos</h2>
            {profile.avatar_url && (
              <img
                className="profile-avatar"
                src={profile.avatar_url}
                alt="Mi foto de perfil"
              />
            )}
            <label>
              Foto de perfil
              <input
                type="file"
                name="avatar"
                accept="image/jpeg,image/png,image/webp"
              />
            </label>
            <label>
              Nombre completo
              <input
                name="name"
                defaultValue={profile.full_name}
                minLength={3}
                maxLength={100}
                required
              />
            </label>
            <label>
              Celular
              <input
                name="phone"
                type="tel"
                inputMode="tel"
                pattern="\+?[0-9]{8,15}"
                onInput={(e) => {
                  const input = e.currentTarget;
                  input.value =
                    (input.value.startsWith("+") ? "+" : "") +
                    input.value.replace(/\D/g, "");
                }}
                defaultValue={profile.phone}
                minLength={8}
                maxLength={16}
                required
              />
            </label>
            <label>
              Ciudad
              <select name="city" defaultValue={profile.city} required>
                {profile.city &&
                  !(countries[country].cities as readonly string[]).includes(
                    profile.city,
                  ) && <option value={profile.city}>{profile.city}</option>}
                {countries[country].cities.map((city) => (
                  <option key={city}>{city}</option>
                ))}
              </select>
            </label>
            <button disabled={busy} className="button primary">
              {busy ? "Guardando…" : "Guardar cambios"}
            </button>
          </form>
        )}
        <div className="account-links">
          <Link href="/favoritos">
            <Heart />
            Mis favoritos
          </Link>
          <Link href="/carrito">
            <ShoppingBag />
            Mi carrito
          </Link>
          <Link href="/mensajes">
            <MessageCircle />
            Mis mensajes
          </Link>
          <Link href="/compras">
            <ShoppingBag />
            Mis compras
          </Link>
          <Link href="/mi-tienda">
            <Store />
            {profile?.stores &&
            (!Array.isArray(profile.stores) || profile.stores.length > 0)
                ? "Cambiar a vista de tienda"
              : "Quiero vender · Crear mi tienda"}
          </Link>
          <Link href="/cuenta/recuperar">
            <KeyRound />
            Cambiar contraseña
          </Link>
        </div>
        <button
          className="button outlined"
          disabled={busy}
          onClick={async () => {
            const { error } = await getSupabase()!.auth.signOut({
              scope: "local",
            });
            if (error) notice("No se pudo cerrar la sesión.");
            else notice("Sesión cerrada en este navegador");
          }}
        >
          <LogOut size={18} />
          Cerrar sesión
        </button>
        <section className="content-card account-danger">
          <h2>Eliminar mi cuenta</h2>
          <p>
            Consulta el estado de tu solicitud, revisa los asuntos pendientes y
            gestiona la eliminación de tu cuenta y datos.
          </p>
          <Link href="/cuenta/eliminar" className="text-link danger-text">
            Gestionar eliminación de cuenta
          </Link>
        </section>
      </div>
    </div>
  );
}
