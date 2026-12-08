"use client";
import { useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { type Dispute, type OrderData } from "@/lib/orders";
import { money } from "@/lib/types";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
import { useShop } from "./providers";
import { ActionForm, type ActionField } from "./action-form";
const resolutionLabels: Record<string, string> = {
  full_refund_no_return: "Reembolso total sin devolución",
  partial_refund: "Reembolso parcial",
  return_full_refund: "Devolución y reembolso total",
  replacement: "Reemplazo",
  other: "Otro acuerdo",
};
const progressLabels: Record<string, string> = {
  agreement_accepted: "Acuerdo aceptado",
  return_shipped: "Devolución en camino",
  return_received: "Devolución recibida",
  refund_sent: "Reembolso registrado",
  replacement_shipped: "Reemplazo en camino",
  fulfillment_reported: "Cumplimiento informado",
  completed: "Acuerdo completado",
};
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
  const [type, setType] = useState("return_full_refund");
  const proposals = dispute.dispute_resolution_proposals || [];
  const accepted = proposals.find((p) => p.status === "accepted");
  const pending = proposals.find((p) => p.status === "pending");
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
      actionLabel = "Registrar acuerdo cumplido";
      reference = true;
      details = true;
    } else if (
      kind === "other" &&
      progress === "fulfillment_reported" &&
      accepted.fulfilled_by !== user?.id
    ) {
      action = "confirm_other_completed";
      actionLabel = "Confirmar acuerdo cumplido";
    }
  }
  const fields: ActionField[] = [];
  if (reference)
    fields.push({
      name: "reference",
      label: details
        ? "Referencia o número de seguimiento"
        : "Referencia del pago o comprobante",
      required: true,
    });
  if (details)
    fields.push({
      name: "details",
      label: "Empresa, fecha e indicaciones",
      type: "textarea",
      required: true,
    });
  if (["confirm_return_received", "mark_refund_sent"].includes(action || ""))
    fields.push({
      name: "restore",
      label: "Reintegrar al stock el producto devuelto",
      type: "checkbox",
    });
  if (action === "register_replacement")
    fields.push({
      name: "unregistered",
      label:
        "El reemplazo se entregará aunque no esté registrado como stock disponible",
      type: "checkbox",
    });
  return (
    <section className="content-card order-section">
      <h2>Reclamo y acuerdo directo</h2>
      <p>{dispute.reason}</p>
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
            <p>Seguimiento de devolución: {accepted.return_tracking}</p>
          )}
          {accepted.replacement_tracking && (
            <p>Seguimiento de reemplazo: {accepted.replacement_tracking}</p>
          )}
          {action && (
            <ActionForm
              title={actionLabel}
              fields={fields}
              confirmation="Confirmo que esta acción ya se realizó y que revisé las condiciones del acuerdo."
              onSubmit={async (form) => {
                const base = { p_proposal_id: accepted.id };
                const ref = String(form.get("reference") || "").trim() || null;
                const detail = String(form.get("details") || "").trim() || null;
                if (action === "register_return")
                  await rpc("register_dispute_return", {
                    ...base,
                    p_reference: ref,
                    p_details: detail,
                  });
                else if (action === "confirm_return_received")
                  await rpc("confirm_dispute_return_received_v2", {
                    ...base,
                    p_restore_stock: form.has("restore"),
                  });
                else if (action === "mark_refund_sent")
                  await rpc("register_dispute_refund", {
                    ...base,
                    p_reference: ref,
                    p_restore_stock: form.has("restore"),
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
          {pending.amount !== null && (
            <p>{money(pending.amount, order.currency)}</p>
          )}
          {pending.proposed_by !== user?.id ? (
            <>
              <ActionForm
                title="Aceptar propuesta"
                confirmation="Leí y acepto las condiciones de esta solución."
                onSubmit={async () =>
                  rpc("respond_dispute_resolution", {
                    p_proposal_id: pending.id,
                    p_accept: true,
                  })
                }
              />
              <ActionForm
                title="Rechazar propuesta"
                onSubmit={async () =>
                  rpc("respond_dispute_resolution", {
                    p_proposal_id: pending.id,
                    p_accept: false,
                  })
                }
              />
            </>
          ) : (
            <p>Esperando la respuesta de la otra parte.</p>
          )}
        </>
      ) : (
        <>
          <label className="form-stack">
            Tipo de solución
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {Object.entries(resolutionLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <ActionForm
            key={type}
            title="Proponer una solución"
            fields={[
              {
                name: "notes",
                label: "Condiciones de la propuesta",
                type: "textarea",
                required: true,
              },
              ...(["replacement", "other"].includes(type)
                ? []
                : [
                    {
                      name: "amount",
                      label: "Monto del reembolso",
                      type: "number" as const,
                      required: true,
                      min: 0.01,
                      max: order.total_amount,
                      value:
                        type === "partial_refund"
                          ? undefined
                          : order.total_amount,
                    },
                  ]),
              {
                name: "payer",
                label: "Quién cubre el envío de devolución",
                type: "select",
                options: [
                  ["to_agree", "Por acordar"],
                  ["buyer", "Comprador"],
                  ["seller", "Vendedor"],
                  ["shared", "Compartido"],
                ],
              },
              ...(type === "replacement"
                ? [
                    {
                      name: "return",
                      label:
                        "El reemplazo requiere devolver el producto original",
                      type: "checkbox" as const,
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
                p_return_shipping_payer: String(form.get("payer")),
                p_replacement_requires_return: form.has("return"),
                p_notes: String(form.get("notes")),
              })
            }
          />
        </>
      )}
      <ActionForm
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
          if (files.length > 4)
            throw new Error("Selecciona hasta 4 fotografías por envío.");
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
