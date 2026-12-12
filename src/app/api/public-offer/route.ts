import { publicDatabase } from "@/lib/catalog";
import { safeDownloadUrl, type PublicPlan } from "@/lib/public-offer";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const { data, error } = await publicDatabase()
      .rpc("get_public_storefront_offer")
      .abortSignal(AbortSignal.timeout(10000));
    if (error || !data || !Array.isArray(data.plans)) throw new Error();
    const plans = data.plans
      .filter(
        (plan: PublicPlan) =>
          typeof plan.id === "string" &&
          typeof plan.name === "string" &&
          Number.isFinite(Number(plan.price)) &&
          Number(plan.price) >= 0 &&
          Number.isSafeInteger(Number(plan.product_limit)) &&
          Number(plan.product_limit) > 0 &&
          Number.isSafeInteger(Number(plan.interval_months)) &&
          Number(plan.interval_months) > 0,
      )
      .map((plan: PublicPlan) => ({
        id: plan.id,
        name: plan.name,
        price: Number(plan.price),
        base_price:
          plan.base_price != null && Number.isFinite(Number(plan.base_price))
            ? Number(plan.base_price)
            : null,
        discount_type: plan.discount_type,
        discount_value: Number(plan.discount_value) || 0,
        product_limit: Number(plan.product_limit),
        interval_months: Number(plan.interval_months),
        currency: "BOB",
        can_checkout: plan.can_checkout === true,
        international_price:
          plan.international_price != null &&
          Number.isFinite(Number(plan.international_price)) &&
          Number(plan.international_price) > 0
            ? Number(plan.international_price)
            : null,
      }));
    return Response.json(
      {
        plans,
        downloads: {
          main: { url: safeDownloadUrl(data.downloads?.main?.url) },
          pro: { url: safeDownloadUrl(data.downloads?.pro?.url) },
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      {
        error:
          "No se pudieron consultar los planes y enlaces. Intenta nuevamente.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
