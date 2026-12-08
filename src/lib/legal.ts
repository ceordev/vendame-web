import sourceDrafts from "@/content/legal-drafts.json";

export type LegalDocument = {
  title: string;
  description: string;
  intro: string[];
  sections: { title: string; paragraphs: string[] }[];
};
export const legalVersion = "2026-12-08.2";
export const legalDraftNotice =
  "Esta revisión incluye cambios operativos todavía pendientes de activación y verificación, como la eliminación automática de cuentas y la limpieza de archivos de chats y comprobantes a los siete días. El texto no certifica que esos cambios ya estén disponibles.";
function adaptText(text: string) {
  return text
    .replaceAll("de productos físicos en Bolivia", "de productos físicos")
    .replaceAll("fuera de Bolivia", "fuera de tu país de residencia")
    .replace(
      "La incorporación de otros países, servicios o funciones comerciales requerirá actualizar la información y las condiciones correspondientes.",
      "La disponibilidad de funciones y modalidades de entrega puede variar según la ubicación. Los cambios en servicios o funciones comerciales requerirán actualizar la información y las condiciones correspondientes.",
    )
    .replace(
      "Si no hay asuntos pendientes, el procesamiento se inicia automáticamente.",
      "La actualización prevista contempla iniciar automáticamente el procesamiento cuando no haya asuntos pendientes; esta automatización está pendiente de activación.",
    )
    .replace(
      "Se comprueban los asuntos pendientes y el proceso se inicia automáticamente cuando la cuenta está habilitada para eliminarse.",
      "Se comprueban los asuntos pendientes. La actualización prevista contempla iniciar el proceso automáticamente cuando la cuenta esté habilitada para eliminarse; esta automatización está pendiente de activación.",
    );
}
// Preserve the supplied JSON verbatim. Adapt scope only for the rendered view.
const drafts = Object.fromEntries(
  Object.entries(sourceDrafts).map(([key, document]) => [
    key,
    {
      ...document,
      intro: document.intro.map(adaptText),
      sections: document.sections.map((section) => ({
        title: section.title,
        paragraphs: section.paragraphs.map(adaptText),
      })),
    },
  ]),
) as Record<keyof typeof sourceDrafts, Omit<LegalDocument, "description">>;
const scope = {
  title: "Alcance: sitio web y aplicaciones",
  paragraphs: [
    "Estas condiciones se aplican al uso de Vendame por compradores y vendedores a través del sitio web, las aplicaciones móviles de Vendame y sus servicios asociados. Una misma cuenta puede utilizarse en los canales disponibles. Las funciones pueden variar entre la web y las apps; que una función se describa aquí no implica que esté disponible en todos los canales.",
    "La disponibilidad de tiendas, productos, modalidades de entrega y requisitos para vender depende de la ubicación y de las funciones habilitadas. Vendame no garantiza que todas las funciones o entregas estén disponibles en cualquier lugar.",
  ],
};
const terms: LegalDocument = {
  ...drafts.terms,
  description:
    "Condiciones generales del marketplace para el sitio web y las aplicaciones de Vendame.",
  sections: [scope, ...drafts.terms.sections],
};

