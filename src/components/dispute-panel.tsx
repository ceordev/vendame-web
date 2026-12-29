"use client";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import {
  first,
  type Dispute,
  type OrderData,
  type Resolution,
} from "@/lib/orders";
import { money } from "@/lib/types";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
import { useShop } from "./providers";
import { OrderAction, type ActionField } from "./action-form";
import { ChoiceGroup } from "./choice-group";
import { ProtectedImage } from "./protected-image";
import { resolutionLabels, progressLabels } from "@/lib/order-events";
import { formatDisputeReason } from "@/lib/disputes";
import { ResolutionResponse } from "./resolution-response";
function ReturnTerms({ proposal }: { proposal: Resolution }) {
  const returnRequired =
    proposal.resolution_type === "return_full_refund" ||
    (proposal.resolution_type === "replacement" &&
      proposal.replacement_requires_return);
  const payer =
    (
      {
        buyer: "Comprador",
        seller: "Vendedor",
        shared: "Compartido",
        to_agree: "Por acordar",
      } as Record<string, string>
    )[proposal.return_shipping_payer || ""] || "Por acordar";
  return (
    <>
      {proposal.resolution_type === "replacement" && (
        <p>
          Devolución del producto original:{" "}
          {returnRequired ? "Requerida" : "No requerida"}.
        </p>
      )}
      {returnRequired && <p>Envío de devolución a cargo de: {payer}.</p>}
    </>
  );
}
export function DisputePanel({
  dispute,
  order,
  buyer,
  onUpdated,
}: {
  dispute: Dispute;
  order: OrderData;
  buyer: boolean;
  onUpdated: () => Promise<void>;
}) {
  const { user, notice } = useShop();
  const [type, setType] = useState("full_refund_no_return");
  const [requiresReturn, setRequiresReturn] = useState(false);
  const proposals = dispute.dispute_resolution_proposals || [];
  const accepted = proposals.find((p) => p.status === "accepted");
  const pending = proposals.find((p) => p.status === "pending");
  const closed = !["chat_resolution", "escalated"].includes(dispute.status);
  const affected =
    dispute.dispute_items?.map((item) => item.order_item_id) || [];
  const scopeSummary = affected.length ? (
    <div>
      <h3>Productos del reclamo</h3>
      <ul>
        {order.order_items
          .filter((item) => affected.includes(item.id))
          .map((item) => (
            <li key={item.id}>
              {first(item.products)?.title || "Producto del pedido"}
              {item.variant_name_snapshot
                ? ` · ${item.variant_name_snapshot}`
                : ""}{" "}
              · Cantidad: {item.quantity}
            </li>
          ))}
      </ul>
    </div>
  ) : (
    <p>Alcance del reclamo: todo el pedido.</p>
  );
  const [evidence, setEvidence] = useState<{ id: string; image_url: string }[]>(
    [],
  );
  const [evidenceError, setEvidenceError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getSupabase()!
      .from("dispute_evidence")
      .select("id,image_url")
      .eq("dispute_id", dispute.id)
      .order("created_at")
      .then(({ data, error }) => {
        if (!cancelled) {
          setEvidenceError(!!error);
          setEvidence(data || []);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dispute]);
  const gallery = (
    <>
      {evidenceError && (
        <p role="alert">No se pudieron cargar las evidencias.</p>
      )}
      {!!evidence.length && (
        <div className="proof-gallery" aria-label="Evidencias del reclamo">
          {evidence.map((image) => (
            <ProtectedImage
              key={image.id}
              url={image.image_url}
              alt="Evidencia del reclamo"
            />
          ))}
        </div>
      )}
    </>
  );
  async function rpc(name: string, params: Record<string, unknown>) {
    const { error } = await getSupabase()!.rpc(name, params);
    if (error)
      throw new Error(
        "No se pudo actualizar el acuerdo. Comprueba su estado y los datos ingresados.",
      );
    notice("Reclamo actualizado");
    await onUpdated();
  }
  let action: string | undefined;
  let actionLabel = "";
  let reference = false;
  let details = false;
  if (accepted) {
    const progress = accepted.progress_status || "agreement_accepted";
    const kind = accepted.resolution_type;
    const needsReturn =
      kind === "return_full_refund" ||
      (kind === "replacement" && accepted.replacement_requires_return);
    if (needsReturn && progress === "agreement_accepted" && buyer) {
      action = "register_return";
      actionLabel = "Registrar devolución";
      reference = true;
      details = true;
    } else if (needsReturn && progress === "return_shipped" && !buyer) {
      action = "confirm_return_received";
      actionLabel = "Confirmar producto devuelto recibido";
    } else if (
      kind === "replacement" &&
      ((needsReturn && progress === "return_received") ||
        (!needsReturn && progress === "agreement_accepted")) &&
      !buyer
    ) {
      action = "register_replacement";
      actionLabel = "Registrar envío del reemplazo";
      reference = true;
      details = true;
    } else if (
      kind === "replacement" &&
      progress === "replacement_shipped" &&
      buyer
    ) {
      action = "confirm_replacement_received";
      actionLabel = "Confirmar reemplazo recibido";
    } else if (
      [
        "full_refund_no_return",
        "partial_refund",
        "return_full_refund",
      ].includes(kind) &&
      ((kind === "return_full_refund" && progress === "return_received") ||
        (kind !== "return_full_refund" && progress === "agreement_accepted")) &&
      !buyer
    ) {
      action = "mark_refund_sent";
      actionLabel = "Registrar reembolso enviado";
      reference = true;
    } else if (
      [
        "full_refund_no_return",
        "partial_refund",
        "return_full_refund",
      ].includes(kind) &&
      progress === "refund_sent" &&
      buyer
    ) {
      action = "confirm_refund_received";
      actionLabel = "Confirmar dinero recibido";
    } else if (kind === "other" && progress === "agreement_accepted") {
      action = "report_other_fulfilled";
      actionLabel = "Se llegó a un acuerdo y estoy conforme";
    } else if (
      kind === "other" &&
      progress === "fulfillment_reported" &&
      accepted.fulfilled_by !== user?.id
    ) {
      action = "confirm_other_completed";
      actionLabel = "Confirmar conformidad y cerrar reclamo";
    }
  }
  const fields: ActionField[] = [];
  if (action === "report_other_fulfilled")
    fields.push({
      name: "details",
      label: "Nota de conformidad (opcional)",
      type: "textarea",
      help: "Opcional: deja una breve constancia o referencia de cómo se resolvió el acuerdo.",
    });
  if (reference)
    fields.push({
      name: "reference",
      label: details
        ? "Referencia o número de seguimiento"
        : "Referencia del pago o comprobante",
      required: true,
      minLength: 3,
    });
  if (details)
    fields.push({
      name: "details",
      label: "Empresa, fecha e indicaciones",
      type: "textarea",
      required: true,
    });
  if (
    action === "confirm_return_received" ||
    (action === "mark_refund_sent" &&
      accepted?.resolution_type === "full_refund_no_return")
  )
    fields.push({
      name: "restore",
      label: "Reintegrar al inventario los productos afectados",
      type: "select",
      required: true,
      value: "",
      options: [
        ["", "Selecciona una opción"],
        ["yes", "Sí, recuperé las unidades y pueden volver a venderse"],
        ["no", "No reintegrar las unidades al inventario"],
      ],
    });
  if (action === "register_replacement")
    fields.push({
      name: "unregistered",
      label:
        "El reemplazo se entregará aunque no esté registrado como stock disponible",
      type: "checkbox",
    });
  if (closed)
    return (
      <details className="content-card order-section order-collapsible">
        <summary className="order-collapsible-summary">
          <div className="order-collapsible-title-group">
            <h2>Reclamo cerrado</h2>
            <span className="order-status-pill is-resolved">Resuelto</span>
          </div>
          <ChevronDown
            size={18}
            className="order-collapsible-chevron"
            aria-hidden="true"
          />
        </summary>
        <div className="order-collapsible-body">
          <p>{formatDisputeReason(dispute.reason)}</p>
          {scopeSummary}
          {accepted && (
            <div className="closed-dispute-resolution-box">
              <h3>{resolutionLabels[accepted.resolution_type]}</h3>
              {accepted.notes && <p>{accepted.notes}</p>}
              <ReturnTerms proposal={accepted} />
              <span className="closed-dispute-progress-tag">
                {progressLabels[accepted.progress_status] ||
                  accepted.progress_status}
              </span>
            </div>
          )}
          {gallery}
        </div>
      </details>
    );
  return (
    <section className="content-card order-section">
      <h2>Reclamo y acuerdo directo</h2>
      <p>{formatDisputeReason(dispute.reason)}</p>
      {scopeSummary}
      {gallery}
      <p className="field-hint">
        Vendame registra los acuerdos. Las partes coordinan y comprueban
        devoluciones, reemplazos y pagos directamente.
      </p>
      {accepted ? (
        <>
          <h3>
            {resolutionLabels[accepted.resolution_type] ||
              accepted.resolution_type}
          </h3>
          <p>{accepted.notes}</p>
          <ReturnTerms proposal={accepted} />
          {accepted.amount !== null && (
            <p>Monto acordado: {money(accepted.amount, order.currency)}</p>
          )}
          <p className="form-status">
            {progressLabels[accepted.progress_status] ||
              accepted.progress_status}
          </p>
          {accepted.refund_reference && (
            <p>Referencia de reembolso: {accepted.refund_reference}</p>
          )}
          {accepted.return_tracking && (
            <p>
              Seguimiento de devolución:{" "}
              {[accepted.return_carrier, accepted.return_tracking]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {accepted.replacement_tracking && (
            <p>
              Seguimiento de reemplazo:{" "}
              {[accepted.replacement_carrier, accepted.replacement_tracking]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {!action &&
            accepted.resolution_type === "other" &&
            accepted.progress_status === "fulfillment_reported" &&
            accepted.fulfilled_by === user?.id && (
              <p className="field-hint" role="status">
                Ya registraste tu conformidad. Falta que la otra parte confirme
                el acuerdo para cerrar el reclamo definitivamente.
              </p>
            )}
          {action && (
            <OrderAction
              title={actionLabel}
              fields={fields}
              confirmation={
                action === "report_other_fulfilled" ||
                action === "confirm_other_completed"
                  ? "Confirmo que se cumplió el acuerdo y estoy conforme con la solución."
                  : "Confirmo que esta acción ya se realizó y que revisé las condiciones del acuerdo."
              }
              onSubmit={async (form) => {
                const base = { p_proposal_id: accepted.id };
                const ref = String(form.get("reference") || "").trim() || null;
                const detail = String(form.get("details") || "").trim() || null;
                const restore = form.has("restore")
                  ? form.get("restore") === "yes"
                  : null;
                if (action === "register_return")
                  await rpc("register_dispute_return", {
                    ...base,
                    p_reference: ref,
                    p_details: detail,
                  });
                else if (action === "confirm_return_received")
                  await rpc("confirm_dispute_return_received_v2", {
                    ...base,
                    p_restore_stock: restore,
                  });
                else if (action === "mark_refund_sent")
                  await rpc("register_dispute_refund", {
                    ...base,
                    p_reference: ref,
                    p_restore_stock: restore,
                  });
                else if (action === "register_replacement")
                  await rpc("register_dispute_replacement_v2", {
                    ...base,
                    p_reference: ref,
                    p_details: detail,
                    p_allow_unregistered_stock: form.has("unregistered"),
                  });
                else if (
                  [
                    "confirm_replacement_received",
                    "report_other_fulfilled",
                    "confirm_other_completed",
                  ].includes(action!)
                )
                  await rpc("advance_non_refund_dispute_resolution", {
                    ...base,
                    p_action: action,
                    p_reference: ref,
                    p_details: detail,
                  });
                else
                  await rpc("advance_dispute_resolution", {
                    ...base,
                    p_action: action,
                    p_reference: ref,
                    p_details: detail,
                  });
              }}
            />
          )}
        </>
      ) : pending ? (
        <>
          <h3>
            Propuesta pendiente:{" "}
            {resolutionLabels[pending.resolution_type] ||
              pending.resolution_type}
          </h3>
          <p>{pending.notes}</p>
          <ReturnTerms proposal={pending} />
          {pending.amount !== null && (
            <p>{money(pending.amount, order.currency)}</p>
          )}
          {pending.proposed_by !== user?.id ? (
            <ResolutionResponse proposalId={pending.id} onUpdated={onUpdated} />
          ) : (
            <p>Esperando la respuesta de la otra parte.</p>
          )}
        </>
      ) : (
        <>
          {["full_refund_no_return", "return_full_refund"].includes(type) && (
            <p>Reembolso total: {money(order.total_amount, order.currency)}</p>
          )}
          <ChoiceGroup
            name="resolution-type"
            label="Tipo de solución"
            options={Object.entries(resolutionLabels)}
            value={type}
            onChange={(value) => {
              setType(value);
              setRequiresReturn(false);
            }}
          />
          <OrderAction
            key={type}
            title="Proponer una solución"
            fields={[
              {
                name: "notes",
                label: "Condiciones de la propuesta",
                type: "textarea",
                required: true,
              },
              ...(type === "partial_refund"
                ? [
                    {
                      name: "amount",
                      label: "Monto del reembolso",
                      type: "number" as const,
                      required: true,
                      min: 0.01,
                      max: order.total_amount,
                    },
                  ]
                : []),
              ...(type === "return_full_refund" ||
              (type === "replacement" && requiresReturn)
                ? [
                    {
                      name: "payer",
                      label: "Quién cubre el envío de devolución",
                      type: "select" as const,
                      options: [
                        ["to_agree", "Por acordar"],
                        ["buyer", "Comprador"],
                        ["seller", "Vendedor"],
                        ["shared", "Compartido"],
                      ] as [string, string][],
                    },
                  ]
                : []),
              ...(type === "replacement"
                ? [
                    {
                      name: "return",
                      label:
                        "El reemplazo requiere devolver el producto original",
                      type: "checkbox" as const,
                      onChange: (value: string) => setRequiresReturn(!!value),
                    },
                  ]
                : []),
            ]}
            onSubmit={async (form) =>
              rpc("propose_dispute_resolution_v2", {
                p_dispute_id: dispute.id,
                p_resolution_type: type,
                p_amount: form.has("amount")
                  ? Number(form.get("amount"))
                  : null,
                p_return_shipping_payer: form.has("payer")
                  ? String(form.get("payer"))
                  : null,
                p_replacement_requires_return: form.has("return"),
                p_notes: String(form.get("notes")),
              })
            }
          />
        </>
      )}
      <OrderAction
        title="Añadir evidencia al reclamo"
        fields={[
          {
            name: "images",
            label: "Fotografías",
            type: "file",
            required: true,
            multiple: true,
          },
        ]}
        onSubmit={async (form) => {
          const files = (form.getAll("images") as File[]).filter((f) => f.size);
          if (files.length > 5)
            throw new Error("Selecciona hasta 5 fotografías por envío.");
          const images: UploadedImage[] = [];
          try {
            for (const file of files)
              images.push(await uploadImage(file, "claims", order.id));
            const { error } = await getSupabase()!
              .from("dispute_evidence")
              .insert(
                images.map((image) => ({
                  dispute_id: dispute.id,
                  uploaded_by: user!.id,
                  image_url: image.url,
                })),
              );
            if (error) throw error;
            notice("Evidencia añadida");
            await onUpdated();
          } catch {
            await Promise.allSettled(
              images.map((image) => deleteImage(image, "claims")),
            );
            throw new Error("No se pudieron guardar las evidencias.");
          }
        }}
      />
    </section>
  );
}
