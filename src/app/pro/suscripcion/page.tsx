import { ProSubscription } from "@/components/pro-subscription";
export const metadata = {
  title: "Mi suscripción Vendame Pro",
  robots: { index: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; billing?: string }>;
}) {
  const params = await searchParams;
  return (
    <ProSubscription
      planId={params.plan}
      initialBilling={params.billing === "annual" ? "annual" : "monthly"}
    />
  );
}
