import { queryStores } from "@/lib/catalog";
import { StoresDirectory } from "@/components/stores-directory";

export const metadata = { title: "Descubre tiendas" };

export default async function Page() {
  let error = false;
  const stores = await queryStores().catch(() => {
    error = true;
    return [];
  });
  return (
    <div className="container page-shell">
      <div className="page-heading">
        <span className="eyebrow muted">
          EL TALENTO DETRÁS DE CADA PRODUCTO
        </span>
        <h1>Tiendas con algo para ti</h1>
        <p>
          Descubre negocios verificados y emprendimientos locales. Explora por
          categoría, revisa su reputación y conversa directamente.
        </p>
      </div>
      <StoresDirectory stores={stores} error={error} />
    </div>
  );
}
