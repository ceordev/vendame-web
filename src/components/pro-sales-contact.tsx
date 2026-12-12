"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useShop } from "./providers";
import { getSupabase } from "@/lib/supabase";
import { countries } from "@/lib/registration";
import { money } from "@/lib/types";
import type { PublicPlan } from "@/lib/public-offer";
export function ProSalesContact({
  plan,
  onClose,
}: {
  plan: PublicPlan;
  onClose: () => void;
}) {
  const { user } = useShop();
  const initial = String(user?.user_metadata?.country_code || "");
  const [country, setCountry] = useState(
      initial && initial !== "BO" && Object.hasOwn(countries, initial)
        ? countries[initial as keyof typeof countries].name
        : "",
    ),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  const requestKey = useRef(""),
    lock = useRef(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current || !user) return;
    lock.current = true;
    setBusy(true);
    setError("");
    requestKey.current ||= crypto.randomUUID();
    try {
      const result = await getSupabase()!.rpc("request_pro_sales_contact", {
        p_plan_id: plan.id,
        p_request_key: requestKey.current,
        p_country: country.trim(),
        p_message: message.trim(),
      });
      if (result.error) throw result.error;
      setSent(true);
    } catch {
      setError(
        "No pudimos registrar la solicitud. Revisa tu conexión y vuelve a intentar. Si ya tenías una solicitud pendiente, se conservará sin duplicarse.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      className="pro-sales-contact content-card"
      role="region"
      aria-label="Contactar con ventas"
    >
      <header>
        <h3>Hablemos de tu tienda</h3>
        <button
          className="text-link"
          type="button"
          disabled={busy}
          onClick={onClose}
        >
          Cerrar
        </button>
      </header>
      {sent ? (
        <div role="status">
          <h3>Tu solicitud quedó registrada</h3>
          <p>
            El equipo de ventas podrá revisar tu nota y contactarte en{" "}
            {user?.email}. La solicitud no realiza cobros ni activa Pro.
          </p>
        </div>
      ) : !user ? (
        <>
          <p>
            Ingresa para que podamos registrar tu solicitud y contactarte con
            los datos de tu cuenta.
          </p>
          <Link
            className="button primary"
            href={`/cuenta?next=${encodeURIComponent(`/pro?contact=${plan.id}`)}`}
          >
            Ingresar para contactar con ventas
          </Link>
        </>
      ) : (
        <form className="form-stack" onSubmit={submit}>
          <p>
            {plan.name} · {money(plan.international_price!, "USD")} por{" "}
            {plan.interval_months === 1
              ? "mes"
              : `${plan.interval_months} meses`}
            . Te contactaremos en <strong>{user.email}</strong>.
          </p>
          <label>
            País de tu negocio
            <input
              aria-label="País de tu negocio"
              required
              minLength={2}
              maxLength={80}
              list="pro-sales-countries"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              placeholder="Por ejemplo, Perú"
            />
          </label>
          <datalist id="pro-sales-countries">
            {Object.entries(countries)
              .filter(([code]) => code !== "BO")
              .map(([code, data]) => (
                <option key={code} value={data.name} />
              ))}
          </datalist>
          <label>
            Cuéntanos sobre tu negocio
            <textarea
              aria-label="Cuéntanos sobre tu negocio"
              required
              minLength={10}
              maxLength={2000}
              rows={4}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Qué vendes, desde dónde operas y cómo podemos ayudarte."
            />
          </label>
          {error && (
            <p role="alert" className="form-status form-error">
              {error}
            </p>
          )}
          <button
            className="button primary"
            disabled={
              busy ||
              country.trim().length < 2 ||
              ["bo", "bolivia"].includes(country.trim().toLowerCase()) ||
              message.trim().length < 10
            }
          >
            {busy ? "Registrando…" : "Enviar solicitud a ventas"}
          </button>
          <p className="field-hint">
            Registraremos tu consulta para darle seguimiento. No se genera
            ningún cobro ni se activa una suscripción al enviarla.
          </p>
        </form>
      )}
    </section>
  );
}
