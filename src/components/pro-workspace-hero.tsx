"use client";
import type { ReactNode } from "react";
import { ChartNoAxesCombined, Palette, MapPin, Layers3 } from "lucide-react";
import type { PublicPlan } from "@/lib/public-offer";
import { money } from "@/lib/types";
import { usePublicOffer } from "./public-offer-provider";
import { ProMarketSelector } from "./pro-market-selector";

export function ProPlanPrices({
  plan,
  international = false,
}: {
  plan: PublicPlan;
  international?: boolean;
}) {
  const interval =
    plan.interval_months === 1 ? "/ mes" : `/ ${plan.interval_months} meses`;
  return (
    <div className="pro-regional-prices" aria-label="Precios por región">
      <div className={!international ? "is-current" : undefined}>
        <span>Bolivia</span>
        <strong>{money(plan.price, plan.currency)}</strong>
        <small>{interval}</small>
      </div>
      <div className={international ? "is-current" : undefined}>
        <span>Otros países</span>
        <strong>
          {plan.international_price !== null
            ? money(plan.international_price, "USD")
            : "Consultar"}
        </strong>
        <small>
          {plan.international_price !== null ? interval : "con ventas"}
        </small>
      </div>
    </div>
  );
}

export function ProWorkspaceHero({
  title,
  description,
  children,
  planId,
  currencyLocked = false,
}: {
  title: string;
  description: string;
  children: ReactNode;
  planId?: string;
  currencyLocked?: boolean;
}) {
  const { offer, loading, error, refresh, market } = usePublicOffer();
  const plan = planId
    ? offer?.plans.find((plan) => plan.id === planId)
    : offer?.plans.find((plan) => plan.can_checkout) || offer?.plans[0];
  return (
    <header className="pro-workspace-hero">
      <div className="pro-workspace-intro">
        <div className="pro-workspace-brand">
          <img src="/brand/isotipo-pro.png" alt="" width={48} height={48} />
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
            <ProMarketSelector currency disabled={currencyLocked} />
            <ProPlanPrices
              plan={plan}
              international={market === "international"}
            />
            <p>
              Hasta {plan.product_limit} productos activos y herramientas para
              gestionar tu negocio.
            </p>
            <div className="pro-workspace-plan-note">
              QR en Bolivia · Contacto con ventas para otros países.
            </div>
          </>
        ) : (
          <p>Consulta los planes disponibles para tu tienda.</p>
        )}
      </aside>
    </header>
  );
}
