"use client";
import { useState } from "react";
import { Plus, Tag, Trash2 } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { money } from "@/lib/types";
import { Dialog } from "./dialog";

export type OfferInventoryVariant = {
  id: string;
  name: string;
  price: number;
  stock: number;
  available_colors: string[];
  is_active: boolean;
  position: number;
};

export type OfferInventoryProduct = {
  id: string;
  title: string;
  price: number;
  stock: number;
  available_colors: string[];
  product_variants: OfferInventoryVariant[];
};

type OfferDraftItem = {
  key: string;
  productId: string;
  variantId: string;
  color: string;
  quantity: number;
  unitPrice: string;
};

function activeVariants(product?: OfferInventoryProduct) {
  return [...(product?.product_variants || [])]
    .filter((v) => v.is_active)
    .sort((a, b) => a.position - b.position);
}

function makeDefaultItem(
  inventory: OfferInventoryProduct[],
  key: string,
): OfferDraftItem {
  const first = inventory[0];
  const variants = activeVariants(first);
  const firstVar = variants[0];
  const colors = firstVar
    ? firstVar.available_colors || []
    : first?.available_colors || [];
  const price = firstVar ? Number(firstVar.price) : Number(first?.price || 0);
  return {
    key,
    productId: first?.id || "",
    variantId: firstVar?.id || "",
    color: colors[0] || "",
    quantity: 1,
    unitPrice: price > 0 ? String(price) : "",
  };
}

