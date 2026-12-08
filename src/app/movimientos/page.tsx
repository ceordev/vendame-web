import { CommercialMovements } from "@/components/commercial-movements";
export const metadata = {
  title: "Movimientos comerciales",
  robots: { index: false },
};
export default function Page() {
  return <CommercialMovements />;
}
