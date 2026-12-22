"use client";
import type { ReactNode } from "react";
import { ChartNoAxesCombined, Palette, MapPin, Layers3 } from "lucide-react";
import type { PublicPlan } from "@/lib/public-offer";
import { money } from "@/lib/types";
import { usePublicOffer } from "./public-offer-provider";

export function ProPlanPrices({
  plan,
  billing = "monthly",
}: {
  plan: PublicPlan;
  billing?: "monthly" | "annual";
}) {
  const isAnnual =
    billing === "annual" &&
    plan.annual_enabled &&
    plan.annual_international_price !== null;
  const usdPrice = isAnnual
    ? plan.annual_international_price
    : plan.international_price;
  const usdBase = isAnnual
    ? plan.annual_international_base_price
    : plan.international_base_price &&
        plan.international_price &&
        plan.international_base_price > plan.international_price
      ? plan.international_base_price
      : null;
  const interval = isAnnual
    ? "/ año (ahorras 1 mes)"
    : plan.interval_months === 1
      ? "/ mes"
      : `/ ${plan.interval_months} meses`;
  return (
    <div className="pro-regional-prices-wrap">
      {(plan.promo_label || isAnnual) && (
        <div className="pro-promo-badges">
          {plan.promo_label && (
            <span className="pro-promo-badge">
              {plan.promo_label}
              {!isAnnual && plan.promo_duration_months
                ? ` · por ${plan.promo_duration_months} meses`
                : ""}
            </span>
          )}
          {isAnnual && (
            <span className="pro-annual-save-badge">Ahorras 1 mes</span>
          )}
        </div>
      )}
      <div className="pro-regional-prices" aria-label="Precio del plan">
        <div className="is-current" style={{ gridColumn: "1 / -1" }}>
          <span>Precio unificado</span>
          {usdPrice !== null && usdBase !== null && usdBase > usdPrice && (
            <s className="pro-price-strike">{money(usdBase, "USD")}</s>
          )}
          <strong>
            {usdPrice !== null ? money(usdPrice, "USD") : "Consultar"}
          </strong>
          <small>{usdPrice !== null ? interval : "con ventas"}</small>
        </div>
      </div>
    </div>
  );
}

export function ProWorkspaceHero({
  title,
  description,
  children,
  planId,
}: {
  title: string;
  description: string;
  children: ReactNode;
  planId?: string;
  currencyLocked?: boolean;
}) {
  const { offer, loading, error, refresh } = usePublicOffer();
  const plan = planId
    ? offer?.plans.find((plan) => plan.id === planId)
    : offer?.plans.find((plan) => plan.can_checkout) || offer?.plans[0];
  return (
    <header className="pro-workspace-hero">
      <div className="pro-workspace-intro">
        <div className="pro-workspace-brand">
          <img src="/brand/isotipo-pro.webp" alt="" width={48} height={48} />
          <span>
            VENDAME <b>PRO</b>
          </span>
        </div>
        <h1>{title}</h1>
        <p>{description}</p>
        <ul className="pro-workspace-benefits">
          <li>
            <ChartNoAxesCombined size={16} />
            Analítica
          </li>
          <li>
            <Palette size={16} />
            Identidad de tienda
          </li>
          <li>
            <MapPin size={16} />
            Puntos de recojo
          </li>
        </ul>
        <div className="pro-workspace-actions">{children}</div>
      </div>
      <aside className="pro-workspace-plan" aria-label="Plan Pro y precios">
        <span className="pro-workspace-plan-label">
          <Layers3 size={16} /> Una suscripción · Web y app
        </span>
        {loading ? (
          <p role="status">Consultando planes…</p>
        ) : error ? (
          <p role="alert">
            No pudimos consultar los precios.{" "}
            <button className="text-link" onClick={refresh}>
              Reintentar
            </button>
          </p>
        ) : plan ? (
          <>
            <h2>{plan.name}</h2>
            <ProPlanPrices plan={plan} />
            <p>
              Hasta {plan.product_limit} productos activos y herramientas para
              gestionar tu negocio.
            </p>
            <div className="pro-workspace-plan-note">
              Pago seguro en línea en USD · ¿Otro método? Contacta con ventas.
            </div>
          </>
        ) : (
          <p>Consulta los planes disponibles para tu tienda.</p>
        )}
      </aside>
    </header>
  );
}
