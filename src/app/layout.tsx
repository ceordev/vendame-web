import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/providers";
import { Header, Footer } from "@/components/chrome";
import "./globals.css";
export const viewport: Viewport = { themeColor: "#5E17EB" };
export const metadata: Metadata = {
  applicationName: "Véndame",
  manifest: "/manifest.webmanifest",
  title: {
    default: "Vendame · Encuentra eso que va contigo",
    template: "%s | Vendame",
  },
  description:
    "Descubre productos, conoce tiendas y conecta con quienes venden. Tu próxima gran compra empieza en Vendame.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body>
        <Providers>
          <Header />
          <main id="contenido">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
