import { unstable_cache } from "next/cache";
import { publicDatabase } from "@/lib/catalog";
import { safeDownloadUrl, type PublicPlan } from "@/lib/public-offer";

const fetchCachedPublicOffer = unstable_cache(
  async () => {
    const { data, error } = await publicDatabase()
      .rpc("get_public_storefront_offer")
      .abortSignal(AbortSignal.timeout(10000));
    if (error || !data || !Array.isArray(data.plans)) {
      throw new Error("PUBLIC_OFFER_UNAVAILABLE");
    }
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
      .map((plan: PublicPlan) => {
        const numOrNull = (val: unknown) =>
          val != null && Number.isFinite(Number(val)) && Number(val) > 0
            ? Number(val)
            : null;
        return {
          id: plan.id,
          name: plan.name,
          description:
            typeof plan.description === "string" ? plan.description : "",
          price: Number(plan.price),
          base_price:
            plan.base_price != null && Number.isFinite(Number(plan.base_price))
              ? Number(plan.base_price)
              : null,
          discount_type: plan.discount_type,
          discount_value: Number(plan.discount_value) || 0,
          product_limit: Number(plan.product_limit),
          variant_limit: Number(plan.variant_limit) || 4,
          image_limit: Number(plan.image_limit) || 5,
          interval_months: Number(plan.interval_months),
          currency: "BOB",
          can_checkout: plan.can_checkout === true,
          international_price: numOrNull(plan.international_price),
          international_base_price: numOrNull(plan.international_base_price),
          promo_label:
            typeof plan.promo_label === "string" && plan.promo_label.trim()
              ? plan.promo_label.trim()
              : null,
          promo_duration_months:
            plan.promo_duration_months != null &&
            Number.isSafeInteger(Number(plan.promo_duration_months)) &&
            Number(plan.promo_duration_months) > 0
              ? Number(plan.promo_duration_months)
              : null,
          annual_enabled: plan.annual_enabled !== false,
          annual_price: numOrNull(plan.annual_price),
          annual_base_price: numOrNull(plan.annual_base_price),
          annual_international_price: numOrNull(
            plan.annual_international_price,
          ),
          annual_international_base_price: numOrNull(
            plan.annual_international_base_price,
          ),
        };
      });
    return {
      plans,
      free_limits: {
        product_limit: Number(data.free_limits?.product_limit) || 6,
        variant_limit: Number(data.free_limits?.variant_limit) || 2,
        image_limit: Number(data.free_limits?.image_limit) || 3,
      },
      downloads: {
        main: { url: safeDownloadUrl(data.downloads?.main?.url) },
        pro: { url: safeDownloadUrl(data.downloads?.pro?.url) },
      },
    };
  },
  ["vendame-public-offer-v1"],
  { revalidate: 180 },
);

export async function GET() {
  try {
    const payload = await fetchCachedPublicOffer();
    return Response.json(payload, {
      headers: {
        "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
      },
    });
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
