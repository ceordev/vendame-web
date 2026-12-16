"use client";
import { useState } from "react";
import Link from "next/link";
import {
  categories,
  categoryLabel,
  type Product,
  type Variant,
} from "@/lib/types";
import { getSupabase } from "@/lib/supabase";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
import { ProductImage } from "./product-card";
import { useShop } from "./providers";
export function ProductEditor({
  storeId,
  product,
  variantLimit,
  imageLimit,
  isPro = false,
  onSaved,
  onCancel,
}: {
  storeId: string;
  product?: Product;
  variantLimit?: number;
  imageLimit?: number;
  isPro?: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const maxVariants = Math.max(1, variantLimit ?? (isPro ? 4 : 2));
  const maxImages = Math.max(1, imageLimit ?? (isPro ? 5 : 3));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [images, setImages] = useState(product?.images || []);
  const [variants, setVariants] = useState<Variant[]>(product?.variants || []);
  const { notice } = useShop();
  function changeVariant(index: number, patch: Partial<Variant>) {
    setVariants((current) =>
      current.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    );
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const files = (form.getAll("images") as File[]).filter((file) => file.size);
    if (
      images.length + files.length < 1 ||
      images.length + files.length > maxImages
    ) {
      setError(`El producto necesita entre 1 y ${maxImages} fotografías.`);
      return;
    }
    setBusy(true);
    const uploaded: UploadedImage[] = [];
    let createdId: string | undefined;
    try {
      const db = getSupabase()!;
      const payload = {
        title: String(form.get("title")).trim(),
        description: String(form.get("description")).trim(),
        price: Number(form.get("price")),
        category: String(form.get("category")),
        condition: String(form.get("condition")),
        stock: Number(form.get("stock")),
        shipping_cost: Number(form.get("shipping_cost")),
        allows_national_shipping: form.has("shipping"),
        is_unique_item: form.has("unique"),
        is_visible: form.has("visible"),
        available_colors: String(form.get("colors") || "")
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        tags: [
          ...new Set(
            String(form.get("tags") || "")
              .split(",")
              .map((x) => x.trim().toLowerCase())
              .filter((x) => x.length >= 2),
          ),
        ].slice(0, 10),
        discount_percent: Math.max(
          0,
          Math.min(90, Math.round(Number(form.get("discount_percent") || 0))),
        ),
        discount_kind:
          String(form.get("discount_kind")) === "offer" ? "offer" : "discount",
      };
      if (
        !Number.isFinite(payload.price) ||
        payload.price <= 0 ||
        !Number.isInteger(payload.stock) ||
        payload.stock < 0
      )
        throw new Error("Revisa el precio y el inventario.");
      if (
        variants.some(
          (v) =>
            !v.name.trim() ||
            !Number.isFinite(v.price) ||
            v.price <= 0 ||
            !Number.isInteger(v.stock) ||
            v.stock < 0,
        )
      )
        throw new Error(
          "Revisa el nombre, precio e inventario de cada variante.",
        );
      for (const file of files)
        uploaded.push(await uploadImage(file, "products"));
      const variantPayload = [];
      for (const [index, variant] of variants.entries()) {
        const photo = form.get(`variant-image-${index}`) as File;
        const image = photo?.size
          ? await uploadImage(photo, "products")
          : undefined;
        if (image) uploaded.push(image);
        variantPayload.push({
          id: variant.id || null,
          name: variant.name.trim(),
          available_colors: variant.colors.map((c) => c.trim()).filter(Boolean),
          description: variant.description || null,
          image_url: image?.url || variant.image || null,
          price: variant.price,
          stock: variant.stock,
        });
      }
      let id = product?.id;
      if (!id) {
        const { data, error } = await db
          .from("products")
          .insert({ ...payload, store_id: storeId, is_visible: false })
          .select("id")
          .single();
        if (error) throw error;
        id = data.id;
        createdId = id;
      }
      const { error } = await db.rpc("save_my_product_editor", {
        p_product_id: id,
        p_product: payload,
        p_images: [
          ...images,
          ...uploaded.slice(0, files.length).map((i) => i.url),
        ],
        p_variants: variantPayload,
      });
      if (error) throw error;
      notice(
        "Producto guardado. Puedes consultar su estado en tu catálogo.",
      );
      onSaved();
    } catch (e) {
      if (createdId)
        await getSupabase()!.from("products").delete().eq("id", createdId);
      await Promise.allSettled(
        uploaded.map((image) => deleteImage(image, "products")),
      );
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo guardar el producto. Revisa los datos, el cupo y la conexión.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="inventory-editor">
      <div className="section-title">
        <h2>{product ? "Editar producto" : "Publicar un producto"}</h2>
        <button className="text-link" disabled={busy} onClick={onCancel}>
          Cerrar editor
        </button>
      </div>
      <form className="content-card form-stack" onSubmit={save}>
        <fieldset disabled={busy}>
          <label>
            Título
            <input
              name="title"
              defaultValue={product?.title}
              minLength={6}
              maxLength={120}
              required
            />
          </label>
          <label>
            Descripción
            <textarea
              name="description"
              defaultValue={product?.description}
              minLength={12}
              maxLength={5000}
              rows={5}
              required
            />
          </label>
          <div className="form-grid">
            <label>
              Categoría
              <select name="category" defaultValue={product?.category} required>
                {categories.slice(1).map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Condición
              <select
                name="condition"
                defaultValue={
                  (
                    {
                      Nuevo: "new",
                      Usado: "used",
                      "Como nuevo": "refurbished",
                    } as Record<string, string>
                  )[product?.condition || "Nuevo"]
                }
              >
                <option value="new">Nuevo</option>
                <option value="refurbished">Como nuevo</option>
                <option value="used">Usado</option>
              </select>
            </label>
            <label>
              Precio
              <input
                name="price"
                type="number"
                step="0.01"
                min="0.01"
                defaultValue={product?.price}
                required
              />
            </label>
            <label>
              Unidades disponibles
              <input
                name="stock"
                type="number"
                min="0"
                max="99999"
                defaultValue={product?.stock ?? 1}
                required
              />
            </label>
            <label>
              Descuento en este producto (%)
              <input
                name="discount_percent"
                type="number"
                min="0"
                max="90"
                step="1"
                defaultValue={product?.discountPercent ?? 0}
              />
            </label>
            <label>
              Cómo mostrarlo
              <select
                name="discount_kind"
                defaultValue={product?.discountKind || "discount"}
              >
                <option value="discount">
                  Descuento (precio tachado + reputación)
                </option>
                <option value="offer">
                  Oferta (precio tachado + etiqueta roja -%)
                </option>
              </select>
            </label>
          </div>
          <p className="field-hint">
            Si lo dejas en 0%, se usará el descuento global de tu tienda si tienes uno activo.
          </p>
          <label>
            Colores disponibles (separados por coma)
            <input
              name="colors"
              defaultValue={product?.colors.join(", ")}
              maxLength={300}
            />
          </label>
          <label>
            Etiquetas de búsqueda (opcional, separadas por coma)
            <input
              name="tags"
              defaultValue={product?.tags?.join(", ")}
              placeholder="Ej. laptop, gamer, hp, 16gb, mochila"
              maxLength={300}
            />
          </label>
          <p className="field-hint">
            Hasta 10 palabras clave para que encuentren tu producto aunque busquen sinónimos o marca.
          </p>
          <label>
            Fotografías (hasta {maxImages} en total en tu plan)
            <input
              name="images"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
            />
          </label>
          {!isPro && (
            <p className="field-hint">
              Plan Gratis incluye hasta {maxImages} fotos por producto. Con
              Vendame Pro puedes subir hasta 5.
            </p>
          )}
          <div className="editor-images">
            {images.map((url) => (
              <div key={url}>
                <ProductImage src={url} alt="Fotografía del producto" />
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setImages(images.filter((i) => i !== url))}
                >
                  Quitar fotografía
                </button>
              </div>
            ))}
          </div>
          <label className="check-label">
            <input
              type="checkbox"
              name="shipping"
              defaultChecked={product?.shipping ?? true}
            />
            Acepto envíos nacionales
          </label>
          <label>
            Costo referencial de envío
            <input
              name="shipping_cost"
              type="number"
              min="0"
              step="0.01"
              defaultValue={product?.shippingCost ?? 0}
              required
            />
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              name="unique"
              defaultChecked={product?.unique}
            />
            Es una pieza única
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              name="visible"
              defaultChecked={product?.visible ?? true}
            />
            Publicar en el catálogo
          </label>
          <h3>Variantes</h3>
          <p className="field-hint">
            Hasta {maxVariants} opciones con precio y stock propios en tu plan.
            Cuando hay variantes, su inventario se suma para calcular el total.
          </p>
          {variants.map((variant, index) => (
            <div className="variant-editor" key={variant.id || index}>
              <label>
                Nombre de variante
                <input
                  value={variant.name}
                  maxLength={80}
                  required
                  onChange={(e) =>
                    changeVariant(index, { name: e.target.value })
                  }
                />
              </label>
              <label>
                Descripción de la variante
                <textarea
                  value={variant.description || ""}
                  maxLength={500}
                  onChange={(e) =>
                    changeVariant(index, { description: e.target.value })
                  }
                />
              </label>
              {variant.image && (
                <div className="editor-images">
                  <div>
                    <ProductImage src={variant.image} alt={variant.name} />
                  </div>
                </div>
              )}
              <label>
                Fotografía de la variante (opcional)
                <input
                  name={`variant-image-${index}`}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                />
              </label>
              <div className="form-grid">
                <label>
                  Precio de variante
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={variant.price}
                    required
                    onChange={(e) =>
                      changeVariant(index, { price: Number(e.target.value) })
                    }
                  />
                </label>
                <label>
                  Stock de variante
                  <input
                    type="number"
                    min="0"
                    max="99999"
                    value={variant.stock}
                    required
                    onChange={(e) =>
                      changeVariant(index, { stock: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
              <label>
                Colores de variante
                <input
                  value={variant.colors.join(", ")}
                  onChange={(e) =>
                    changeVariant(index, {
                      colors: e.target.value.split(",").map((c) => c.trim()),
                    })
                  }
                />
              </label>
              <button
                type="button"
                className="text-link"
                onClick={() =>
                  setVariants(variants.filter((_, i) => i !== index))
                }
              >
                Quitar variante
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={variants.length >= maxVariants}
            className="button outlined"
            onClick={() =>
              setVariants([
                ...variants,
                {
                  id: "",
                  name: "",
                  price: product?.price || 1,
                  stock: 1,
                  colors: [],
                },
              ])
            }
          >
            Añadir variante ({variants.length}/{maxVariants})
          </button>
          {!isPro && variants.length >= maxVariants && (
            <p className="field-hint">
              Alcanzaste el límite de variantes del plan Gratis.{" "}
              <Link href="/mi-tienda/suscripcion" className="text-link">
                Activa Vendame Pro
              </Link>{" "}
              para habilitar hasta 4 variantes por producto.
            </p>
          )}
        </fieldset>
        {error && (
          <p className="form-status form-error" role="alert">
            {error}
          </p>
        )}
        <div className="action-row">
          <button className="button primary" disabled={busy}>
            {busy ? "Guardando producto…" : "Guardar producto"}
          </button>
          <button
            type="button"
            className="button outlined"
            disabled={busy}
            onClick={onCancel}
          >
            Cancelar
          </button>
        </div>
      </form>
    </section>
  );
}
