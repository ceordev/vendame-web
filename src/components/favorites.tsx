"use client";
import Link from "next/link";
import { Heart } from "lucide-react";
import type { Product } from "@/lib/types";
import { useShop } from "./providers";
import { ProductCard } from "./product-card";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { mapProduct, productSelect } from "@/lib/product-mapper";
export function Favorites({ products }: { products: Product[] }) {
  const { favorites, ready } = useShop();
  const [saved, setSaved] = useState(
    products.filter((p) => favorites.includes(p.id)),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (!ready) return;
    setError("");
    setLoading(true);
    if (!favorites.length) {
      setSaved([]);
      setLoading(false);
      return;
    }
    const db = getSupabase();
    if (!db) {
      setSaved([]);
      setError("No se pudieron cargar tus favoritos.");
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const result: Product[] = [];
        for (let offset = 0; offset < favorites.length; offset += 100) {
          const { data, error } = await db
            .from("products")
            .select(productSelect)
            .in("id", favorites.slice(offset, offset + 100))
            .eq("is_visible", true);
          if (error) throw error;
          result.push(
            ...(data || []).map((row) =>
              mapProduct(row as unknown as Record<string, unknown>),
            ),
          );
        }
        if (active) setSaved(result);
      } catch {
        if (active)
          setError("No se pudieron cargar tus favoritos. Vuelve a intentar.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [favorites, ready]);
  return (
    <div className="container page-shell">
      <div className="page-heading">
        <span className="eyebrow muted">PARA VOLVER A ENCONTRARLOS</span>
        <h1>Mis favoritos</h1>
        <p>Todo eso que te gustó, en un solo lugar.</p>
      </div>
      {error && (
        <p className="form-status form-error" role="alert">
          {error}
        </p>
      )}
      {!ready || loading ? (
        <p className="loading">Cargando favoritos…</p>
      ) : saved.length ? (
        <div className="product-grid">
          {saved.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <div className="empty-state" data-empty-kind="favorites">
          <Heart size={40} />
          <h3>Aquí empiezan tus próximos hallazgos</h3>
          <p>
            Toca el corazón de los productos que te gusten para guardarlos y
            volver cuando quieras.
          </p>
          <Link href="/explorar" className="button primary">
            Descubrir productos
          </Link>
        </div>
      )}
    </div>
  );
}
