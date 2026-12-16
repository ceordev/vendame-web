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
  billing = "monthly",
}: {
  plan: PublicPlan;
  international?: boolean;
  billing?: "monthly" | "annual";
}) {
  const isAnnual =
    billing === "annual" && plan.annual_enabled && plan.annual_price !== null;
  const boPrice = isAnnual ? plan.annual_price! : plan.price;
  const boBase = isAnnual
    ? plan.annual_base_price
    : plan.base_price && plan.base_price > plan.price
      ? plan.base_price
      : null;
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
      <div className="pro-regional-prices" aria-label="Precios por región">
        <div className={!international ? "is-current" : undefined}>
          <span>Bolivia</span>
          {boBase !== null && boBase > boPrice && (
            <s className="pro-price-strike">{money(boBase, plan.currency)}</s>
          )}
          <strong>{money(boPrice, plan.currency)}</strong>
          <small>{interval}</small>
        </div>
        <div className={international ? "is-current" : undefined}>
          <span>Otros países</span>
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
