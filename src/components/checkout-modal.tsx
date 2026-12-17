"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Store,
  Handshake,
  Truck,
  QrCode,
  Landmark,
  Banknote,
  Zap,
  Info,
  ShieldCheck,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { andeanCountries, money } from "@/lib/types";
import { storeBrandStyle } from "@/lib/brand-palette";
import { Dialog } from "./dialog";
import { useShop } from "./providers";

type CheckoutPickupPoint = {
  id: string;
  name: string;
  city: string;
  address: string;
  instructions?: string | null;
};

type StoreCheckoutOptions = {
  store_id: string;
  store_name: string;
  city: string;
  country_code: string;
  currency_code: string;
  shipping_scope: string;
  business_mode: string;
  physical_address?: string | null;
  recipient_name?: string | null;
  recipient_verified: boolean;
  accepted_payment_methods: string[];
  delivery_options: string[];
  direct_confirmation_enabled: boolean;
  has_qr: boolean;
  has_bank_accounts: boolean;
  pickup_points: CheckoutPickupPoint[];
  logo_url?: string | null;
  brand_primary_color?: string | null;
  brand_accent_color?: string | null;
  brand_emphasis_color?: string | null;
};

export type CheckoutSummaryItem = {
  title: string;
  variant?: string | null;
  color?: string | null;
  quantity: number;
  subtotal: number;
};

type DeliveryChoice = "local_delivery" | "store_pickup" | "pickup" | "carrier";
type PaymentChoice = "qr" | "bank_transfer" | "cash";

