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
  Camera,
  MapPin,
  Package,
  HelpCircle,
  ShieldAlert,
  UserRound,
} from "lucide-react";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { countries, type RegistrationCountry } from "@/lib/registration";
import {
  uploadImage,
  deleteImage,
  deleteImageByUrl,
  type UploadedImage,
} from "@/lib/media";
import { useBuyerAlerts } from "@/lib/buyer-alerts";

type PersonalProfile = {
  full_name: string;
  phone: string;
  city: string;
  avatar_url?: string;
  stores?: { id: string; name: string } | { id: string; name: string }[];
};

export function Profile() {
  const { user, hasStore, favorites, cart, messageNotifications, notice } =
    useShop();
  const buyerAlerts = useBuyerAlerts(user?.id);
  const country = Object.hasOwn(
    countries,
    String(user?.user_metadata?.country_code),
  )
    ? (user!.user_metadata.country_code as RegistrationCountry)
    : "BO";
  const [profile, setProfile] = useState<PersonalProfile | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>("");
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

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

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
      const nextFullName = String(form.get("name")).trim();
      const nextCity = String(form.get("city"));
      const sb = getSupabase()!;
      const previousAvatarUrl = profile?.avatar_url || null;
      const { error } = await sb
        .from("profiles")
        .update({
          full_name: nextFullName,
          phone: String(form.get("phone")).trim(),
          city: nextCity,
          ...(image ? { avatar_url: image.url } : {}),
        })
        .eq("id", user.id);
      if (error) throw error;
      if (image && previousAvatarUrl && previousAvatarUrl !== image.url) {
        void deleteImageByUrl(previousAvatarUrl, "profiles");
      }
      void sb.auth
        .updateUser({ data: { full_name: nextFullName, city: nextCity } })
        .catch(() => {});
      setAvatarPreview("");
      await load();
      notice("Datos actualizados");
    } catch {
      if (image) await deleteImage(image, "profiles").catch(() => {});
      notice("No se pudieron actualizar tus datos.");
    } finally {
      setBusy(false);
    }
  }

  const ownsStore =
    hasStore ||
    Boolean(
      profile?.stores &&
        (!Array.isArray(profile.stores) || profile.stores.length > 0),
    );
  const shownAvatar = avatarPreview || profile?.avatar_url || "";
  const initials = (profile?.full_name || user?.email || "V")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
  const cartCount = cart.reduce((n, i) => n + i.quantity, 0);

  return (
    <div className="container page-shell">
      <div className="account-app-shell">
        <header className="account-hero-card">
          <div className="account-hero-avatar-wrap">
            {shownAvatar ? (
              <img
                className="account-hero-avatar"
                src={shownAvatar}
                alt="Tu foto de perfil"
              />
            ) : (
              <span className="account-hero-avatar account-hero-initials">
                {initials || <UserRound size={30} />}
              </span>
            )}
          </div>
          <div className="account-hero-info">
            <span className="eyebrow muted">TU CUENTA EN VÉNDAME</span>
            <h1>
              {profile
                ? `Hola, ${profile.full_name.split(" ")[0]}`
                : "Mi cuenta"}
            </h1>
            <p className="account-hero-email">{user?.email}</p>
            <div className="account-hero-pills">
              {profile?.city && (
                <span className="account-meta-pill">
                  <MapPin size={12} aria-hidden="true" />
                  {profile.city}
                </span>
              )}
              <span className="account-meta-pill is-accent">
                <Store size={12} aria-hidden="true" />
                {ownsStore ? "Cuenta con tienda" : "Cuenta personal"}
              </span>
            </div>
          </div>
        </header>

        <section aria-label="Accesos rápidos de tu cuenta">
          <div className="account-tiles-grid">
            <Link href="/compras" className="account-tile">
              <span className="account-tile-icon tile-purple">
                <Package size={21} />
                {buyerAlerts.total > 0 && (
                  <b>{buyerAlerts.total > 99 ? "99+" : buyerAlerts.total}</b>
                )}
              </span>
              <strong>Mis compras</strong>
              <small>
                {buyerAlerts.awaitingPayment > 0
                  ? `${buyerAlerts.awaitingPayment} ${buyerAlerts.awaitingPayment === 1 ? "pago pendiente" : "pagos pendientes"}`
                  : buyerAlerts.updatedOrders > 0
                    ? `${buyerAlerts.updatedOrders} ${buyerAlerts.updatedOrders === 1 ? "pedido actualizado" : "pedidos actualizados"}`
                    : "Pedidos y seguimiento"}
              </small>
            </Link>
            <Link href="/favoritos" className="account-tile">
              <span className="account-tile-icon tile-rose">
                <Heart size={21} />
                {favorites.length > 0 && <b>{favorites.length}</b>}
              </span>
              <strong>Favoritos</strong>
              <small>Productos guardados</small>
            </Link>
            <Link href="/mensajes" className="account-tile">
              <span className="account-tile-icon tile-blue">
                <MessageCircle size={21} />
                {messageNotifications.counts.total > 0 && (
                  <b>{messageNotifications.counts.total}</b>
                )}
              </span>
              <strong>Mensajes</strong>
              <small>Chats con tiendas</small>
            </Link>
            <Link href="/carrito" className="account-tile">
              <span className="account-tile-icon tile-emerald">
                <ShoppingBag size={21} />
                {cartCount > 0 && <b>{cartCount}</b>}
              </span>
              <strong>Mi carrito</strong>
              <small>Artículos por pedir</small>
            </Link>
            <Link
              href={ownsStore ? "/mi-tienda" : "/vender"}
              className="account-tile"
            >
              <span className="account-tile-icon tile-amber">
                <Store size={21} />
              </span>
              <strong>{ownsStore ? "Mi tienda" : "Vender"}</strong>
              <small>
                {ownsStore ? "Gestionar catálogo" : "Abre tu tienda gratis"}
              </small>
            </Link>
            <Link href="/cuenta/recuperar" className="account-tile">
              <span className="account-tile-icon tile-slate">
                <KeyRound size={21} />
              </span>
              <strong>Seguridad</strong>
              <small>Cambiar contraseña</small>
            </Link>
            <Link href="/ayuda" className="account-tile">
              <span className="account-tile-icon tile-teal">
                <HelpCircle size={21} />
              </span>
              <strong>Ayuda</strong>
              <small>Soporte y guías</small>
            </Link>
          </div>
        </section>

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
          <form
            className="content-card account-profile-card form-stack"
            onSubmit={save}
          >
            <div className="account-card-head">
              <div>
                <span className="eyebrow muted">DATOS DEL CLIENTE</span>
                <h2>Tu información personal</h2>
              </div>
              <label className="account-avatar-picker">
                <span className="account-avatar-thumb">
                  {shownAvatar ? (
                    <img src={shownAvatar} alt="" />
                  ) : (
                    <span>{initials || "V"}</span>
                  )}
                  <i>
                    <Camera size={13} />
                  </i>
                </span>
                <span>Cambiar foto</span>
                <input
                  type="file"
                  name="avatar"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
                    setAvatarPreview(file ? URL.createObjectURL(file) : "");
                  }}
                />
              </label>
            </div>

            <div className="form-grid">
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
            </div>

            <div className="account-profile-actions">
              <button disabled={busy} className="button primary">
                {busy ? "Guardando…" : "Guardar cambios"}
              </button>
            </div>
          </form>
        )}

        <section className="content-card account-danger-card">
          <div>
            <h3>
              <ShieldAlert size={16} />
              Sesión y privacidad
            </h3>
            <p>
              Cierra tu sesión en este dispositivo o gestiona la eliminación de
              tu cuenta y datos.
            </p>
          </div>
          <div className="account-footer-actions">
            <button
              type="button"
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
              <LogOut size={16} />
              Cerrar sesión
            </button>
            <Link href="/cuenta/eliminar" className="text-link danger-text">
              Eliminar mi cuenta
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
