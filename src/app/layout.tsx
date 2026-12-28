import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/providers";
import { Header, Footer } from "@/components/chrome";
import { PublicOfferProvider } from "@/components/public-offer-provider";
import { LegalUpdateModal } from "@/components/legal-update-modal";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  SITE_URL,
  buildOrganizationJsonLd,
  buildWebSiteJsonLd,
  safeJsonLd,
} from "@/lib/seo";
import "./globals.css";
export const viewport: Viewport = { themeColor: "#5E17EB" };
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  manifest: "/manifest.webmanifest",
  title: {
    default: "Vendame · Encuentra eso que va contigo",
    template: "%s | Vendame",
  },
  description: DEFAULT_DESCRIPTION,
  keywords: [
    "Vendame",
    "Véndame",
    "marketplace Bolivia",
    "comprar online Bolivia",
    "tiendas verificadas",
    "vender online",
    "emprendimientos Bolivia",
    "catálogo online",
  ],
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "ecommerce",
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "es_BO",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: "Vendame · Encuentra eso que va contigo",
    description: DEFAULT_DESCRIPTION,
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 760,
        alt: "Véndame · Marketplace de tiendas y productos",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Vendame · Encuentra eso que va contigo",
    description: DEFAULT_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
};
const rootJsonLd = [buildOrganizationJsonLd(), buildWebSiteJsonLd()];
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" data-scroll-behavior="smooth">
      <head>
        <link
          rel="preconnect"
          href="https://media.vendame.app"
          crossOrigin="anonymous"
        />
        <link rel="dns-prefetch" href="https://media.vendame.app" />
      </head>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(rootJsonLd) }}
        />
        <Providers>
          <PublicOfferProvider>
            <Header />
            <main id="contenido">{children}</main>
            <Footer />
            <LegalUpdateModal />
          </PublicOfferProvider>
        </Providers>
      </body>
    </html>
  );
}
