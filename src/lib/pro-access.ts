import { getSupabase } from "./supabase";
export type ProAccess = {
  has_active_subscription: boolean;
  starts_at?: string;
  ends_at?: string;
  plan_name?: string;
  product_limit?: number;
};
export function proIsActive(access: ProAccess | null) {
  return (
    access?.has_active_subscription === true &&
    !!access.starts_at &&
    !!access.ends_at &&
    Date.parse(access.starts_at) <= Date.now() &&
    Date.parse(access.ends_at) > Date.now()
  );
}
export async function requirePro() {
  const { data, error } = await getSupabase()!.rpc("get_my_seller_pro_access");
  if (error || !proIsActive(data))
    throw new Error(
      "Necesitas una suscripción Pro vigente. Revisa tu membresía.",
    );
  return data as ProAccess;
}
