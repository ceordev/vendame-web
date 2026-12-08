"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { useShop } from "./providers";
import { ActionForm } from "./action-form";
export function StoreSafety({
  storeId,
  productId,
  ownerId,
}: {
  storeId: string;
  productId?: string;
  ownerId?: string;
}) {
  const { user, notice } = useShop();
  const router = useRouter();
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!user) return;
    let active = true;
    getSupabase()!
      .rpc("get_store_user_block", { p_store_id: storeId })
      .then(({ data, error }) => {
        if (active && !error) setBlocked(data === true);
      });
    return () => {
      active = false;
    };
  }, [user, storeId]);
  if (user?.id === ownerId) return null;
  if (!user)
    return (
      <Link
        className="text-link"
        href={`/cuenta?next=${encodeURIComponent(productId ? `/producto/${productId}` : `/tienda/${storeId}`)}`}
      >
        Ingresar para reportar o bloquear
      </Link>
    );
  return (
    <div className="store-safety">
      <ActionForm
        title="Reportar un problema"
        fields={[
          {
            name: "category",
            label: "Motivo",
            type: "select",
            options: [
              ["missing_price", "Precio ausente o poco claro"],
              ["price_changed", "El precio cambió al comprar"],
              ["misleading_listing", "Información engañosa"],
              ["inappropriate_content", "Contenido inapropiado"],
              ["refund_not_received", "No recibí mi reembolso"],
              ["other", "Otro problema"],
            ],
          },
          {
            name: "description",
            label: "Describe el problema",
            type: "textarea",
            required: true,
          },
        ]}
        onSubmit={async (form) => {
          const { data, error } = await getSupabase()!.rpc(
            "submit_store_problem_report",
            {
              p_store_id: storeId,
              p_category: String(form.get("category")),
              p_description: String(form.get("description")),
              p_product_id: productId || null,
              p_request_id: null,
              p_order_id: null,
            },
          );
          if (error) throw new Error("No se pudo registrar el reporte.");
          notice(`Reporte registrado. Referencia: ${data}`);
        }}
      />
      <ActionForm
        title={blocked ? "Desbloquear tienda" : "Bloquear tienda"}
        description="El bloqueo impide nuevos mensajes y oculta sus productos para tu cuenta. Los pedidos y reclamos siguen disponibles."
        confirmation={
          blocked
            ? "Quiero desbloquear esta tienda."
            : "Quiero bloquear esta tienda."
        }
        onSubmit={async () => {
          const { error } = await getSupabase()!.rpc("set_store_user_block", {
            p_store_id: storeId,
            p_blocked: !blocked,
          });
          if (error) throw new Error("No se pudo actualizar el bloqueo.");
          setBlocked(!blocked);
          notice(blocked ? "Tienda desbloqueada" : "Tienda bloqueada");
          router.refresh();
        }}
      />
    </div>
  );
}
