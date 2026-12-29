"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Store,
  Handshake,
  Truck,
  Building2,
  QrCode,
  Landmark,
  Banknote,
  Wallet,
  Globe,
  Zap,
  Info,
  ShieldCheck,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { andeanCountries, money } from "@/lib/types";
import {
  computePaymentMethodTrustScore,
  formatPaymentMethodLabel,
  getPaymentProvider,
  type PaymentCategory,
} from "@/lib/payment-methods";
import { storeBrandStyle } from "@/lib/brand-palette";
import {
  formatCarrierAddressForStorage,
  getCountryCarrierCopy,
  normalizeStoreDeliveryOptions,
  type StoreDeliveryOptionCode,
} from "@/lib/delivery-modes";
import { Dialog } from "./dialog";
import { useShop } from "./providers";
import { StorePickupLocationCard } from "./store-locations-modal";

type CheckoutPickupPoint = {
  id: string;
  name: string;
  city: string;
  address: string;
  instructions?: string | null;
};

type CheckoutPaymentSummary = {
  id: string;
  provider_code: string;
  category: PaymentCategory;
  label: string;
  currency_code: string;
  holder_name?: string | null;
  has_document_id?: boolean;
  has_identifier?: boolean;
  has_qr?: boolean;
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
  payment_method_summaries?: CheckoutPaymentSummary[];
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

type DeliveryChoice = StoreDeliveryOptionCode;
type PaymentChoice = PaymentCategory;

function buildFallbackSummaries(
  data: StoreCheckoutOptions,
): CheckoutPaymentSummary[] {
  const accepted = data.accepted_payment_methods?.length
    ? data.accepted_payment_methods
    : ["cash"];
  const list: CheckoutPaymentSummary[] = [];
  for (const code of accepted) {
    if (code === "qr" && !data.has_qr) continue;
    if (code === "bank_transfer" && !data.has_bank_accounts) continue;
    const def = getPaymentProvider(code);
    if (def) {
      list.push({
        id: `fallback-${code}`,
        provider_code: def.code,
        category: def.category,
        label: def.shortLabel,
        currency_code:
          def.scope === "international"
            ? def.defaultCurrencies[0] || "USD"
            : data.currency_code || "BOB",
        holder_name: data.recipient_name || null,
        has_qr: def.category === "qr" ? data.has_qr : false,
        has_identifier:
          def.category === "bank_transfer" ? data.has_bank_accounts : false,
      });
    } else if (
      code === "qr" ||
      code === "bank_transfer" ||
      code === "cash" ||
      code === "digital_wallet" ||
      code === "instant_transfer"
    ) {
      list.push({
        id: `fallback-${code}`,
        provider_code: code,
        category: code,
        label: formatPaymentMethodLabel(code),
        currency_code: data.currency_code || "BOB",
        holder_name: data.recipient_name || null,
        has_qr: code === "qr" ? data.has_qr : false,
        has_identifier: code === "bank_transfer" ? data.has_bank_accounts : false,
      });
    }
  }
  return list;
}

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
  const [paymentProvider, setPaymentProvider] = useState<string>("");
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

        const availableDeliveries = normalizeStoreDeliveryOptions(
          data.delivery_options,
        );
        const summaries =
          data.payment_method_summaries &&
          data.payment_method_summaries.length > 0
            ? data.payment_method_summaries
            : buildFallbackSummaries(data);
        const hasDigitalOnLoad = summaries.some((m) => m.category !== "cash");
        const firstDelivery =
          (!hasDigitalOnLoad
            ? availableDeliveries.find(
                (d) => d !== "carrier_home" && d !== "carrier_agency",
              )
            : undefined) ||
          availableDeliveries[0] ||
          "local_delivery";
        setDelivery(firstDelivery);

        if (data.pickup_points?.length) {
          setPickupPointId(data.pickup_points[0].id);
        } else {
          setPickupPointId("");
        }

        const firstIsCarrier =
          firstDelivery === "carrier_home" ||
          firstDelivery === "carrier_agency";
        const validPay = summaries.filter(
          (m) => !(m.category === "cash" && firstIsCarrier),
        );
        const firstPay = validPay[0] || summaries[0];
        if (firstPay) {
          setPayment(firstPay.category);
          setPaymentProvider(firstPay.provider_code);
        } else {
          setPayment("cash");
          setPaymentProvider("cash");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, storeId, defaultCity]);

  const carrierCopy = getCountryCarrierCopy(options?.country_code);
  const agencyNeedsAddress = carrierCopy.agencyRequiresAddress !== false;
  const isCarrierDelivery =
    delivery === "carrier_home" || delivery === "carrier_agency";
  const cashAllowed = !isCarrierDelivery;

  const resolvedSummaries = options
    ? options.payment_method_summaries &&
      options.payment_method_summaries.length > 0
      ? options.payment_method_summaries
      : buildFallbackSummaries(options)
    : [];

  function handleSelectDelivery(next: DeliveryChoice) {
    setDelivery(next);
    setSubmitError("");
    if (
      (next === "carrier_home" || next === "carrier_agency") &&
      payment === "cash"
    ) {
      const nonCash = resolvedSummaries.find((m) => m.category !== "cash");
      if (nonCash) {
        setPayment(nonCash.category);
        setPaymentProvider(nonCash.provider_code);
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !options) return;

    if ((isCarrierDelivery || delivery === "local_delivery") && !city.trim()) {
      setSubmitError("Indica la ciudad de entrega.");
      return;
    }
    const needsAddressField =
      delivery === "local_delivery" ||
      delivery === "carrier_home" ||
      (delivery === "carrier_agency" && agencyNeedsAddress);
    if (needsAddressField && address.trim().length < 5) {
      setSubmitError(
        delivery === "carrier_agency"
          ? "Indica la agencia, sucursal o terminal donde retirarás tu pedido."
          : "Indica la dirección o referencia de entrega.",
      );
      return;
    }
    if (payment === "cash" && isCarrierDelivery) {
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
      const deliveryMethodDb = isCarrierDelivery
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
          : isCarrierDelivery
            ? formatCarrierAddressForStorage(
                delivery,
                delivery === "carrier_agency" && !agencyNeedsAddress
                  ? "A coordinar con la tienda"
                  : address,
              )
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
            p_preferred_payment_provider: paymentProvider || null,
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
      code: "carrier_home",
      label: carrierCopy.homeLabel,
      hint: carrierCopy.homeHint,
      Icon: Truck,
    },
    {
      code: "carrier_agency",
      label: carrierCopy.agencyLabel,
      hint: carrierCopy.agencyHint,
      Icon: Building2,
    },
  ];
  const enabledDeliveries = normalizeStoreDeliveryOptions(
    options?.delivery_options,
  );
  const availableDeliveryList = allDeliveryOptions.filter((item) =>
    enabledDeliveries.includes(item.code),
  );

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
                ) : null}
                <StorePickupLocationCard
                  storeId={options.store_id}
                  storeName={options.store_name}
                  selectedPointId={pickupPointId || undefined}
                  kicker="Dónde recogerás tu pedido"
                  compact
                />
              </div>
            ) : (
              <>
                {delivery === "pickup" && (
                  <StorePickupLocationCard
                    storeId={options.store_id}
                    storeName={options.store_name}
                    kicker="Ubicaciones registradas de la tienda"
                    compact
                  />
                )}
                {delivery === "carrier_agency" && (
                  <div className="checkout-agency-notice" role="status">
                    <Info size={16} aria-hidden="true" />
                    <span>{carrierCopy.agencyNotice}</span>
                  </div>
                )}
                <div className="checkout-address-grid">
                <label>
                  Ciudad {delivery === "pickup" ? "(opcional)" : ""}
                  <input
                    type="text"
                    maxLength={120}
                    required={delivery !== "pickup"}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={`Ej. ${
                      (
                        andeanCountries.find(
                          (c) =>
                            c.code ===
                            String(options?.country_code || "BO").toUpperCase(),
                        )?.cities || []
                      )
                        .filter((c) => c !== "Todas las ciudades")
                        .slice(0, 3)
                        .join(", ") || "Tu ciudad"
                    }`}
                  />
                </label>
                {!(delivery === "carrier_agency" && !agencyNeedsAddress) && (
                  <label>
                    {delivery === "pickup"
                      ? "Zona o punto sugerido (opcional)"
                      : delivery === "carrier_agency"
                        ? carrierCopy.agencyAddressLabel
                        : delivery === "carrier_home"
                          ? carrierCopy.homeAddressLabel
                          : "Dirección de entrega a domicilio"}
                    <input
                      type="text"
                      maxLength={260}
                      required={delivery !== "pickup"}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder={
                        delivery === "carrier_agency"
                          ? carrierCopy.agencyAddressPlaceholder
                          : delivery === "carrier_home"
                            ? carrierCopy.homeAddressPlaceholder
                            : "Ej. Av. Principal #2140, Edif. Central, Depto. 4B"
                      }
                    />
                  </label>
                )}
              </div>
              </>
            )}

            {(isCarrierDelivery || delivery === "local_delivery") && (
              <div className="checkout-shipping-note">
                <Info size={16} aria-hidden="true" />
                <span>
                  El costo de envío no se cobra por adelantado y puede variar
                  según tu ciudad o ubicación; se coordina directamente con la
                  tienda.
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
              {(() => {
                const localList = resolvedSummaries.filter(
                  (m) =>
                    getPaymentProvider(m.provider_code)?.scope !==
                    "international",
                );
                const intlList = resolvedSummaries.filter(
                  (m) =>
                    getPaymentProvider(m.provider_code)?.scope ===
                    "international",
                );
                const renderCard = (m: CheckoutPaymentSummary) => {
                  const isCash = m.category === "cash";
                  const disabled = isCash && !cashAllowed;
                  const selected =
                    paymentProvider
                      ? paymentProvider === m.provider_code
                      : payment === m.category;
                  const trust = computePaymentMethodTrustScore(
                    {
                      provider_code: m.provider_code,
                      category: m.category,
                      holder_name:
                        m.holder_name || options.recipient_name || "",
                      holder_document_id: m.has_document_id ? "present" : null,
                    },
                    {
                      recipientName: options.recipient_name,
                      recipientVerified: options.recipient_verified,
                    },
                  );
                  const Icon =
                    m.category === "qr"
                      ? QrCode
                      : m.category === "bank_transfer"
                        ? Landmark
                        : m.category === "cash"
                          ? Banknote
                          : m.category === "instant_transfer"
                            ? Zap
                            : Wallet;
                  const def = getPaymentProvider(m.provider_code);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={disabled}
                      className={`checkout-option-card${selected ? " is-selected" : ""}${disabled ? " is-disabled" : ""}`}
                      aria-pressed={selected}
                      onClick={() => {
                        if (disabled) return;
                        setPayment(m.category);
                        setPaymentProvider(m.provider_code);
                      }}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <div>
                        <strong>{def?.shortLabel || m.label}</strong>
                        <small>
                          {disabled
                            ? "Solo recojo, encuentro o delivery"
                            : `${trust.score}/10 · ${
                                m.currency_code || options.currency_code
                              }`}
                        </small>
                      </div>
                    </button>
                  );
                };
                return (
                  <div className="checkout-payment-groups">
                    {localList.length > 0 && (
                      <div>
                        {intlList.length > 0 && (
                          <p className="checkout-payment-group-label">
                            <MapPin size={12} aria-hidden="true" />
                            Métodos en {storeCountryName}
                          </p>
                        )}
                        <div className="checkout-option-grid">
                          {localList.map(renderCard)}
                        </div>
                      </div>
                    )}
                    {intlList.length > 0 && (
                      <div>
                        <p className="checkout-payment-group-label">
                          <Globe size={12} aria-hidden="true" />
                          Billeteras internacionales / USD
                        </p>
                        <div className="checkout-option-grid">
                          {intlList.map(renderCard)}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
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

            <p
              className="field-hint"
              style={{ margin: "4px 0 0", fontSize: "0.82rem", lineHeight: 1.45 }}
            >
              El pago se coordina y realiza directamente con el vendedor.
              Véndame no procesa ni custodia estos fondos. Al continuar aplican
              los{" "}
              <Link
                href="/legal/compradores"
                target="_blank"
                className="text-link"
              >
                términos para compradores
              </Link>
              .
            </p>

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