export function CheckoutModal({
  open,
  onClose,
  storeId,
  currency,
  subtotal,
  items,
  mode,
  directPayload,
  onCompleted,
}: {
  open: boolean;
  onClose: () => void;
  storeId: string;
  currency: string;
  subtotal: number;
  items: CheckoutSummaryItem[];
  mode: "direct" | "cart";
  directPayload?: {
    productId: string;
    variantId: string | null;
    color: string | null;
    quantity: number;
  };
  onCompleted?: () => Promise<void>;
}) {
  const router = useRouter();
  const { notice, user } = useShop();
  const defaultCity = String(user?.user_metadata?.city || "");
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<StoreCheckoutOptions | null>(null);
  const [loadError, setLoadError] = useState("");
  const [delivery, setDelivery] = useState<DeliveryChoice>("local_delivery");
  const [payment, setPayment] = useState<PaymentChoice>("qr");
  const [city, setCity] = useState(defaultCity);
  const [address, setAddress] = useState("");
  const [pickupPointId, setPickupPointId] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    if (!open || !storeId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    setSubmitError("");
    setCity((prev) => prev || defaultCity);
    void Promise.resolve(
      getSupabase()!.rpc("get_store_checkout_options", {
        p_store_id: storeId,
      }),
    )
      .then((res) => {
        if (cancelled) return;
        if (res.error || !res.data) {
          setLoadError(
            "No se pudieron cargar las opciones de compra de esta tienda.",
          );
          setOptions(null);
          return;
        }
        const data = res.data as unknown as StoreCheckoutOptions;
        setOptions(data);

        const availableDeliveries = (
          data.delivery_options?.length
            ? data.delivery_options
            : ["local_delivery", "store_pickup", "pickup", "carrier"]
        ).filter((d): d is DeliveryChoice =>
          ["local_delivery", "store_pickup", "pickup", "carrier"].includes(d),
        );
        const firstDelivery = availableDeliveries[0] || "local_delivery";
        setDelivery(firstDelivery);

        if (data.pickup_points?.length) {
          setPickupPointId(data.pickup_points[0].id);
        } else {
          setPickupPointId("");
        }

        const acceptedPay = (
          data.accepted_payment_methods?.length
            ? data.accepted_payment_methods
            : ["qr", "bank_transfer", "cash"]
        ).filter((m): m is PaymentChoice =>
          ["qr", "bank_transfer", "cash"].includes(m),
        );
        const validPay = acceptedPay.filter(
          (m) => !(m === "cash" && firstDelivery === "carrier"),
        );
        setPayment(validPay[0] || "qr");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, storeId, defaultCity]);

  const cashAllowed = delivery !== "carrier";

  function handleSelectDelivery(next: DeliveryChoice) {
    setDelivery(next);
    setSubmitError("");
    if (next === "carrier" && payment === "cash") {
      const accepted = options?.accepted_payment_methods || [
        "qr",
        "bank_transfer",
      ];
      if (accepted.includes("qr")) setPayment("qr");
      else if (accepted.includes("bank_transfer")) setPayment("bank_transfer");
      else setPayment("qr");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !options) return;

    if (
      (delivery === "carrier" || delivery === "local_delivery") &&
      !city.trim()
    ) {
      setSubmitError("Indica la ciudad de entrega.");
      return;
    }
    if (
      (delivery === "carrier" || delivery === "local_delivery") &&
      address.trim().length < 5
    ) {
      setSubmitError("Indica la dirección o referencia de entrega.");
      return;
    }
    if (payment === "cash" && delivery === "carrier") {
      setSubmitError(
        "El pago en efectivo o contra entrega solo está disponible para recojo, encuentro o delivery local.",
      );
      return;
    }

    setBusy(true);
    setSubmitError("");
    try {
      const db = getSupabase()!;
      const createdRes =
        mode === "direct" && directPayload
          ? await db.rpc("create_direct_purchase_request_v3", {
              p_product_id: directPayload.productId,
              p_variant_id: directPayload.variantId,
              p_color: directPayload.color,
              p_quantity: directPayload.quantity,
            })
          : await db.rpc("create_cart_purchase_request");

      if (createdRes.error) throw createdRes.error;
      const createdPayload = (createdRes.data || {}) as {
        request_id?: string;
        conversation_id?: string;
        created?: boolean;
      };

      if (!createdPayload.request_id || !createdPayload.conversation_id) {
        throw new Error("No se pudo generar la orden de compra.");
      }

      const selectedPickup = options.pickup_points?.find(
        (pt) => pt.id === pickupPointId,
      );
      const deliveryMethodDb =
        delivery === "carrier"
          ? "carrier"
          : delivery === "pickup"
            ? "pickup"
            : "local_delivery";
      const localDeliveryModeDb =
        delivery === "store_pickup" ? "store_pickup" : "home_delivery";

      const resolvedCity =
        delivery === "store_pickup"
          ? selectedPickup?.city || options.city || city.trim()
          : city.trim() || options.city;
      const resolvedAddress =
        delivery === "store_pickup"
          ? selectedPickup
            ? `${selectedPickup.name} — ${selectedPickup.address}`
            : options.physical_address || "Recojo en tienda"
          : address.trim();

      let autoConfirmed = false;
      if (createdPayload.created) {
        const applyRes = await db.rpc(
          "apply_checkout_details_to_purchase_request",
          {
            p_request_id: createdPayload.request_id,
            p_delivery_method: deliveryMethodDb,
            p_local_delivery_mode: localDeliveryModeDb,
            p_delivery_city: resolvedCity || null,
            p_delivery_address: resolvedAddress || null,
            p_delivery_notes: notes.trim() || null,
            p_preferred_payment_method: payment,
          },
        );
        if (applyRes.error) throw applyRes.error;
        autoConfirmed = Boolean(
          (applyRes.data as { auto_confirmed?: boolean } | null)
            ?.auto_confirmed,
        );
      }

      if (onCompleted) await onCompleted();
      onClose();

      if (!createdPayload.created) {
        notice("Ya tienes una orden de compra activa con esta tienda. Continúa en el chat.");
        router.push(
          `/mensajes?conversacion=${encodeURIComponent(createdPayload.conversation_id)}`,
        );
        return;
      }

      if (autoConfirmed && payment !== "cash") {
        notice(
          "Orden confirmada automáticamente. Realiza el pago y sube tu comprobante.",
        );
        router.push(
          `/mensajes?conversacion=${encodeURIComponent(createdPayload.conversation_id)}&pagar=${encodeURIComponent(createdPayload.request_id)}`,
        );
      } else {
        notice(
          autoConfirmed
            ? "Orden confirmada directamente con la tienda."
            : "Orden de compra enviada. Te avisaremos cuando la tienda confirme disponibilidad.",
        );
        router.push(
          `/mensajes?conversacion=${encodeURIComponent(createdPayload.conversation_id)}`,
        );
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "No se pudo completar el checkout. Revisa el stock e intenta nuevamente.",
      );
    } finally {
      setBusy(false);
    }
  }

  const allDeliveryOptions: {
    code: DeliveryChoice;
    label: string;
    hint: string;
    Icon: typeof Truck;
  }[] = [
    {
      code: "local_delivery",
      label: "Delivery local",
      hint: `Entrega a domicilio en ${options?.city || "la ciudad"}`,
      Icon: MapPin,
    },
    {
      code: "store_pickup",
      label: "Recojo en tienda / punto",
      hint: options?.pickup_points?.length
        ? `${options.pickup_points.length} punto(s) disponibles`
        : options?.physical_address || "Coordinar dirección de recojo",
      Icon: Store,
    },
    {
      code: "pickup",
      label: "Encuentro en persona",
      hint: "Punto céntrico acordado en el chat",
      Icon: Handshake,
    },
    {
      code: "carrier",
      label: "Envío nacional / encomienda",
      hint: "Despacho por transporte o courier",
      Icon: Truck,
    },
  ];
  const availableDeliveryList = allDeliveryOptions.filter((item) => {
    const enabled = options?.delivery_options?.length
      ? options.delivery_options
      : ["local_delivery", "store_pickup", "pickup", "carrier"];
    return enabled.includes(item.code);
  });

  const acceptedMethods = options?.accepted_payment_methods?.length
    ? options.accepted_payment_methods
    : ["qr", "bank_transfer", "cash"];

  const brandStyle = options
    ? storeBrandStyle({
        primaryColor: options.brand_primary_color || undefined,
        accentColor: options.brand_accent_color || undefined,
        emphasisColor: options.brand_emphasis_color || undefined,
      })
    : {};
  const hasBrand = Object.keys(brandStyle).length > 0;
  const storeCountryName =
    andeanCountries.find(
      (c) => c.code === String(options?.country_code || "BO").toUpperCase(),
    )?.name || options?.country_code || "Bolivia";
  const scopeLabel =
    options?.shipping_scope === "local"
      ? "Envíos solo locales"
      : options?.shipping_scope === "international"
        ? "Envíos internacionales"
        : "Envíos nacionales";

  return (
    <Dialog
      open={open}
      title="Confirmar datos de tu compra"
      busy={busy}
      className={`checkout-modal-dialog${hasBrand ? " branded-checkout-dialog" : ""}`}
      style={brandStyle}
      onClose={() => !busy && onClose()}
    >
      {loading ? (
        <p className="field-hint">Cargando opciones de entrega y pago…</p>
      ) : loadError ? (
        <p className="form-status form-error" role="alert">
          {loadError}
        </p>
      ) : options ? (
        <form
          className="form-stack checkout-modal-form"
          onSubmit={handleSubmit}
          aria-busy={busy}
        >
          <fieldset disabled={busy}>
            <div className="checkout-summary-box">
              <div className="checkout-summary-head">
                <div className="checkout-store-brand">
                  {options.logo_url && (
                    <img
                      src={options.logo_url}
                      alt=""
                      className="checkout-store-logo"
                    />
                  )}
                  <div>
                    <strong>{options.store_name}</strong>
                    <span className="checkout-store-location">
                      <MapPin size={12} aria-hidden="true" />
                      {options.city}, {storeCountryName} · {scopeLabel}
                    </span>
                  </div>
                </div>
                <span className="checkout-summary-total">
                  {money(subtotal, currency)}
                </span>
              </div>
              {options.physical_address && (
                <p className="checkout-store-address">
                  Dirección de la tienda: {options.physical_address}
                </p>
              )}
              <ul className="checkout-summary-items">
                {items.map((item, idx) => (
                  <li key={`${item.title}-${idx}`}>
                    <span>
                      {item.title}
                      {[item.variant, item.color].filter(Boolean).length > 0 &&
                        ` (${[item.variant, item.color].filter(Boolean).join(" · ")})`}{" "}
                      × {item.quantity}
                    </span>
                    <strong>{money(item.subtotal, currency)}</strong>
                  </li>
                ))}
              </ul>
            </div>

            {options.direct_confirmation_enabled && (
              <div className="checkout-direct-badge" role="status">
                <Zap size={16} aria-hidden="true" />
                <span>
                  <strong>Confirmación directa activa:</strong> al confirmar tu
                  orden verás de inmediato el QR o cuenta de la tienda para
                  pagar sin esperas.
                </span>
              </div>
            )}

            <div className="checkout-section checkout-section-card">
              <h3>1. ¿Cómo prefieres recibir tu pedido?</h3>
              <div className="checkout-option-grid">
                {availableDeliveryList.map(({ code, label, hint, Icon }) => (
                  <button
                    key={code}
                    type="button"
                    className={`checkout-option-card${delivery === code ? " is-selected" : ""}`}
                    aria-pressed={delivery === code}
                    onClick={() => handleSelectDelivery(code)}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <div>
                      <strong>{label}</strong>
                      <small>{hint}</small>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {delivery === "store_pickup" ? (
              <div className="checkout-section">
                {options.pickup_points?.length ? (
                  <label>
                    Elige el punto de recojo
                    <select
                      value={pickupPointId}
                      onChange={(e) => setPickupPointId(e.target.value)}
                    >
                      {options.pickup_points.map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.name} · {pt.city} ({pt.address})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="field-hint">
                    Dirección de recojo:{" "}
                    <strong>
                      {options.physical_address ||
                        `${options.city} (a coordinar en el chat)`}
                    </strong>
                  </p>
                )}
              </div>
            ) : (
              <div className="checkout-address-grid">
                <label>
                  Ciudad {delivery === "pickup" ? "(opcional)" : ""}
                  <input
                    type="text"
                    maxLength={120}
                    required={delivery !== "pickup"}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Ej. La Paz, Santa Cruz, Cochabamba"
                  />
                </label>
                <label>
                  {delivery === "pickup"
                    ? "Zona o punto sugerido (opcional)"
                    : "Dirección / agencia de entrega"}
                  <input
                    type="text"
                    maxLength={260}
                    required={delivery !== "pickup"}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={
                      delivery === "carrier"
                        ? "Ej. Terminal / Oficina Flota o dirección exacta"
                        : "Ej. Av. Arce #2140, Edif. Illimani"
                    }
                  />
                </label>
              </div>
            )}

            {(delivery === "carrier" || delivery === "local_delivery") && (
              <div className="checkout-shipping-note">
                <Info size={16} aria-hidden="true" />
                <span>
                  El costo de envío no se cobra por adelantado y puede variar
                  según tu ciudad o ubicación; se coordina con la tienda (salvo
                  productos marcados con envío incluido).
                </span>
              </div>
            )}

            <label>
              Indicaciones adicionales (opcional)
              <input
                type="text"
                maxLength={250}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Horario disponible, referencia de fachada o celular alterno"
              />
            </label>

            <div className="checkout-section checkout-section-card">
              <h3>2. ¿Cómo realizarás el pago?</h3>
              <div className="checkout-option-grid">
                {acceptedMethods.includes("qr") && (
                  <button
                    type="button"
                    className={`checkout-option-card${payment === "qr" ? " is-selected" : ""}`}
                    aria-pressed={payment === "qr"}
                    onClick={() => setPayment("qr")}
                  >
                    <QrCode size={18} aria-hidden="true" />
                    <div>
                      <strong>QR bancario</strong>
                      <small>
                        {options.has_qr
                          ? "QR listo en la orden"
                          : "Pago por QR directo"}
                      </small>
                    </div>
                  </button>
                )}
                {acceptedMethods.includes("bank_transfer") && (
                  <button
                    type="button"
                    className={`checkout-option-card${payment === "bank_transfer" ? " is-selected" : ""}`}
                    aria-pressed={payment === "bank_transfer"}
                    onClick={() => setPayment("bank_transfer")}
                  >
                    <Landmark size={18} aria-hidden="true" />
                    <div>
                      <strong>Transferencia / depósito</strong>
                      <small>
                        {options.has_bank_accounts
                          ? "Cuenta bancaria lista"
                          : "Depósito directo a la tienda"}
                      </small>
                    </div>
                  </button>
                )}
                {acceptedMethods.includes("cash") && (
                  <button
                    type="button"
                    disabled={!cashAllowed}
                    className={`checkout-option-card${payment === "cash" ? " is-selected" : ""}${!cashAllowed ? " is-disabled" : ""}`}
                    aria-pressed={payment === "cash"}
                    onClick={() => cashAllowed && setPayment("cash")}
                  >
                    <Banknote size={18} aria-hidden="true" />
                    <div>
                      <strong>Efectivo / contra entrega</strong>
                      <small>
                        {cashAllowed
                          ? "Pagas al recibir o recoger"
                          : "Solo recojo, encuentro o delivery"}
                      </small>
                    </div>
                  </button>
                )}
              </div>
              {options.recipient_name && (
                <p className="checkout-holder-hint">
                  <ShieldCheck size={14} aria-hidden="true" />
                  Titular para cobros: <strong>{options.recipient_name}</strong>
                </p>
              )}
            </div>

            {submitError && (
              <p className="form-status form-error" role="alert">
                {submitError}
              </p>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="button outlined"
                disabled={busy}
                onClick={onClose}
              >
                Volver
              </button>
              <button type="submit" className="button primary" disabled={busy}>
                {busy
                  ? "Generando orden…"
                  : options.direct_confirmation_enabled && payment !== "cash"
                    ? "Continuar y ver datos de pago"
                    : "Enviar orden de compra"}
              </button>
            </div>
          </fieldset>
        </form>
      ) : null}
    </Dialog>
  );
}