export function CustomOfferModal({
  conversationId,
  currency = "BOB",
  inventory,
  onCreated,
  compact = false,
  onOpenModal,
}: {
  conversationId: string;
  currency?: string;
  inventory: OfferInventoryProduct[];
  onCreated: () => Promise<void>;
  compact?: boolean;
  onOpenModal?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<OfferDraftItem[]>([]);
  const [shipping, setShipping] = useState("0");
  const [hours, setHours] = useState("24");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function openModal() {
    onOpenModal?.();
    setItems([makeDefaultItem(inventory, `item-${Date.now()}`)]);
    setShipping("0");
    setHours("24");
    setNote("");
    setError("");
    setOpen(true);
  }

  function updateItem(
    key: string,
    updater: (current: OfferDraftItem) => OfferDraftItem,
  ) {
    setItems((list) => list.map((item) => (item.key === key ? updater(item) : item)));
  }

  function onSelectProduct(key: string, productId: string) {
    const product = inventory.find((p) => p.id === productId);
    const variants = activeVariants(product);
    const firstVar = variants[0];
    const colors = firstVar
      ? firstVar.available_colors || []
      : product?.available_colors || [];
    const price = firstVar
      ? Number(firstVar.price)
      : Number(product?.price || 0);
    updateItem(key, (item) => ({
      ...item,
      productId,
      variantId: firstVar?.id || "",
      color: colors[0] || "",
      quantity: 1,
      unitPrice: price > 0 ? String(price) : "",
    }));
  }

  function onSelectVariant(key: string, product: OfferInventoryProduct, variantId: string) {
    const variant = activeVariants(product).find((v) => v.id === variantId);
    const colors = variant
      ? variant.available_colors || []
      : product.available_colors || [];
    const price = variant ? Number(variant.price) : Number(product.price || 0);
    updateItem(key, (item) => ({
      ...item,
      variantId,
      color: colors[0] || "",
      unitPrice: price > 0 ? String(price) : "",
    }));
  }

  function addRow() {
    if (items.length >= 20) return;
    setItems((current) => [
      ...current,
      makeDefaultItem(inventory, `item-${Date.now()}-${current.length}`),
    ]);
  }

  const subtotal = items.reduce((sum, item) => {
    const unit = Number(item.unitPrice) || 0;
    const qty = Math.max(1, Number(item.quantity) || 1);
    return sum + unit * qty;
  }, 0);
  const shippingNum = Math.max(0, Number(shipping) || 0);
  const total = subtotal + shippingNum;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");

    const payload = items.map((item) => ({
      product_id: item.productId,
      variant_id: item.variantId || null,
      color: item.color || null,
      quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
      unit_price: Number(item.unitPrice),
    }));

    if (
      !payload.length ||
      payload.some(
        (i) =>
          !i.product_id ||
          !Number.isFinite(i.unit_price) ||
          i.unit_price <= 0,
      )
    ) {
      setError("Revisa los productos y precios de la oferta.");
      return;
    }

    setBusy(true);
    try {
      const { error: rpcError } = await getSupabase()!.rpc(
        "create_custom_offer_v2",
        {
          p_conversation_id: conversationId,
          p_items: payload,
          p_shipping_amount: shippingNum,
          p_note: note.trim() || null,
          p_valid_hours: Math.max(1, Math.min(168, Math.round(Number(hours) || 24))),
        },
      );
      if (rpcError) {
        throw new Error(
          rpcError.message ||
            "No se pudo crear la oferta. Revisa el precio y el inventario.",
        );
      }
      await onCreated();
      setOpen(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo crear la oferta. Revisa el precio y el inventario.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={
          compact
            ? "workflow-trigger-compact"
            : "button outlined offer-launch-btn"
        }
        onClick={openModal}
      >
        <Tag size={compact ? 14 : 15} aria-hidden="true" />
        <span>{compact ? "Crear oferta" : "Crear una oferta"}</span>
      </button>

      <Dialog
        open={open}
        onClose={() => !busy && setOpen(false)}
        title="Crear oferta personalizada"
      >
        <form className="offer-builder-form" onSubmit={submit}>
          <p className="field-hint">
            Selecciona uno o más productos, elige su variante y color, y ajusta
            el precio acordado (hasta el precio publicado).
          </p>

          <div className="offer-items-list">
            {items.map((item, idx) => {
              const product = inventory.find((p) => p.id === item.productId);
              const variants = activeVariants(product);
              const variant = variants.find((v) => v.id === item.variantId);
              const colors = variant
                ? variant.available_colors || []
                : product?.available_colors || [];
              const maxStock = variant
                ? variant.stock
                : product?.stock ?? 999;
              const listPrice = variant
                ? Number(variant.price)
                : Number(product?.price || 0);

              return (
                <div className="offer-item-row" key={item.key}>
                  <div className="offer-item-row-head">
                    <strong>Producto {idx + 1}</strong>
                    {items.length > 1 && (
                      <button
                        type="button"
                        className="text-link danger-text"
                        onClick={() =>
                          setItems((list) =>
                            list.filter((row) => row.key !== item.key),
                          )
                        }
                        disabled={busy}
                      >
                        <Trash2 size={14} /> Quitar
                      </button>
                    )}
                  </div>

                  <label>
                    Producto
                    <select
                      value={item.productId}
                      onChange={(e) =>
                        onSelectProduct(item.key, e.target.value)
                      }
                      disabled={busy}
                      required
                    >
                      {inventory.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  {(variants.length > 0 || colors.length > 0) && (
                    <div className="offer-item-options-grid">
                      {variants.length > 0 && product && (
                        <label>
                          Variante
                          <select
                            value={item.variantId}
                            onChange={(e) =>
                              onSelectVariant(item.key, product, e.target.value)
                            }
                            disabled={busy}
                            required
                          >
                            {variants.map((v) => (
                              <option
                                key={v.id}
                                value={v.id}
                                disabled={v.stock <= 0}
                              >
                                {v.name} · {money(v.price, currency)} (
                                {v.stock} disp.)
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {colors.length > 0 && (
                        <label>
                          Color
                          <select
                            value={item.color}
                            onChange={(e) =>
                              updateItem(item.key, (row) => ({
                                ...row,
                                color: e.target.value,
                              }))
                            }
                            disabled={busy}
                            required
                          >
                            {colors.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  )}

                  <div className="offer-item-options-grid">
                    <label>
                      Cantidad (máx. {maxStock})
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, maxStock)}
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(item.key, (row) => ({
                            ...row,
                            quantity: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        disabled={busy}
                        required
                      />
                    </label>
                    <label>
                      Precio unitario acordado
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={listPrice > 0 ? listPrice : undefined}
                        value={item.unitPrice}
                        onChange={(e) =>
                          updateItem(item.key, (row) => ({
                            ...row,
                            unitPrice: e.target.value,
                          }))
                        }
                        disabled={busy}
                        required
                      />
                      {listPrice > 0 && (
                        <small className="field-hint">
                          Publicado: {money(listPrice, currency)}
                        </small>
                      )}
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="button outlined offer-add-row-btn"
            onClick={addRow}
            disabled={busy || items.length >= 20}
          >
            <Plus size={15} aria-hidden="true" />
            Agregar otro producto
          </button>

          <div className="offer-item-options-grid">
            <label>
              Importe de envío
              <input
                type="number"
                step="0.01"
                min="0"
                value={shipping}
                onChange={(e) => setShipping(e.target.value)}
                disabled={busy}
                required
              />
            </label>
            <label>
              Vigencia (horas)
              <input
                type="number"
                min={1}
                max={168}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                disabled={busy}
                required
              />
            </label>
          </div>

          <label>
            Condiciones de la oferta (opcional)
            <textarea
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Incluye entrega en punto céntrico o descuento por combo."
              disabled={busy}
            />
          </label>

          <div className="offer-total-summary">
            <span>Total de la oferta</span>
            <strong>{money(total, currency)}</strong>
          </div>

          {error && (
            <p className="form-status form-error" role="alert">
              {error}
            </p>
          )}

          <div className="delivery-modal-actions">
            <button
              type="button"
              className="button outlined"
              onClick={() => setOpen(false)}
              disabled={busy}
            >
              Cancelar
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? "Enviando oferta…" : "Enviar oferta al cliente"}
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
