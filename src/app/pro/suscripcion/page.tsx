import { ProSubscription } from "@/components/pro-subscription";
export const metadata = {
  title: "Mi suscripción Vendame Pro",
  robots: { index: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  return <ProSubscription planId={(await searchParams).plan} />;
}
