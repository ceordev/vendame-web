"use client";

import { useEffect, useState } from "react";
import {
  QrCode,
  Landmark,
  Banknote,
  Upload,
  Trash2,
  Plus,
  ShieldCheck,
  TriangleAlert,
  CalendarClock,
  Check,
  Zap,
  Lock,
  Truck,
  Store,
  Handshake,
  MapPin,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { uploadImage } from "@/lib/media";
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

export function SellerPaymentSettings({
  store,
  onSaved,
}: {
  store: OwnStore;
  onSaved: () => Promise<void>;
}) {
  const { notice } = useShop();
  const initialMethods = Array.isArray(store.accepted_payment_methods)
    ? (store.accepted_payment_methods as string[])
    : ["qr", "bank_transfer", "cash"];
  const initialDelivery = Array.isArray(store.delivery_options)
    ? (store.delivery_options as string[])
    : ["carrier", "local_delivery", "store_pickup", "pickup"];
  const initialAccounts: StoreBankAccount[] = Array.isArray(
    store.payment_bank_accounts,
  )
    ? (store.payment_bank_accounts as StoreBankAccount[])
    : [];

  const [methods, setMethods] = useState<string[]>(initialMethods);
  const [deliveryOptions, setDeliveryOptions] =
    useState<string[]>(initialDelivery);
  const [directConfirm, setDirectConfirm] = useState<boolean>(
    Boolean(store.direct_confirmation_enabled),
  );
  const [completedOrders, setCompletedOrders] = useState<number>(0);
  const [qrUrl, setQrUrl] = useState<string>(
    String(store.payment_qr_url || ""),
  );
  const [qrBankName, setQrBankName] = useState<string>(
    String(store.payment_qr_bank_name || ""),
  );
  const [qrExpiresDate, setQrExpiresDate] = useState<string>(
    toDateInputValue(
      typeof store.payment_qr_expires_at === "string"
        ? store.payment_qr_expires_at
        : null,
    ),
  );
  const [accounts, setAccounts] = useState<StoreBankAccount[]>(initialAccounts);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    setMethods(
      Array.isArray(store.accepted_payment_methods)
        ? (store.accepted_payment_methods as string[])
        : ["qr", "bank_transfer", "cash"],
    );
    setDeliveryOptions(
      Array.isArray(store.delivery_options)
        ? (store.delivery_options as string[])
        : ["carrier", "local_delivery", "store_pickup", "pickup"],
    );
    setDirectConfirm(Boolean(store.direct_confirmation_enabled));
    setQrUrl(String(store.payment_qr_url || ""));
    setQrBankName(String(store.payment_qr_bank_name || ""));
    setQrExpiresDate(
      toDateInputValue(
        typeof store.payment_qr_expires_at === "string"
          ? store.payment_qr_expires_at
          : null,
      ),
    );
    setAccounts(
      Array.isArray(store.payment_bank_accounts)
        ? (store.payment_bank_accounts as StoreBankAccount[])
        : [],
    );
  }, [
    store.id,
    store.payment_qr_url,
    store.payment_qr_bank_name,
    store.payment_qr_expires_at,
    store.payment_bank_accounts,
    store.accepted_payment_methods,
    store.delivery_options,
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

  const qrExpiresMs = qrExpiresDate
    ? new Date(`${qrExpiresDate}T23:59:59`).getTime()
    : 0;
  const qrExpired = Boolean(qrUrl && qrExpiresMs && qrExpiresMs < Date.now());
  const qrExpiringSoon = Boolean(
    qrUrl &&
      !qrExpired &&
      qrExpiresMs &&
      qrExpiresMs - Date.now() < 15 * 24 * 60 * 60 * 1000,
  );

  function toggleMethod(code: string) {
    setMethods((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((item) => item !== code)
          : prev
        : [...prev, code],
    );
  }

  function toggleDeliveryOption(code: string) {
    setDeliveryOptions((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((item) => item !== code)
          : prev
        : [...prev, code],
    );
  }

  async function handleQrUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadingQr(true);
    setError("");
    setSuccess("");
    try {
      const uploaded = await uploadImage(file, "products");
      setQrUrl(uploaded.url);
      if (!qrExpiresDate || qrExpired) {
        setQrExpiresDate(addDaysIsoDate(365));
      }
      if (!methods.includes("qr")) {
        setMethods((prev) => [...prev, "qr"]);
      }
      notice("Imagen de QR cargada. Pulsa «Guardar datos de cobro» para activarla.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo subir la imagen del QR.",
      );
    } finally {
      setUploadingQr(false);
    }
  }

  function addAccount() {
    if (accounts.length >= 3) return;
    setAccounts((prev) => [
      ...prev,
      {
        id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        bank_name: "",
        account_type: "Caja de ahorro",
        account_number: "",
        currency_code: store.currency_code || "BOB",
        note: "",
      },
    ]);
    if (!methods.includes("bank_transfer")) {
      setMethods((prev) => [...prev, "bank_transfer"]);
    }
  }

  function updateAccount(
    index: number,
    patch: Partial<StoreBankAccount>,
  ) {
    setAccounts((prev) =>
      prev.map((acc, i) => (i === index ? { ...acc, ...patch } : acc)),
    );
  }

  function removeAccount(index: number) {
    setAccounts((prev) => prev.filter((_, i) => i !== index));
  }

  const qrEnabled = methods.includes("qr");
  const bankEnabled = methods.includes("bank_transfer");

  async function savePaymentSettings() {
    if (saving || uploadingQr) return;
    setError("");
    setSuccess("");

    if (bankEnabled) {
      for (let i = 0; i < accounts.length; i += 1) {
        const acc = accounts[i];
        if (!acc.bank_name.trim() || !acc.account_number.trim()) {
          setError(
            `Completa el banco y el número de cuenta en la cuenta bancaria #${i + 1}.`,
          );
          return;
        }
      }
    }

    const validAccounts = accounts.filter(
      (acc) => acc.bank_name.trim() && acc.account_number.trim(),
    );

    setSaving(true);
    try {
      const expiresIso = qrUrl
        ? new Date(`${qrExpiresDate || addDaysIsoDate(365)}T23:59:59`).toISOString()
        : null;

      const { error: rpcError } = await getSupabase()!.rpc(
        "update_my_store_payment_settings",
        {
          p_qr_url: qrUrl || null,
          p_qr_bank_name: qrUrl ? qrBankName.trim() || null : null,
          p_qr_expires_at: expiresIso,
          p_bank_accounts: (bankEnabled ? accounts : validAccounts).map((acc) => ({
            id: acc.id,
            bank_name: acc.bank_name.trim(),
            account_type: acc.account_type.trim() || "Caja de ahorro",
            account_number: acc.account_number.trim(),
            currency_code: (acc.currency_code || store.currency_code || "BOB").toUpperCase(),
            note: acc.note?.trim() || null,
          })),
          p_accepted_methods: methods,
          p_direct_confirmation: completedOrders >= 10 ? directConfirm : false,
          p_delivery_options: deliveryOptions,
        },
      );

      if (rpcError) {
        throw new Error(
          rpcError.message || "No se pudieron guardar los datos de cobro.",
        );
      }

      await onSaved();
      setSuccess("Datos de cobro guardados. Se mostrarán al cliente cuando confirmes una orden de compra.");
      notice("Datos de cobro actualizados.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron guardar los datos de cobro.",
      );
    } finally {
      setSaving(false);
    }
  }

  const recipientName = String(store.payment_recipient_name || "").trim();
  const recipientVerified = Boolean(store.payment_recipient_verified);

  return (
    <div className="payment-settings-stack">
      <div className="payment-settings-head">
        <h2>Cobros directos: QR y cuentas bancarias</h2>
        <p className="field-hint">
          Guarda tu QR reutilizable y tus cuentas bancarias una sola vez. Solo
          se muestran al cliente dentro del modal de pago{" "}
          <strong>cuando confirmas una orden de compra</strong>, manteniendo tu
          chat limpio y tus datos protegidos.
        </p>
      </div>

      {recipientName && (
        <div
          className={`purchase-recipient-notice ${recipientVerified ? "verified" : "unverified"}`}
        >
          {recipientVerified ? (
            <ShieldCheck size={18} aria-hidden="true" />
          ) : (
            <TriangleAlert size={18} aria-hidden="true" />
          )}
          <span>
            <strong>
              {recipientVerified
                ? "Titular verificado para cobros"
                : "Titular registrado para cobros"}
              :
            </strong>{" "}
            {recipientName}. Asegúrate de que tu QR y cuentas bancarias estén a
            este nombre para evitar rechazos de clientes.
          </span>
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

      <div className="payment-settings-card">
        <h3>Métodos que aceptas</h3>
        <div className="payment-method-chips">
          {(
            [
              ["qr", "Pago con QR", QrCode],
              ["bank_transfer", "Transferencia / depósito", Landmark],
              ["cash", "Efectivo / contra entrega", Banknote],
            ] as const
          ).map(([code, label, Icon]) => {
            const active = methods.includes(code);
            return (
              <button
                key={code}
                type="button"
                className={`payment-method-chip${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => toggleMethod(code)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
                {active && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {qrEnabled && (
      <div className="payment-settings-card">
        <div className="payment-settings-card-head">
          <div>
            <h3>
              <QrCode size={18} aria-hidden="true" />
              QR reutilizable de la tienda
            </h3>
            <p className="field-hint">
              Sube un QR sin monto fijo (por ejemplo con vigencia de 1 año). El
              cliente verá el total exacto de su orden arriba del QR.
            </p>
          </div>
          {qrUrl && (
            <span
              className={`qr-status-pill ${qrExpired ? "expired" : qrExpiringSoon ? "warning" : "valid"}`}
            >
              <CalendarClock size={13} aria-hidden="true" />
              {qrExpired
                ? "QR vencido"
                : qrExpiringSoon
                  ? "Por vencer"
                  : `Vigente hasta ${new Date(`${qrExpiresDate}T12:00:00`).toLocaleDateString("es-BO")}`}
            </span>
          )}
        </div>

        <div className="qr-config-grid">
          <div className="qr-preview-box">
            {qrUrl ? (
              <>
                <img src={qrUrl} alt="QR de cobro de la tienda" />
                <div className="qr-preview-actions">
                  <label className="button outlined small qr-upload-btn">
                    <Upload size={14} aria-hidden="true" />
                    {uploadingQr ? "Subiendo…" : "Cambiar QR"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingQr || saving}
                      onChange={handleQrUpload}
                    />
                  </label>
                  <button
                    type="button"
                    className="button outlined small danger-text"
                    disabled={uploadingQr || saving}
                    onClick={() => setQrUrl("")}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Quitar
                  </button>
                </div>
              </>
            ) : (
              <label className="qr-empty-dropzone">
                <QrCode size={32} aria-hidden="true" />
                <strong>
                  {uploadingQr ? "Subiendo imagen…" : "Subir imagen de QR"}
                </strong>
                <span>JPG, PNG o WebP · Ideal sin monto fijo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploadingQr || saving}
                  onChange={handleQrUpload}
                />
              </label>
            )}
          </div>

          <div className="qr-meta-fields">
            <label>
              Banco o billetera del QR (opcional)
              <input
                type="text"
                maxLength={80}
                value={qrBankName}
                onChange={(e) => setQrBankName(e.target.value)}
                placeholder="Ej. Banco Unión, BNB, Yape, BCP"
                disabled={saving}
              />
            </label>
            <label>
              Fecha de vencimiento del QR
              <input
                type="date"
                value={qrExpiresDate}
                onChange={(e) => setQrExpiresDate(e.target.value)}
                disabled={saving}
              />
            </label>
            <div className="qr-preset-pills">
              <button
                type="button"
                className="qr-preset-btn"
                onClick={() => setQrExpiresDate(addDaysIsoDate(90))}
              >
                +90 días
              </button>
              <button
                type="button"
                className="qr-preset-btn"
                onClick={() => setQrExpiresDate(addDaysIsoDate(180))}
              >
                +6 meses
              </button>
              <button
                type="button"
                className="qr-preset-btn"
                onClick={() => setQrExpiresDate(addDaysIsoDate(365))}
              >
                +1 año
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {bankEnabled && (
      <div className="payment-settings-card">
        <div className="payment-settings-card-head">
          <div>
            <h3>
              <Landmark size={18} aria-hidden="true" />
              Cuentas bancarias para transferencia o depósito
            </h3>
            <p className="field-hint">
              Agrega hasta 3 cuentas. El cliente podrá copiar el número de
              cuenta en un clic.
            </p>
          </div>
          {accounts.length < 3 && (
            <button
              type="button"
              className="button outlined small"
              disabled={saving}
              onClick={addAccount}
            >
              <Plus size={15} aria-hidden="true" />
              Agregar cuenta
            </button>
          )}
        </div>

        {accounts.length === 0 ? (
          <p className="field-hint">
            Aún no registraste cuentas bancarias. Puedes añadir una si recibes
            transferencias o depósitos directos.
          </p>
        ) : (
          <div className="bank-accounts-editor">
            {accounts.map((acc, index) => (
              <div className="bank-account-row" key={acc.id}>
                <div className="bank-account-row-head">
                  <strong>Cuenta #{index + 1}</strong>
                  <button
                    type="button"
                    className="offer-remove-item"
                    aria-label="Eliminar cuenta bancaria"
                    onClick={() => removeAccount(index)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="bank-account-grid">
                  <label>
                    Banco o entidad
                    <input
                      type="text"
                      maxLength={80}
                      value={acc.bank_name}
                      onChange={(e) =>
                        updateAccount(index, { bank_name: e.target.value })
                      }
                      placeholder="Ej. Banco Mercantil Santa Cruz"
                    />
                  </label>
                  <label>
                    Tipo de cuenta
                    <select
                      value={acc.account_type}
                      onChange={(e) =>
                        updateAccount(index, { account_type: e.target.value })
                      }
                    >
                      <option value="Caja de ahorro">Caja de ahorro</option>
                      <option value="Cuenta corriente">Cuenta corriente</option>
                      <option value="Billetera digital">
                        Billetera digital
                      </option>
                    </select>
                  </label>
                  <label>
                    Número de cuenta / CCI
                    <input
                      type="text"
                      maxLength={60}
                      value={acc.account_number}
                      onChange={(e) =>
                        updateAccount(index, { account_number: e.target.value })
                      }
                      placeholder="Ej. 4010-123456-7"
                    />
                  </label>
                  <label>
                    Moneda
                    <select
                      value={acc.currency_code}
                      onChange={(e) =>
                        updateAccount(index, { currency_code: e.target.value })
                      }
                    >
                      <option value="BOB">BOB (Bolivianos)</option>
                      <option value="PEN">PEN (Soles)</option>
                      <option value="CLP">CLP (Pesos chilenos)</option>
                      <option value="COP">COP (Pesos colombianos)</option>
                      <option value="USD">USD (Dólares)</option>
                    </select>
                  </label>
                </div>
                <label>
                  Nota opcional (ej. CI/NIT o indicación para el cliente)
                  <input
                    type="text"
                    maxLength={140}
                    value={acc.note || ""}
                    onChange={(e) =>
                      updateAccount(index, { note: e.target.value })
                    }
                    placeholder="Ej. Enviar comprobante en el chat tras depositar"
                  />
                </label>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      <div className="payment-settings-card">
        <h3>Modalidades de entrega que ofreces</h3>
        <p className="field-hint">
          El cliente elegirá entre estas opciones en el checkout. El pago en
          efectivo o contra entrega solo se habilita para recojo, encuentro o
          delivery local.
        </p>
        <div className="payment-method-chips">
          {(
            [
              ["local_delivery", "Delivery local", MapPin],
              ["store_pickup", "Recojo en tienda / punto", Store],
              ["pickup", "Encuentro en persona", Handshake],
              ["carrier", "Envío nacional / encomienda", Truck],
            ] as const
          ).map(([code, label, Icon]) => {
            const active = deliveryOptions.includes(code);
            return (
              <button
                key={code}
                type="button"
                className={`payment-method-chip${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => toggleDeliveryOption(code)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
                {active && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="payment-settings-card direct-confirm-card">
        <div className="payment-settings-card-head">
          <div>
            <h3>
              <Zap size={18} aria-hidden="true" />
              Confirmación directa automática
            </h3>
            <p className="field-hint">
              Si gestionas tu stock solo en Véndame, al activar esta opción el
              cliente verá tu QR o cuentas bancarias de inmediato al terminar el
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
          disabled={saving || uploadingQr}
          onClick={() => void savePaymentSettings()}
        >
          {saving ? "Guardando datos de cobro…" : "Guardar datos de cobro"}
        </button>
      </div>
    </div>
  );
}
