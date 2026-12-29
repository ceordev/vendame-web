"use client";

import { useEffect, useState } from "react";
import {
  QrCode,
  Landmark,
  Banknote,
  Wallet,
  Globe,
  Upload,
  Trash2,
  ShieldCheck,
  TriangleAlert,
  CalendarClock,
  Check,
  Zap,
  Lock,
  MapPin,
  Mail,
  Copy,
  ArrowRightLeft,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { deleteImageByUrl, uploadImage } from "@/lib/media";
import { countries, type RegistrationCountry } from "@/lib/registration";
import { countryCurrencyCode, countryNameByCode } from "@/lib/shipping-coverage";
import {
  ALL_PAYMENT_CURRENCIES,
  computePaymentMethodTrustScore,
  getPaymentProvider,
  getPaymentProvidersForCountry,
  resolveStorePaymentMethods,
  safePaymentMediaUrl,
  validatePaymentMethodConfig,
  type PaymentProviderDef,
  type StorePaymentMethodConfig,
} from "@/lib/payment-methods";
import { Dialog } from "./dialog";
import { useShop } from "./providers";
import type { OwnStore } from "./seller-workspace";

export type StoreBankAccount = {
  id: string;
  bank_name: string;
  account_type: string;
  account_number: string;
  currency_code: string;
  note?: string | null;
};

const MAX_PAYMENT_METHODS = 8;

function addDaysIsoDate(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function toDateInputValue(iso?: string | null) {
  if (!iso) return addDaysIsoDate(365);
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return addDaysIsoDate(365);
  return parsed.toISOString().slice(0, 10);
}

function categoryIcon(category: PaymentProviderDef["category"]) {
  if (category === "qr") return QrCode;
  if (category === "bank_transfer") return Landmark;
  if (category === "cash") return Banknote;
  if (category === "instant_transfer") return Zap;
  return Wallet;
}

function normalizePhoneDigits(raw?: string | null): string {
  return String(raw || "").replace(/\D/g, "");
}

function formatLocalStorePhone(raw: string, countryCode: string): string {
  const digits = normalizePhoneDigits(raw);
  if (!digits) return "";
  const dial =
    countries[countryCode as RegistrationCountry]?.dial?.replace(/\D/g, "") ||
    "";
  if (dial && digits.startsWith(dial) && digits.length > dial.length + 5) {
    return digits.slice(dial.length);
  }
  return digits;
}

function phonesMatch(a?: string | null, b?: string | null): boolean {
  const da = normalizePhoneDigits(a);
  const db = normalizePhoneDigits(b);
  if (!da || !db) return true;
  if (da === db) return true;
  const tailA = da.slice(-8);
  const tailB = db.slice(-8);
  return tailA.length >= 7 && tailA === tailB;
}

export function SellerPaymentSettings({
  store,
  onSaved,
  onOpenSellerType,
}: {
  store: OwnStore;
  onSaved: () => Promise<void>;
  onOpenSellerType?: () => void;
}) {
  const { notice, user } = useShop();
  const storeCountry = String(store.country_code || "BO").toUpperCase();
  const storeCountryName = countryNameByCode(storeCountry);
  const defaultCurrency =
    store.currency_code || countryCurrencyCode(storeCountry) || "BOB";
  const recipientName = String(store.payment_recipient_name || "").trim();
  const recipientVerified = Boolean(store.payment_recipient_verified);

  const { local: localProviders, international: intlProviders } =
    getPaymentProvidersForCountry(storeCountry);

  const [storePhone, setStorePhone] = useState<string>(() => {
    const metaPhone = String(user?.user_metadata?.phone || "").trim();
    if (metaPhone) return formatLocalStorePhone(metaPhone, storeCountry);
    const waDigits = normalizePhoneDigits(store.whatsapp_url);
    return waDigits ? formatLocalStorePhone(waDigits, storeCountry) : "";
  });
  const [holderChangeOpen, setHolderChangeOpen] = useState(false);
  const [requestedHolderName, setRequestedHolderName] = useState("");
  const [holderChangeReason, setHolderChangeReason] = useState("");
  const [supportEmailCopied, setSupportEmailCopied] = useState(false);

  const [configs, setConfigs] = useState<StorePaymentMethodConfig[]>(() =>
    resolveStorePaymentMethods(store),
  );
  const [directConfirm, setDirectConfirm] = useState<boolean>(
    Boolean(store.direct_confirmation_enabled),
  );
  const [completedOrders, setCompletedOrders] = useState<number>(0);
  const [uploadingQrId, setUploadingQrId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    setConfigs(resolveStorePaymentMethods(store));
    setDirectConfirm(Boolean(store.direct_confirmation_enabled));
  }, [
    store.id,
    store.country_code,
    store.payment_methods_config,
    store.payment_qr_url,
    store.payment_qr_bank_name,
    store.payment_qr_expires_at,
    store.payment_bank_accounts,
    store.accepted_payment_methods,
    store.direct_confirmation_enabled,
  ]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve(
      getSupabase()?.rpc("get_my_store_completed_orders_count"),
    ).then((res) => {
      if (cancelled || !res || res.error) return;
      setCompletedOrders(Number(res.data || 0));
    });
    return () => {
      cancelled = true;
    };
  }, [store.id]);

  useEffect(() => {
    let cancelled = false;
    const metaPhone = String(user?.user_metadata?.phone || "").trim();
    if (metaPhone) {
      setStorePhone(formatLocalStorePhone(metaPhone, storeCountry));
      return;
    }
    if (!user?.id) return;
    void Promise.resolve(
      getSupabase()
        ?.from("profiles")
        .select("phone")
        .eq("id", user.id)
        .maybeSingle(),
    ).then((res) => {
      if (cancelled || !res || res.error) return;
      const raw = String((res.data as { phone?: string | null } | null)?.phone || "").trim();
      if (raw) {
        setStorePhone(formatLocalStorePhone(raw, storeCountry));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.user_metadata?.phone, storeCountry]);

  useEffect(() => {
    if (!storePhone) return;
    setConfigs((prev) =>
      prev.map((item) => {
        const def = getPaymentProvider(item.provider_code);
        if (
          def?.requiresStorePhoneMatch &&
          !String(item.identifier_value || "").trim()
        ) {
          return { ...item, identifier_value: storePhone };
        }
        return item;
      }),
    );
  }, [storePhone]);

  function isProviderActive(code: string) {
    return configs.some((c) => c.provider_code === code && c.active);
  }

  function showError(msg: string) {
    setError(msg);
    notice(msg);
  }

  function toggleProvider(def: PaymentProviderDef) {
    setError("");
    setSuccess("");
    const existingIndex = configs.findIndex(
      (c) => c.provider_code === def.code && c.active,
    );
    if (existingIndex >= 0) {
      const activeCount = configs.filter((c) => c.active).length;
      if (activeCount <= 1) {
        showError("Debes mantener al menos un método de pago activo.");
        return;
      }
      setConfigs((prev) => prev.filter((_, i) => i !== existingIndex));
      return;
    }

    if (configs.length >= MAX_PAYMENT_METHODS) {
      showError(
        `Puedes configurar hasta ${MAX_PAYMENT_METHODS} métodos de pago activos.`,
      );
      return;
    }

    const currency =
      def.scope === "international"
        ? def.defaultCurrencies[0] || "USD"
        : defaultCurrency;

    setConfigs((prev) => [
      ...prev,
      {
        id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        provider_code: def.code,
        category: def.category,
        label: def.label,
        holder_name: recipientName,
        holder_document_id: null,
        identifier_type: def.identifierType,
        identifier_value: def.requiresStorePhoneMatch ? storePhone : "",
        bank_name: "",
        account_type: def.accountTypes?.[0] || null,
        currency_code: currency,
        qr_url: null,
        qr_expires_at: def.supportsQrImage
          ? new Date(`${addDaysIsoDate(365)}T23:59:59`).toISOString()
          : null,
        note: "",
        active: true,
      },
    ]);
  }

  function updateConfig(
    id: string,
    patch: Partial<StorePaymentMethodConfig>,
  ) {
    setConfigs((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function removeConfig(id: string) {
    if (configs.length <= 1) {
      showError("Debes mantener al menos un método de pago activo.");
      return;
    }
    setConfigs((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleMethodQrUpload(
    configId: string,
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadingQrId(configId);
    setError("");
    setSuccess("");
    try {
      const previousUnsavedUrl = configs.find((c) => c.id === configId)?.qr_url;
      const uploaded = await uploadImage(file, "products");
      updateConfig(configId, {
        qr_url: uploaded.url,
        qr_expires_at: new Date(`${addDaysIsoDate(365)}T23:59:59`).toISOString(),
      });
      const persistedUrls = new Set<string>(
        [
          typeof store.qr_url === "string" ? store.qr_url : "",
          ...(Array.isArray(store.payment_methods_config)
            ? (store.payment_methods_config as StorePaymentMethodConfig[]).map(
                (c) => c.qr_url || "",
              )
            : []),
        ].filter(Boolean),
      );
      if (
        previousUnsavedUrl &&
        previousUnsavedUrl !== uploaded.url &&
        !persistedUrls.has(previousUnsavedUrl)
      ) {
        void deleteImageByUrl(previousUnsavedUrl, "products");
      }
      notice(
        "Imagen de QR cargada. Pulsa «Guardar datos de cobro» para activarla.",
      );
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : "No se pudo subir la imagen del QR.",
      );
    } finally {
      setUploadingQrId(null);
    }
  }

  async function savePaymentSettings() {
    if (saving || uploadingQrId) return;
    setError("");
    setSuccess("");

    if (configs.length === 0) {
      showError("Activa al menos un método de pago para tu tienda.");
      return;
    }

    for (const item of configs) {
      const normalizedItem: StorePaymentMethodConfig = {
        ...item,
        holder_name: recipientName || item.holder_name,
      };
      const validationError = validatePaymentMethodConfig(normalizedItem);
      if (validationError) {
        showError(validationError);
        return;
      }
      const def = getPaymentProvider(item.provider_code);
      if (
        def?.requiresStorePhoneMatch &&
        storePhone &&
        item.identifier_value &&
        !phonesMatch(item.identifier_value, storePhone)
      ) {
        showError(
          `El número de ${def.shortLabel} debe coincidir con el número registrado de la tienda (${storePhone}).`,
        );
        return;
      }
    }

    setSaving(true);
    try {
      const cleanedConfigs: StorePaymentMethodConfig[] = configs.map((item) => ({
        ...item,
        holder_name: recipientName || item.holder_name.trim(),
        holder_document_id: item.holder_document_id?.trim() || null,
        identifier_value: item.identifier_value?.trim() || null,
        bank_name: item.bank_name?.trim() || null,
        account_type: item.account_type?.trim() || null,
        currency_code: (item.currency_code || defaultCurrency).toUpperCase(),
        note: item.note?.trim() || null,
        active: true,
      }));

      // Sync legacy QR & bank_accounts fields so older mobile clients keep working
      const firstQr = cleanedConfigs.find((c) => c.qr_url);
      const legacyBanks: StoreBankAccount[] = cleanedConfigs
        .filter((c) => c.category === "bank_transfer" && c.identifier_value)
        .slice(0, 6)
        .map((c) => ({
          id: c.id,
          bank_name: c.bank_name || c.label,
          account_type: c.account_type || "Cuenta",
          account_number: c.identifier_value || "",
          currency_code: c.currency_code,
          note: c.note || null,
        }));

      const acceptedMethods = Array.from(
        new Set(cleanedConfigs.map((c) => c.provider_code)),
      );

      const { error: rpcError } = await getSupabase()!.rpc(
        "update_my_store_payment_settings",
        {
          p_qr_url: firstQr?.qr_url || null,
          p_qr_bank_name: firstQr
            ? firstQr.bank_name || firstQr.label
            : null,
          p_qr_expires_at: firstQr?.qr_expires_at || null,
          p_bank_accounts: legacyBanks,
          p_accepted_methods: acceptedMethods,
          p_direct_confirmation: completedOrders >= 10 ? directConfirm : false,
          p_delivery_options:
            Array.isArray(store.delivery_options) &&
            store.delivery_options.length > 0
              ? (store.delivery_options as string[])
              : ["carrier", "local_delivery", "store_pickup", "pickup"],
          p_payment_methods_config: cleanedConfigs,
        },
      );

      if (rpcError) {
        throw new Error(
          rpcError.message || "No se pudieron guardar los datos de cobro.",
        );
      }

      const activeQrUrls = new Set(
        cleanedConfigs.map((c) => c.qr_url).filter((u): u is string => Boolean(u)),
      );
      const oldQrUrls = new Set<string>(
        [
          typeof store.qr_url === "string" ? store.qr_url : "",
          ...(Array.isArray(store.payment_methods_config)
            ? (store.payment_methods_config as StorePaymentMethodConfig[]).map(
                (c) => c.qr_url || "",
              )
            : []),
        ].filter((u) => Boolean(u) && !activeQrUrls.has(u)),
      );
      if (oldQrUrls.size > 0) {
        void Promise.allSettled(
          [...oldQrUrls].map((url) => deleteImageByUrl(url, "products")),
        );
      }

      await onSaved();
      setSuccess(
        "Datos de cobro guardados. Se mostrarán al cliente cuando confirmes una orden de compra.",
      );
      notice("Datos de cobro actualizados.");
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : "No se pudieron guardar los datos de cobro.",
      );
    } finally {
      setSaving(false);
    }
  }

  const configurableItems = configs.filter((c) => c.category !== "cash");

  return (
    <div className="payment-settings-stack">
      <div className="payment-settings-head">
        <h2>Cobros directos: métodos locales y billeteras</h2>
        <p className="field-hint">
          Escoge los métodos que aceptas y gestionas directamente. Véndame no
          intermedia ningún pago: tus datos solo se muestran al comprador{" "}
          <strong>cuando confirmas una orden de compra</strong>, junto a una
          puntuación de verificabilidad para darle confianza.
        </p>
      </div>

      {recipientName && (
        <div
          className={`purchase-recipient-notice ${recipientVerified ? "verified" : "unverified"} payment-recipient-banner`}
        >
          {recipientVerified ? (
            <ShieldCheck size={18} aria-hidden="true" />
          ) : (
            <TriangleAlert size={18} aria-hidden="true" />
          )}
          <div className="payment-recipient-banner-body">
            <span>
              <strong>
                {recipientVerified
                  ? "Titular verificado para cobros"
                  : "Titular registrado para cobros"}
                :
              </strong>{" "}
              {recipientName}. Todos los métodos con verificación de nombre
              quedan vinculados a este titular para proteger a tus compradores.
            </span>
            <button
              type="button"
              className="button outlined small payment-change-holder-btn"
              onClick={() => {
                setSupportEmailCopied(false);
                setRequestedHolderName("");
                setHolderChangeReason("");
                setHolderChangeOpen(true);
              }}
            >
              <ArrowRightLeft size={14} aria-hidden="true" />
              Solicitar cambio de titular de pagos
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="form-status form-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="form-status form-success" role="status">
          {success}
        </p>
      )}

      {/* Section 1: Country-specific local payment methods */}
      <div className="payment-settings-card">
        <div className="payment-settings-card-head">
          <div>
            <h3>
              <MapPin size={17} aria-hidden="true" />
              Métodos disponibles en {storeCountryName}
            </h3>
            <p className="field-hint">
              Activa los rieles locales que usas habitualmente para cobrar en tu
              país.
            </p>
          </div>
          <span className="qr-status-pill valid">
            {configs.length} / {MAX_PAYMENT_METHODS} activos
          </span>
        </div>
        <div className="payment-method-chips">
          {localProviders.map((provider) => {
            const active = isProviderActive(provider.code);
            const Icon = categoryIcon(provider.category);
            return (
              <button
                key={provider.code}
                type="button"
                className={`payment-method-chip${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => toggleProvider(provider)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{provider.shortLabel}</span>
                {active && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 2: International / USD digital wallets (Extra) */}
      <div className="payment-settings-card">
        <div className="payment-settings-card-head">
          <div>
            <h3>
              <Globe size={17} aria-hidden="true" />
              Billeteras internacionales / USD (Opcional)
            </h3>
            <p className="field-hint">
              Ideal si cobras en dólares o recibes pagos de clientes de otros
              países (Takenos, Wallbit, PayPal, Zelle, Binance Pay, etc.).
            </p>
          </div>
        </div>
        <div className="payment-method-chips">
          {intlProviders.map((provider) => {
            const active = isProviderActive(provider.code);
            const Icon = categoryIcon(provider.category);
            return (
              <button
                key={provider.code}
                type="button"
                className={`payment-method-chip${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => toggleProvider(provider)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{provider.shortLabel}</span>
                {active && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Configuration cards for each active digital / bank / QR method */}
      {configurableItems.length > 0 && (
        <div className="payment-settings-card">
          <div className="payment-settings-card-head">
            <div>
              <h3>
                <Wallet size={17} aria-hidden="true" />
                Datos verificables de tus métodos activos
              </h3>
              <p className="field-hint">
                Completa el titular y el número, alias o tag de cada método.
                Verás en vivo la puntuación de seguridad que mostrará tu tienda
                al comprador.
              </p>
            </div>
          </div>

          <div className="bank-accounts-editor">
            {configurableItems.map((item) => {
              const def = getPaymentProvider(item.provider_code);
              const trust = computePaymentMethodTrustScore(item, {
                recipientName,
                recipientVerified,
              });
              const qrDate = toDateInputValue(item.qr_expires_at);
              const qrExpiresMs = qrDate
                ? new Date(`${qrDate}T23:59:59`).getTime()
                : 0;
              const safeQrUrl = safePaymentMediaUrl(item.qr_url);
              const qrExpired = Boolean(
                safeQrUrl && qrExpiresMs && qrExpiresMs < Date.now(),
              );
              const isUploadingThisQr = uploadingQrId === item.id;

              return (
                <div className="bank-account-row" key={item.id}>
                  <div className="bank-account-row-head">
                    <div className="payment-config-title-group">
                      <strong>{def?.label || item.label}</strong>
                      <span
                        className={`payment-trust-badge trust-${trust.tier}`}
                        title={trust.reason}
                      >
                        <ShieldCheck size={13} aria-hidden="true" />
                        {trust.badgeLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="offer-remove-item"
                      aria-label={`Quitar ${def?.label || item.label}`}
                      onClick={() => removeConfig(item.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <p className="field-hint payment-trust-reason">
                    {trust.reason}
                  </p>

                  <div className="bank-account-grid">
                    <label>
                      <span className="payment-locked-label">
                        Nombre del titular
                        {recipientName && (
                          <span className="payment-locked-pill">
                            <Lock size={11} aria-hidden="true" />
                            Bloqueado al titular registrado
                          </span>
                        )}
                      </span>
                      <input
                        type="text"
                        maxLength={120}
                        readOnly={Boolean(recipientName)}
                        className={recipientName ? "is-locked-input" : undefined}
                        value={recipientName || item.holder_name}
                        onChange={(e) => {
                          if (recipientName) return;
                          updateConfig(item.id, { holder_name: e.target.value });
                        }}
                        placeholder={
                          recipientName || "Nombre completo o razón social"
                        }
                      />
                    </label>

                    <label>
                      Moneda
                      <select
                        value={item.currency_code}
                        onChange={(e) =>
                          updateConfig(item.id, {
                            currency_code: e.target.value,
                          })
                        }
                      >
                        {ALL_PAYMENT_CURRENCIES.map((curr) => (
                          <option key={curr.code} value={curr.code}>
                            {curr.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    {(def?.requiresBankName || def?.bankPlaceholder) && (
                      <label>
                        {def?.requiresBankName
                          ? "Banco o entidad (requerido)"
                          : "Banco o entidad (opcional)"}
                        <input
                          type="text"
                          maxLength={80}
                          value={item.bank_name || ""}
                          onChange={(e) =>
                            updateConfig(item.id, { bank_name: e.target.value })
                          }
                          placeholder={
                            def?.bankPlaceholder || "Nombre del banco o app"
                          }
                        />
                      </label>
                    )}

                    {def?.requiresAccountType && def.accountTypes && (
                      <label>
                        Tipo de cuenta
                        <select
                          value={item.account_type || def.accountTypes[0]}
                          onChange={(e) =>
                            updateConfig(item.id, {
                              account_type: e.target.value,
                            })
                          }
                        >
                          {def.accountTypes.map((accType) => (
                            <option key={accType} value={accType}>
                              {accType}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {def?.identifierType !== "qr_only" &&
                      def?.identifierType !== "none" && (
                        <label>
                          {def?.identifierLabel || "Número, alias o tag"}
                          <input
                            type="text"
                            maxLength={100}
                            value={item.identifier_value || ""}
                            onChange={(e) =>
                              updateConfig(item.id, {
                                identifier_value: e.target.value,
                              })
                            }
                            placeholder={
                              def?.identifierPlaceholder ||
                              "Dato para recibir el pago"
                            }
                          />
                          {def?.requiresStorePhoneMatch && (
                            <small className="field-hint payment-phone-match-note">
                              El número debe coincidir con el número registrado
                              de la tienda
                              {storePhone ? ` (${storePhone})` : ""}.
                            </small>
                          )}
                        </label>
                      )}

                    {(def?.requiresDocumentId || def?.documentIdLabel) && (
                      <label>
                        {def.documentIdLabel}
                        {def.requiresDocumentId ? " (requerido)" : ""}
                        <input
                          type="text"
                          maxLength={40}
                          value={item.holder_document_id || ""}
                          onChange={(e) =>
                            updateConfig(item.id, {
                              holder_document_id: e.target.value,
                            })
                          }
                          placeholder={
                            def.documentIdPlaceholder ||
                            "Documento de identidad o fiscal"
                          }
                        />
                      </label>
                    )}
                  </div>

                  {def?.supportsQrImage && (
                    <div className="qr-config-grid payment-inline-qr">
                      <div className="qr-preview-box">
                        {safeQrUrl ? (
                          <>
                            <img
                              src={safeQrUrl}
                              alt={`QR de ${def.shortLabel}`}
                            />
                            <div className="qr-preview-actions">
                              <label className="button outlined small qr-upload-btn">
                                <Upload size={14} aria-hidden="true" />
                                {isUploadingThisQr
                                  ? "Subiendo…"
                                  : "Cambiar QR"}
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  disabled={isUploadingThisQr || saving}
                                  onChange={(ev) =>
                                    void handleMethodQrUpload(item.id, ev)
                                  }
                                />
                              </label>
                              <button
                                type="button"
                                className="button outlined small danger-text"
                                disabled={isUploadingThisQr || saving}
                                onClick={() =>
                                  updateConfig(item.id, { qr_url: null })
                                }
                              >
                                <Trash2 size={14} aria-hidden="true" />
                                Quitar
                              </button>
                            </div>
                          </>
                        ) : (
                          <label className="qr-empty-dropzone">
                            <QrCode size={28} aria-hidden="true" />
                            <strong>
                              {isUploadingThisQr
                                ? "Subiendo QR…"
                                : def.requiresQrImage
                                  ? "Subir imagen de QR (requerido)"
                                  : "Subir imagen de QR (opcional)"}
                            </strong>
                            <span>JPG, PNG o WebP · Sin monto fijo</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={isUploadingThisQr || saving}
                              onChange={(ev) =>
                                void handleMethodQrUpload(item.id, ev)
                              }
                            />
                          </label>
                        )}
                      </div>

                      <div className="qr-meta-fields">
                        {item.qr_url && (
                          <span
                            className={`qr-status-pill ${qrExpired ? "expired" : "valid"}`}
                          >
                            <CalendarClock size={13} aria-hidden="true" />
                            {qrExpired
                              ? "QR vencido"
                              : `Vigente hasta ${new Date(`${qrDate}T12:00:00`).toLocaleDateString("es")}`}
                          </span>
                        )}
                        <label>
                          Fecha de vencimiento del QR
                          <input
                            type="date"
                            value={qrDate}
                            onChange={(e) =>
                              updateConfig(item.id, {
                                qr_expires_at: new Date(
                                  `${e.target.value}T23:59:59`,
                                ).toISOString(),
                              })
                            }
                            disabled={saving}
                          />
                        </label>
                        <div className="qr-preset-pills">
                          <button
                            type="button"
                            className="qr-preset-btn"
                            onClick={() =>
                              updateConfig(item.id, {
                                qr_expires_at: new Date(
                                  `${addDaysIsoDate(90)}T23:59:59`,
                                ).toISOString(),
                              })
                            }
                          >
                            +90 días
                          </button>
                          <button
                            type="button"
                            className="qr-preset-btn"
                            onClick={() =>
                              updateConfig(item.id, {
                                qr_expires_at: new Date(
                                  `${addDaysIsoDate(180)}T23:59:59`,
                                ).toISOString(),
                              })
                            }
                          >
                            +6 meses
                          </button>
                          <button
                            type="button"
                            className="qr-preset-btn"
                            onClick={() =>
                              updateConfig(item.id, {
                                qr_expires_at: new Date(
                                  `${addDaysIsoDate(365)}T23:59:59`,
                                ).toISOString(),
                              })
                            }
                          >
                            +1 año
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <label>
                    Indicación opcional para el comprador
                    <input
                      type="text"
                      maxLength={160}
                      value={item.note || ""}
                      onChange={(e) =>
                        updateConfig(item.id, { note: e.target.value })
                      }
                      placeholder="Ej. Enviar comprobante en el chat tras transferir"
                    />
                  </label>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="payment-settings-card direct-confirm-card">
        <div className="payment-settings-card-head">
          <div>
            <h3>
              <Zap size={18} aria-hidden="true" />
              Confirmación directa automática
            </h3>
            <p className="field-hint">
              Si gestionas tu stock solo en Véndame, al activar esta opción el
              cliente verá tus datos de cobro de inmediato al terminar el
              checkout, sin esperar tu confirmación manual. El pedido se crea
              cuando verificas el comprobante y pulsas «Confirmar pago
              recibido».
            </p>
          </div>
          <span
            className={`qr-status-pill ${completedOrders >= 10 ? "valid" : "warning"}`}
          >
            {completedOrders >= 10 ? (
              <>
                <Check size={13} aria-hidden="true" />
                Desbloqueado ({completedOrders} pedidos)
              </>
            ) : (
              <>
                <Lock size={13} aria-hidden="true" />
                {completedOrders} / 10 pedidos completados
              </>
            )}
          </span>
        </div>

        <div className="direct-confirm-progress" aria-hidden="true">
          <div
            className="direct-confirm-progress-bar"
            style={{ width: `${Math.min(100, (completedOrders / 10) * 100)}%` }}
          />
        </div>

        <label
          className={`direct-confirm-toggle${completedOrders < 10 ? " is-locked" : ""}`}
        >
          <input
            type="checkbox"
            checked={completedOrders >= 10 && directConfirm}
            disabled={completedOrders < 10 || saving}
            onChange={(e) => setDirectConfirm(e.target.checked)}
          />
          <span>
            {completedOrders >= 10
              ? "Activar confirmación directa para nuevas compras"
              : `Te faltan ${10 - completedOrders} pedidos completados para habilitar esta opción`}
          </span>
        </label>
      </div>

      <div className="payment-settings-actions">
        <button
          type="button"
          className="button primary"
          disabled={saving || Boolean(uploadingQrId)}
          onClick={() => void savePaymentSettings()}
        >
          {saving ? "Guardando datos de cobro…" : "Guardar datos de cobro"}
        </button>
      </div>

      <Dialog
        open={holderChangeOpen}
        onClose={() => setHolderChangeOpen(false)}
        title="Solicitar cambio de titular de pagos"
      >
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const subject = `Cambio de titular de pagos — ${store.name}`;
            const body = [
              `Tienda: ${store.name} (${storeCountryName})`,
              `Cuenta: ${user?.email || "No especificada"}`,
              `Titular actual: ${recipientName || "No registrado"}`,
              `Nuevo titular solicitado: ${requestedHolderName.trim()}`,
              "",
              "Motivo / respaldo:",
              holderChangeReason.trim(),
            ].join("\n");
            window.location.href = `mailto:contact@vendame.app?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
            setHolderChangeOpen(false);
            notice(
              "Solicitud preparada en tu correo hacia contact@vendame.app.",
            );
          }}
        >
          <p className="field-hint" style={{ marginTop: 0 }}>
            Por seguridad de tus compradores, el titular de cobros está
            vinculado a los documentos verificados de tu tienda. Envíanos tu
            solicitud para validar el cambio de titularidad (si estás pasando a
            empresa o registro fiscal, también puedes hacerlo directamente en{" "}
            {onOpenSellerType ? (
              <button
                type="button"
                className="text-link"
                style={{ fontWeight: 700 }}
                onClick={() => {
                  setHolderChangeOpen(false);
                  onOpenSellerType();
                }}
              >
                Tipo de vendedor
              </button>
            ) : (
              <strong>Tipo de vendedor</strong>
            )}
            ).
          </p>
          <label>
            Titular actual registrado
            <input value={recipientName} readOnly className="is-locked-input" />
          </label>
          <label>
            Nuevo titular solicitado (nombre legal o razón social)
            <input
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={requestedHolderName}
              onChange={(e) => setRequestedHolderName(e.target.value)}
              placeholder="Ej. Comercializadora Andina S.R.L."
            />
          </label>
          <label>
            Motivo del cambio
            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={600}
              value={holderChangeReason}
              onChange={(e) => setHolderChangeReason(e.target.value)}
              placeholder="Ej. Actualización a razón social de empresa, cambio de representante legal o corrección de datos…"
            />
          </label>
          <div
            className="action-row"
            style={{ justifyContent: "space-between", flexWrap: "wrap" }}
          >
            <button
              type="button"
              className="button outlined small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText("contact@vendame.app");
                  setSupportEmailCopied(true);
                } catch {
                  setSupportEmailCopied(false);
                }
              }}
            >
              <Copy size={14} aria-hidden="true" />
              {supportEmailCopied
                ? "Correo copiado"
                : "Copiar contact@vendame.app"}
            </button>
            <div className="action-row">
              <button
                type="button"
                className="button outlined"
                onClick={() => setHolderChangeOpen(false)}
              >
                Cancelar
              </button>
              <button type="submit" className="button primary">
                <Mail size={15} aria-hidden="true" />
                Enviar solicitud
              </button>
            </div>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
