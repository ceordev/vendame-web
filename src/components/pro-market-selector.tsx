"use client";
import { usePublicOffer } from "./public-offer-provider";
export function ProMarketSelector({
  currency = false,
  disabled = false,
}: { currency?: boolean; disabled?: boolean } = {}) {
  const { market, setMarket } = usePublicOffer();
  return (
    <label className="pro-market-selector">
      {currency ? "Moneda de la suscripción" : "Región de la suscripción"}
      <select
        aria-label={
          currency ? "Moneda de la suscripción" : "Región de la suscripción"
        }
        disabled={disabled}
        value={market}
        onChange={(event) =>
          setMarket(event.target.value as "BO" | "international")
        }
      >
        <option value="BO">
          {currency ? "Bolivianos (Bs) · Pago por QR" : "Bolivia · BOB"}
        </option>
        <option value="international">
          {currency
            ? "Dólares (USD) · Contactar con ventas"
            : "Fuera de Bolivia · USD"}
        </option>
      </select>
    </label>
  );
}
