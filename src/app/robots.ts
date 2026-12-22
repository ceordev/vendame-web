import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/mi-tienda",
          "/mi-tienda/",
          "/cuenta",
          "/cuenta/",
          "/carrito",
          "/compras",
          "/compras/",
          "/ventas",
          "/ventas/",
          "/mensajes",
          "/mensajes/",
          "/favoritos",
          "/movimientos",
          "/pro/herramientas",
          "/pro/suscripcion",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
