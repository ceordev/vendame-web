import type { Metadata } from "next";
import Link from "next/link";
import { buildFaqJsonLd, safeJsonLd } from "@/lib/seo";
export const metadata: Metadata = {
  title: "Centro de ayuda",
  description:
    "Preguntas frecuentes sobre cómo comprar, vender, gestionar pedidos, devoluciones y cuentas en Véndame.",
  alternates: { canonical: "/ayuda" },
  openGraph: {
    title: "Centro de ayuda | Vendame",
    description:
      "Respuestas a las preguntas más frecuentes sobre compras, ventas, pagos y cuentas en Véndame.",
    url: "/ayuda",
  },
};
const faqs: ReadonlyArray<readonly [string, string]> = [
  [
    "¿Puedo usar mi cuenta de la app?",
    "Sí. Ingresa con el mismo correo y contraseña de Vendame. Si acabas de registrarte, puede ser necesario confirmar tu correo.",
  ],
  [
    "¿Cómo compro un producto?",
    "Abre el producto, selecciona variante, color y cantidad si corresponde. Añádelo al carrito y envía una solicitud por chat. Acuerda el precio, el pago y la entrega con el vendedor.",
  ],
  [
    "¿Por qué mi carrito tiene productos de una sola tienda?",
    "Cada solicitud se dirige a una tienda. Completa tu solicitud o vacía el carrito antes de agregar productos de otro vendedor.",
  ],
  [
    "¿Vendame recibe el dinero de la compra?",
    "No. El pago es directo al vendedor. Verifica siempre el nombre del titular del método de pago antes de transferir.",
  ],
  [
    "¿Cómo publico mis productos?",
    "Abre Mi tienda, completa los datos de tu negocio y los documentos que correspondan. Después añade tus productos con fotos, variantes, precio y stock. Las publicaciones se revisan antes de aparecer en el catálogo compartido de web y apps.",
  ],
  [
    "¿Dónde gestiono una devolución o un reclamo?",
    "Abre el detalle de tu pedido desde Mis compras o Mis ventas. Allí puedes abrir un reclamo, proponer una solución y registrar la devolución, reembolso o reemplazo que hayan acordado. Vendame no actúa como intermediario del dinero.",
  ],
  [
    "¿Por qué no veo productos en una categoría?",
    "Las tiendas son libres de publicar sus productos en su propio espacio; en la tienda general destacamos las publicaciones reales mejor puntuadas. Si no hay resultados, prueba otros filtros o vuelve más adelante. No se sustituyen publicaciones con productos de ejemplo.",
  ],
  [
    "¿Cómo recupero mi contraseña?",
    "Desde Ingresar, elige Olvidé mi contraseña. Escribe tu correo, ingresa el código de 6 a 8 dígitos que recibas y crea una contraseña nueva con al menos 8 caracteres, letras y números. Después vuelve a ingresar. Puedes solicitar otro código tras la espera indicada.",
  ],
  [
    "¿Dónde ingreso el código para confirmar mi cuenta?",
    "Después del registro verás la pantalla de verificación. También puedes abrir Verificar mi correo desde Ingresar. Usa el código del último correo; si venció, solicita uno nuevo.",
  ],
];
export default function Page() {
  return (
    <div className="container page-shell text-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(buildFaqJsonLd(faqs)),
        }}
      />
      <span className="eyebrow muted">ESTAMOS PARA ORIENTARTE</span>
      <h1>¿En qué podemos ayudarte?</h1>
      <p>
        Estas son las respuestas a las preguntas más frecuentes sobre Vendame.
      </p>
      {faqs.map(([q, a]) => (
        <details key={q} className="faq">
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
      <Link href="/como-funciona" className="button outlined">
        Conocer cómo funciona
      </Link>
      <div className="legal-help-links">
        <Link href="/legal/soporte">Contactar a soporte</Link>
        <Link href="/cuenta/eliminar">Solicitar eliminación de cuenta</Link>
        <Link href="/legal">Centro legal</Link>
      </div>
    </div>
  );
}
