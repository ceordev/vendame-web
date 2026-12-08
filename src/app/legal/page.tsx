import Link from "next/link";
import { FileText, ChevronRight } from "lucide-react";
import { legalDocuments, legalNavigation, legalDraftNotice } from "@/lib/legal";
export const metadata = {
  title: "Centro legal",
  description:
    "Términos para compradores y vendedores, privacidad, eliminación de cuenta y soporte de Vendame para web y apps.",
  robots: { index: false },
};
export default function LegalIndex() {
  return (
    <div className="container page-shell legal-page">
      <header className="legal-heading">
        <span className="eyebrow muted">
          INFORMACIÓN PARA NUESTRA COMUNIDAD
        </span>
        <h1>Conoce las condiciones de Vendame</h1>
        <p>
          Un mismo marco para comprar y vender desde la web y las aplicaciones.
          Encuentra aquí las condiciones de cada rol y la información sobre tus
          datos.
        </p>
      </header>
      <div className="legal-draft-note">
        Documentos en borrador para revisión de Mavescor LLC. {legalDraftNotice}
      </div>
      <div className="legal-document-grid">
        {legalNavigation.map(([slug, label]) => (
          <Link
            key={slug}
            href={`/legal/${slug}`}
            className="legal-document-card"
          >
            <FileText size={24} />
            <h2>{label}</h2>
            <p>{legalDocuments[slug].description}</p>
            <span className="text-link">
              Leer documento
              <ChevronRight size={16} />
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
