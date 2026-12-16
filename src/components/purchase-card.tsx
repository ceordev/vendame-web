"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { money } from "@/lib/types";
import { first } from "@/lib/orders";
import { OrderAction as ActionForm, type ActionField } from "./action-form";
type RequestItem = {
  id: string;
  product_title_snapshot: string;
  variant_name_snapshot?: string;
  variant_color_snapshot?: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
};
export type PurchaseRequest = {
  id: string;
  currency_code: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  shipping_amount: number;
  subtotal: number;
  total_amount: number;
  terms_version: number;
  buyer_accepted_version: number | null;
  status: string;
  order_id?: string;
  delivery_method: string;
  local_delivery_mode: string;
  delivery_notes?: string;
  products: { title: string };
  direct_purchase_request_items: RequestItem[];
};
export type CustomOffer = {
  id: string;
  currency_code: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  shipping_amount: number;
  total_amount: number;
  note: string;
  status: string;
  expires_at: string;
  accepted_order_id?: string;
  products: { title: string };
  custom_offer_items?: RequestItem[];
};
export function PurchaseCard({
  request: r,
  seller,
  onUpdated,
}: {
  request: PurchaseRequest;
  seller: boolean;
  onUpdated: () => Promise<void>;
}) {
  const workspace = usePathname().startsWith("/mi-tienda");
  const active = !["approved", "cancelled"].includes(r.status);
  const accepted = r.buyer_accepted_version === r.terms_version;
  async function rpc(name: string, params: Record<string, unknown>) {
    const { error } = await getSupabase()!.rpc(name, params);
    if (error)
      throw new Error(
        "No se pudo actualizar la solicitud. Revisa el stock y el estado del acuerdo.",
      );
    await onUpdated();
  }
  const items = r.direct_purchase_request_items || [];
  const fields: ActionField[] = items.length
    ? items.flatMap((item) => [
        {
          name: `quantity-${item.id}`,
          label: `Cantidad · ${item.product_title_snapshot}`,
          type: "number" as const,
          value: item.quantity,
          required: true,
          min: 1,
          max: 999,
        },
        {
          name: `price-${item.id}`,
          label: "Precio unitario acordado",
          type: "number" as const,
          value: item.unit_price,
          required: true,
          min: 0.01,
        },
      ])
    : [
        {
          name: "quantity",
          label: "Cantidad",
          type: "number",
          value: r.quantity,
          required: true,
          min: 1,
          max: 999,
        },
        {
          name: "price",
          label: "Precio unitario acordado",
          type: "number",
          value: r.unit_price,
          required: true,
          min: 0.01,
        },
      ];
  fields.push(
    {
      name: "shipping",
      label: "Importe de envío",
      type: "number",
      value: r.shipping_amount,
      required: true,
      min: 0,
    },
    {
      name: "delivery",
      label: "Modalidad de entrega",
      type: "select",
      value: r.delivery_method,
      options: [
        ["carrier", "Envío nacional"],
        ["local_delivery", "Entrega o recojo local"],
        ["pickup", "Encuentro en persona"],
      ],
    },
    {
      name: "local",
      label: "Modalidad local (si corresponde)",
      type: "select",
      value: r.local_delivery_mode || "home_delivery",
      options: [
        ["home_delivery", "Entrega a domicilio"],
        ["store_pickup", "Recojo en tienda"],
      ],
    },
    {
      name: "notes",
      label: "Dirección, ciudad e indicaciones de entrega",
      type: "textarea",
      value: r.delivery_notes,
    },
  );
  return (
    <section className="purchase-card">
      <span
        className={`chat-status ${r.status === "approved" ? "success" : r.status === "cancelled" ? "muted" : "pending"}`}
      >
        {(
          {
            pending_buyer: "Pendiente del comprador",
            pending_seller: "Pendiente del vendedor",
            buyer_accepted: "Condiciones aceptadas",
            approved: "Pago confirmado",
            cancelled: "Cancelada",
          } as Record<string, string>
        )[r.status] || "Solicitud en revisión"}
      </span>
      <span className="eyebrow">
        SOLICITUD DE COMPRA · VERSIÓN {r.terms_version}
      </span>
      <h3>
        {items.length > 1
          ? "Compra de varios productos"
          : first(r.products)?.title || "Solicitud de producto"}
      </h3>
      {items.length ? (
        items.map((item) => (
          <div className="request-line" key={item.id}>
            <span>
              {item.product_title_snapshot}
              {item.variant_name_snapshot
                ? ` · ${item.variant_name_snapshot}`
                : ""}
              {item.variant_color_snapshot
                ? ` · ${item.variant_color_snapshot}`
                : ""}{" "}
              × {item.quantity}
            </span>
            <strong>{money(item.subtotal, r.currency_code)}</strong>
          </div>
        ))
      ) : (
        <p>
          {r.quantity} unidades · {money(r.unit_price, r.currency_code)} cada
          una
        </p>
      )}
      <p>Envío: {money(r.shipping_amount, r.currency_code)}</p>
      <p>
        {r.delivery_method === "carrier"
          ? "Envío nacional"
          : r.delivery_method === "pickup"
            ? "Encuentro en persona"
            : r.local_delivery_mode === "store_pickup"
              ? "Recojo en tienda"
              : "Entrega local"}
      </p>
      {r.delivery_notes && <p>{r.delivery_notes}</p>}
      <strong className="request-total">
        Total acordado: {money(r.total_amount, r.currency_code)}
      </strong>
      {r.terms_version > 1 && (
        <p className="field-hint">
          La tienda modificó las condiciones originales. Revisa esta versión
          antes de aceptarla.
        </p>
      )}
      {r.order_id ? (
        <Link
          className="button outlined"
          href={`${seller ? (workspace ? "/mi-tienda/ventas" : "/ventas") : "/compras"}/${r.order_id}`}
        >
          Ver pedido confirmado
        </Link>
      ) : r.status === "cancelled" ? (
        <p>Solicitud cancelada</p>
      ) : (
        <>
          <p className="field-hint">
            {accepted
              ? "El comprador aceptó esta versión del acuerdo."
              : "Las condiciones necesitan la aceptación del comprador."}{" "}
            El pago se coordina directamente con la tienda.
          </p>
          {!seller && active && !accepted && (
            <ActionForm
              title="Aceptar condiciones de compra"
              confirmation="Revisé los productos, el precio total y la entrega de esta versión y acepto el acuerdo."
              onSubmit={async () =>
                rpc("accept_direct_purchase_terms", { p_request_id: r.id })
              }
            />
          )}
          {!seller && active && accepted && (
            <p className="chat-next-step">
              Esperando que la tienda confirme el pago directo para crear el
              pedido.
            </p>
          )}
          {seller && active && !accepted && (
            <p className="chat-next-step">
              El comprador debe aceptar esta versión antes de confirmar el pago.
            </p>
          )}
          {seller && active && (
            <>
              <ActionForm
                title="Ajustar condiciones"
                description="Cualquier cambio requiere que el comprador vuelva a aceptar las condiciones."
                fields={fields}
                onSubmit={async (form) => {
                  const common = {
                    p_request_id: r.id,
                    p_shipping_amount: Number(form.get("shipping")),
                    p_delivery_method: String(form.get("delivery")),
                    p_local_delivery_mode: String(form.get("local")),
                    p_delivery_notes:
                      String(form.get("notes") || "").trim() || null,
                  };
                  if (items.length)
                    await rpc("update_multi_purchase_request_v3", {
                      ...common,
                      p_items: items.map((item) => ({
                        id: item.id,
                        quantity: Number(form.get(`quantity-${item.id}`)),
                        unit_price: Number(form.get(`price-${item.id}`)),
                      })),
                    });
                  else
                    await rpc("update_direct_purchase_request_v3", {
                      ...common,
                      p_quantity: Number(form.get("quantity")),
                      p_unit_price: Number(form.get("price")),
                    });
                }}
              />
              {accepted &&
                ["pending_seller", "buyer_accepted"].includes(r.status) && (
                  <ActionForm
                    title="Confirmar pago recibido y crear pedido"
                    description="Esta confirmación crea el pedido y descuenta el inventario. No envía ni recibe dinero mediante Vendame."
                    confirmation="Verifiqué que recibí el pago directo del comprador y confirmo el acuerdo."
                    onSubmit={async () =>
                      rpc("confirm_direct_purchase_payment_v2", {
                        p_request_id: r.id,
                      })
                    }
                  />
                )}
            </>
          )}
        </>
      )}
    </section>
  );
}
export function OfferCard({
  offer,
  seller,
  onUpdated,
}: {
  offer: CustomOffer;
  seller: boolean;
  onUpdated: () => Promise<void>;
}) {
  const workspace = usePathname().startsWith("/mi-tienda");
  async function rpc(name: string, params: Record<string, unknown>) {
    const { error } = await getSupabase()!.rpc(name, params);
    if (error)
      throw new Error(
        "La oferta no está disponible o sus condiciones cambiaron.",
      );
    await onUpdated();
  }
  const expired = new Date(offer.expires_at).getTime() < Date.now();
  const pending = offer.status === "pending" && !expired;
  return (
    <section className="purchase-card">
      <span
        className={`chat-status ${offer.status === "accepted" ? "success" : pending ? "pending" : "muted"}`}
      >
        {pending
          ? "Pendiente de respuesta"
          : offer.status === "accepted"
            ? "Aceptada"
            : offer.status === "expired" ||
                (expired && offer.status === "pending")
              ? "Vencida"
              : offer.status === "cancelled"
                ? "Cancelada"
                : "Rechazada"}
      </span>
      <span className="eyebrow">OFERTA DEL VENDEDOR</span>
      {offer.custom_offer_items && offer.custom_offer_items.length > 0 ? (
        <>
          <h3>
            {offer.custom_offer_items.length === 1
              ? offer.custom_offer_items[0].product_title_snapshot
              : `Combo de ${offer.custom_offer_items.length} productos`}
          </h3>
          <ul className="offer-card-items">
            {offer.custom_offer_items.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{item.product_title_snapshot}</strong>
                  {[item.variant_name_snapshot, item.variant_color_snapshot]
                    .filter(Boolean)
                    .join(" · ") && (
                    <small>
                      {" "}
                      ·{" "}
                      {[item.variant_name_snapshot, item.variant_color_snapshot]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  )}
                </span>
                <span>
                  {item.quantity} × {money(item.unit_price, offer.currency_code)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <h3>{first(offer.products)?.title || "Oferta de producto"}</h3>
          <p>
            {offer.quantity} unidades ·{" "}
            {money(offer.unit_price, offer.currency_code)}
          </p>
        </>
      )}
      <p>Entrega: {money(offer.shipping_amount, offer.currency_code)}</p>
      <strong>Total: {money(offer.total_amount, offer.currency_code)}</strong>
      <p>{offer.note}</p>
      <p className="field-hint">
        {expired && offer.status === "pending"
          ? "Oferta vencida"
          : (
              {
                pending: "Pendiente de respuesta",
                accepted: "Oferta aceptada",
                declined: "Oferta rechazada",
                rejected: "Oferta rechazada",
                cancelled: "Oferta cancelada",
                expired: "Oferta vencida",
              } as Record<string, string>
            )[offer.status] || offer.status}{" "}
        · Vence {new Date(offer.expires_at).toLocaleString("es-BO")}
      </p>
      {pending && !seller && (
        <>
          <ActionForm
            title="Aceptar oferta"
            confirmation="Revisé y acepto las condiciones. Coordinaré el pago directo con el vendedor."
            onSubmit={async () =>
              rpc("accept_direct_custom_offer", { p_offer_id: offer.id })
            }
          />
          <ActionForm
            title="Rechazar oferta"
            onSubmit={async () =>
              rpc("update_custom_offer_status", {
                p_offer_id: offer.id,
                p_status: "declined",
              })
            }
          />
        </>
      )}
      {pending && seller && (
        <ActionForm
          title="Cancelar oferta"
          onSubmit={async () =>
            rpc("update_custom_offer_status", {
              p_offer_id: offer.id,
              p_status: "cancelled",
            })
          }
        />
      )}{" "}
      {offer.accepted_order_id && (
        <Link
          className="text-link"
          href={`${seller ? (workspace ? "/mi-tienda/ventas" : "/ventas") : "/compras"}/${offer.accepted_order_id}`}
        >
          Ver pedido
        </Link>
      )}
    </section>
  );
}
