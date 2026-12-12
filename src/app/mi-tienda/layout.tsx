import { SellerWorkspace } from "@/components/seller-workspace";
export const metadata = { robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <SellerWorkspace>{children}</SellerWorkspace>;
}
