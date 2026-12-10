export function AuthStory({ recovery = false }: { recovery?: boolean }) {
  return <div className="auth-story">
    <span className="auth-eyebrow">{recovery ? "TU CUENTA, SIEMPRE CONTIGO" : "ENCUENTRA. CONECTA. DESCUBRE."}</span>
    <h2>{recovery ? "Volvamos a conectar." : "Lo que buscas empieza aquí."}</h2>
    <p>{recovery
      ? "Recupera tu acceso y vuelve a tus favoritos, tus tiendas y tus conversaciones."
      : "Conecta con tiendas y encuentra algo que va contigo."}</p>
    <img src="/brand/empty-auth.svg" width={280} height={210} alt="" aria-hidden="true" />
  </div>;
}
