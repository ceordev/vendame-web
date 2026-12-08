import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, Mail, Smartphone, Globe } from "lucide-react";
import {
  legalAliases,
  legalDocuments,
  legalNavigation,
  legalDraftNotice,
} from "@/lib/legal";
type Props = { params: Promise<{ document: string }> };
function resolveDocument(document: string) {
  return Object.hasOwn(legalAliases, document)
    ? legalAliases[document]
    : document;
}
function findDocument(document: string) {
  return Object.hasOwn(legalDocuments, document)
    ? legalDocuments[document]
    : undefined;
}
function Paragraph({ text }: { text: string }) {
  return (
    <p>
      {text.split(/(contact@vendame\.app)/).map((part, index) =>
        part === "contact@vendame.app" ? (
          <a key={index} href="mailto:contact@vendame.app">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}
export async function generateMetadata({ params }: Props) {
  const { document } = await params;
  const page = findDocument(resolveDocument(document));
  if (!page) notFound();
  return {
    title: page.title,
    description: page.description,
    robots: { index: false, follow: true },
  };
}
export default async function Page({ params }: Props) {
  const { document } = await params;
  const slug = resolveDocument(document);
  const page = findDocument(slug);
  if (!page) notFound();
  return (
    <div className="container page-shell legal-page">
      <header className="legal-heading">
        <Link className="text-link" href="/legal">
          <FileText size={16} />
          Centro legal de Vendame
        </Link>
        <h1>{page.title}</h1>
        <p>{page.description}</p>
        <div className="legal-platforms">
          <span>
            <Globe size={15} />
            Sitio web
          </span>
          <span>
            <Smartphone size={15} />
            Aplicaciones móviles
          </span>
          <span>Versión del 8 de diciembre de 2026</span>
        </div>
      </header>
      <div className="legal-draft-note">
        <strong>Borrador para revisión de Mavescor LLC.</strong>{" "}
        {legalDraftNotice}
      </div>
      <div className="legal-layout">
        <aside className="legal-sidebar">
          <nav aria-label="Documentos legales">
            {legalNavigation.map(([key, label]) => (
              <Link
                href={`/legal/${key}`}
                key={key}
                className={slug === key ? "selected" : ""}
                aria-current={slug === key ? "page" : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
          <a className="legal-contact" href="mailto:contact@vendame.app">
            <Mail size={17} />
            contact@vendame.app
          </a>
        </aside>
        <article className="legal-article">
          {page.intro.map((text) => (
            <Paragraph key={text} text={text} />
          ))}
          {slug === "terminos" && (
            <div className="legal-role-links">
              <Link href="/legal/compradores">
                <strong>¿Compras en Vendame?</strong>
                <span>Consulta los términos para compradores</span>
              </Link>
              <Link href="/legal/vendedores">
                <strong>¿Vendes en Vendame?</strong>
                <span>Consulta los términos para vendedores</span>
              </Link>
            </div>
          )}
          <details className="legal-contents">
            <summary>Contenido de este documento</summary>
            <nav aria-label="Secciones del documento">
              {page.sections.map((section, i) => (
                <a key={section.title} href={`#seccion-${i}`}>
                  {section.title}
                </a>
              ))}
            </nav>
          </details>
          {page.sections.map((section, i) => (
            <section key={section.title} id={`seccion-${i}`}>
              <h2>{section.title}</h2>
              {section.paragraphs.map((text) => (
                <Paragraph key={text} text={text} />
              ))}
            </section>
          ))}
          {slug === "eliminar-cuenta" && (
            <div className="form-stack">
              <Link href="/cuenta/eliminar" className="button primary">
                Gestionar eliminación desde la web
              </Link>
              <a
                className="text-link"
                href="mailto:contact@vendame.app?subject=Eliminar%20mi%20cuenta%20de%20Vendame"
              >
                Solicitar eliminación por correo
              </a>
            </div>
          )}
          {slug === "soporte" && (
            <a className="button primary" href="mailto:contact@vendame.app">
              Contactar a soporte
            </a>
          )}
        </article>
      </div>
    </div>
  );
}
