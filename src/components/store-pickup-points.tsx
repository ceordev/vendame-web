import { publicDatabase } from "@/lib/catalog";

export async function StorePickupPoints({ storeId }: { storeId: string }) {
  try {
    const { data, error } = await publicDatabase()
      .from("store_pickup_points")
      .select("id,name,city,address,latitude,longitude,instructions")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .order("created_at")
      .abortSignal(AbortSignal.timeout(8000));
    if (error) throw error;
    if (!data?.length) return null;
    return (
      <section className="content-card form-stack">
        <h2>Puntos de recojo</h2>
        <p>
          Coordina con la tienda el horario y la disponibilidad antes de acudir.
        </p>
        {data.map((point) => (
          <article className="pickup-row" key={point.id}>
            <div>
              <h3>{point.name}</h3>
              <p>
                {point.address} · {point.city}
              </p>
              {point.instructions && <p>{point.instructions}</p>}
            </div>
            <a
              className="text-link"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${point.latitude},${point.longitude}`)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Ver ubicación en el mapa
            </a>
          </article>
        ))}
      </section>
    );
  } catch {
    return (
      <p className="form-status form-error" role="alert">
        No se pudieron consultar los puntos de recojo. Confirma la ubicación
        directamente con la tienda.
      </p>
    );
  }
}