export const legalDocuments: Record<string, LegalDocument> = {
  terminos: terms,
  compradores: {
    title: "Términos para compradores de Vendame",
    description:
      "Condiciones para clientes y compradores que utilizan la web o las apps de Vendame.",
    intro: [
      "Estos términos reúnen las condiciones generales de Vendame y las responsabilidades específicas de quienes compran. Si también vendes, te corresponden además los términos para vendedores.",
    ],
    sections: [
      ...terms.sections,
      {
        title: "Responsabilidades del comprador",
        paragraphs: [
          "Proporciona datos veraces y revisa la descripción, condición, variantes, precio, disponibilidad, identidad del vendedor y condiciones de entrega antes de confirmar una operación. Protege tus credenciales y no compartas contraseñas ni códigos de acceso por chat o soporte.",
          "Antes de pagar, acuerda con el vendedor el producto, la cantidad, el precio final, la entrega y las condiciones de cancelación o devolución. Comprueba la identidad del destinatario del pago y conserva los comprobantes. El pago de productos físicos se realiza directamente al vendedor; Vendame no lo procesa ni lo custodia.",
          "Si surge un problema, utiliza las funciones de pedidos, chat y reclamos disponibles en Vendame o contacta a soporte. Reportar un problema o abrir un reclamo no implica que se haya aprobado o ejecutado un reembolso. Las obligaciones pendientes no desaparecen al solicitar la eliminación de la cuenta.",
        ],
      },
    ],
  },
  vendedores: {
    title: "Términos para vendedores de Vendame",
    description:
      "Condiciones para personas, emprendimientos y tiendas que venden mediante la web o las apps de Vendame.",
    intro: [
      "Estos términos reúnen las condiciones generales de Vendame y las responsabilidades específicas de quienes venden. Si también compras, te corresponden además los términos para compradores.",
    ],
    sections: [
      ...terms.sections,
      {
        title: "Responsabilidades del vendedor",
        paragraphs: [
          "Proporciona información veraz de tu identidad y negocio, y los documentos que correspondan para su verificación. La revisión documental se atiende en hasta 72 horas hábiles. Esa revisión no constituye una garantía de calidad o autenticidad de los productos ni sustituye tus obligaciones como vendedor.",
          "Publica únicamente productos físicos que tengas derecho a ofrecer. Eres responsable de la descripción, condición, fotografías, variantes, precio, inventario disponible, identidad comercial, datos de cobro y condiciones de entrega. No publiques productos prohibidos, robados, falsificados ni contenido que vulnere derechos de terceros.",
          "Los productos nuevos y los cambios de contenido, imágenes o variantes requieren revisión antes de mostrarse en el catálogo. Consulta el estado de tus publicaciones en tu tienda. Mantén la información de la publicación y el stock acordes con lo que puedes entregar.",
          "Acuerda con el comprador el precio final, el pago directo, la entrega y las condiciones de cancelación o devolución. Atiende los pedidos, reclamos, devoluciones y reembolsos que correspondan a tus operaciones. Vendame no procesa ni custodia los pagos directos y no ofrece transporte propio.",
          "La solicitud de eliminación de una cuenta vendedora requiere comprobar sus asuntos pendientes y no extingue obligaciones válidas derivadas de ventas anteriores. Los reportes y las medidas de moderación se gestionan conforme a las condiciones generales y los derechos aplicables.",
        ],
      },
    ],
  },
  privacidad: {
    ...drafts.privacy,
    description:
      "Datos, finalidades, proveedores y opciones de privacidad en la web y las aplicaciones.",
    sections: [
      scope,
      ...drafts.privacy.sections.map((section) =>
        section.title === "Alcance"
          ? {
              ...section,
              paragraphs: [
                "Vendame conecta compradores y vendedores de productos físicos. Puedes explorar el catálogo sin crear una cuenta. Esta política cubre el sitio web, las aplicaciones móviles y sus servicios de autenticación, almacenamiento, mensajería y notificaciones.",
              ],
            }
          : section,
      ),
      {
        title: "Almacenamiento y recursos en la web",
        paragraphs: [
          "La web guarda la sesión y, cuando navegas como visitante, tus favoritos y carrito en el almacenamiento del navegador. Puedes eliminar esos datos desde la configuración de tu navegador; borrarlos no elimina tu cuenta ni los datos asociados que se guardan en los servicios de Vendame.",
          "En esta versión web, la tipografía Outfit se sirve desde el propio sitio. Las conexiones a mapas, Google Fonts o notificaciones descritas en esta política dependen del canal y de las funciones habilitadas; no todas se utilizan en la web.",
        ],
      },
    ],
  },
  "eliminar-cuenta": {
    ...drafts["delete-account"],
    description:
      "Cómo solicitar la eliminación de tu cuenta y datos, desde las apps o sin instalarlas.",
    sections: [scope, ...drafts["delete-account"].sections],
  },
  soporte: {
    ...drafts.support,
    description:
      "Ayuda para compradores y vendedores que utilizan la web y las aplicaciones de Vendame.",
    sections: [
      {
        title: "Contacto desde la web y las apps",
        paragraphs: [
          "El canal de soporte contact@vendame.app está disponible para compradores y vendedores, tanto si usan el sitio web como las aplicaciones móviles. Si la función de reporte o bloqueo no está disponible en tu canal, utiliza la app o comunica el problema por correo.",
        ],
      },
      ...drafts.support.sections.map((section) =>
        section.title.startsWith("Vendame es un servicio")
          ? {
              title: "Servicio y contacto",
              paragraphs: [section.title, ...section.paragraphs],
            }
          : section.title.startsWith("Para una publicación o tienda")
            ? {
                title: "Reportes y seguridad",
                paragraphs: [section.title, ...section.paragraphs],
              }
            : section,
      ),
    ],
  },
};

// These exact URLs are already compiled into the Flutter app.
export const legalAliases: Record<string, string> = {
  "terms.html": "terminos",
  "privacy.html": "privacidad",
  "delete-account.html": "eliminar-cuenta",
  "support.html": "soporte",
};
export const legalNavigation = [
  ["terminos", "Términos generales"],
  ["compradores", "Para compradores"],
  ["vendedores", "Para vendedores"],
  ["privacidad", "Privacidad"],
  ["eliminar-cuenta", "Eliminar cuenta"],
  ["soporte", "Ayuda y contacto"],
] as const;
