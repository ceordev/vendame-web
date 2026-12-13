"use client";
import { getSupabase } from "@/lib/supabase";
import { OrderAction } from "./action-form";

export function ResolutionResponse({
  proposalId,
  onUpdated,
}: {
  proposalId: string;
  onUpdated: () => Promise<void>;
}) {
  async function respond(accept: boolean) {
    const { error } = await getSupabase()!.rpc("respond_dispute_resolution", {
      p_proposal_id: proposalId,
      p_accept: accept,
    });
    if (error)
      throw new Error(
        "No se pudo responder. Comprueba si la propuesta sigue pendiente y vuelve a intentarlo.",
      );
    await onUpdated();
  }
  return (
    <div className="resolution-response">
      <OrderAction
        title="Aceptar propuesta"
        confirmation="Leí y acepto las condiciones de esta solución."
        onSubmit={() => respond(true)}
      />
      <OrderAction title="Rechazar propuesta" onSubmit={() => respond(false)} />
    </div>
  );
}
