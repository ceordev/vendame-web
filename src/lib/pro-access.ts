import { getSupabase } from "./supabase";
export type ProAccess = {
  has_active_subscription: boolean;
  in_grace_period?: boolean;
  had_pro_before?: boolean;
  starts_at?: string;
  ends_at?: string;
  grace_ends_at?: string;
  plan_name?: string;
  product_limit?: number;
};
export function proIsActive(access: ProAccess | null) {
  if (!access || access.has_active_subscription !== true || !access.starts_at) {
    return false;
  }
  const now = Date.now();
  if (Date.parse(access.starts_at) > now) return false;
  const effectiveEnd = access.grace_ends_at || access.ends_at;
  return !!effectiveEnd && Date.parse(effectiveEnd) > now;
}
export async function requirePro() {
  const { data, error } = await getSupabase()!.rpc("get_my_seller_pro_access");
  if (error || !proIsActive(data))
    throw new Error(
      "Necesitas una suscripción Pro vigente. Revisa tu membresía.",
    );
  return data as ProAccess;
}
