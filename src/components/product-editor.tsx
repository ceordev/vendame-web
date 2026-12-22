"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ImagePlus,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  categories,
  categoryLabel,
  type Product,
  type Variant,
} from "@/lib/types";
import { getSupabase } from "@/lib/supabase";
import {
  uploadImage,
  deleteImage,
  deleteImageByUrl,
  type UploadedImage,
} from "@/lib/media";
import { ProductImage } from "./product-card";
import { ChipInput } from "./chip-input";
import { useShop } from "./providers";

type PendingFile = {
  id: string;
  file: File;
  previewUrl: string;
};

type VariantDraft = Variant & {
  priceText: string;
  stockText: string;
};

function sanitizeDecimalInput(raw: string): string {
  const normalized = raw.replace(",", ".").replace(/[^0-9.]/g, "");
  const parts = normalized.split(".");
  let intPart = parts[0] || "";
  if (intPart.length > 1) {
    intPart = intPart.replace(/^0+(?=\d)/, "");
  }
  if (parts.length === 1) return intPart;
  return `${intPart || "0"}.${parts.slice(1).join("").slice(0, 2)}`;
}

function sanitizeIntegerInput(raw: string, max = 99999): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const trimmed = digits.replace(/^0+(?=\d)/, "");
  const num = Number(trimmed);
  if (num > max) return String(max);
  return trimmed;
}

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

function getVariantImages(v: Variant): string[] {
  if (v.images && v.images.length > 0) return v.images.filter(Boolean);
  return v.image ? [v.image] : [];
}

function extractErrorMessage(err: unknown, maxImages: number, maxVariants: number): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message?: unknown }).message || "")
        : "";
  const lower = raw.toLowerCase();
  if (lower.includes("cada variante admite")) {
    return raw;
  }
  if ((lower.includes("image") || lower.includes("imágen") || lower.includes("imagen")) && (lower.includes("limit") || lower.includes("max") || lower.includes("many") || lower.includes("hasta"))) {
    return `No puedes cargar más de ${maxImages} imágenes por producto en tu plan actual.`;
  }
  if (lower.includes("variant") && (lower.includes("limit") || lower.includes("max") || lower.includes("many"))) {
    return `No puedes agregar más de ${maxVariants} variantes por producto en tu plan actual.`;
  }
  if (lower.includes("quota") || lower.includes("allowance") || lower.includes("active product") || lower.includes("product limit")) {
    return "Alcanzaste el límite de productos activos de tu plan. Pausa otro producto o mejora a Véndame Pro.";
  }
  if (raw && raw.length <= 220 && !lower.includes("pgrst") && !lower.includes("syntax error")) {
    return raw;
  }
  return "No se pudo guardar el producto. Revisa los datos, el cupo y la conexión.";
}

export function ProductEditor({
  storeId,
  product,
  variantLimit,
  imageLimit,
  variantImageLimit,
  isPro = false,
  onSaved,
  onCancel,
}: {
  storeId: string;
  product?: Product;
  variantLimit?: number;
  imageLimit?: number;
  variantImageLimit?: number;
  isPro?: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const maxVariants = Math.max(1, variantLimit ?? (isPro ? 4 : 2));
  const maxImages = Math.max(1, imageLimit ?? (isPro ? 5 : 3));
  const maxVariantImages = Math.max(0, variantImageLimit ?? (isPro ? 2 : 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [imageWarning, setImageWarning] = useState("");
  const [images, setImages] = useState<string[]>(product?.images || []);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [baseColors, setBaseColors] = useState<string[]>(product?.colors || []);
  const [tags, setTags] = useState<string[]>(product?.tags || []);
  const [baseStockText, setBaseStockText] = useState<string>(
    product ? String(product.stock ?? 0) : "1",
  );
  const [variants, setVariants] = useState<VariantDraft[]>(() =>
    (product?.variants || []).map((v) => {
      const imgs = getVariantImages(v);
      return {
        ...v,
        images: imgs,
        image: imgs[0],
        priceText: String(v.price ?? ""),
        stockText: String(v.stock ?? 0),
      };
    }),
  );
  const [variantPending, setVariantPending] = useState<Record<number, PendingFile[]>>({});
  const [variantWarnings, setVariantWarnings] = useState<Record<number, string>>({});
  const mainFileInputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<PendingFile[]>([]);
  const variantPendingRef = useRef<Record<number, PendingFile[]>>({});
  const { notice } = useShop();

  useEffect(() => {
    pendingRef.current = pendingFiles;
  }, [pendingFiles]);
  useEffect(() => {
    variantPendingRef.current = variantPending;
  }, [variantPending]);

  useEffect(() => {
    return () => {
      pendingRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      Object.values(variantPendingRef.current).forEach((list) => {
        list?.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      });
    };
  }, []);

  const totalImages = images.length + pendingFiles.length;
  const remainingImages = Math.max(0, maxImages - totalImages);
  const baseStockNum = baseStockText.trim() === "" ? 0 : Number(baseStockText);
  const variantsStockSum = variants.reduce(
    (sum, v) => sum + (v.stockText.trim() === "" ? 0 : Number(v.stockText)),
    0,
  );
  const isAutoBaseStock = variants.length > 0 && baseStockNum === 0;
  const stockDiff = baseStockNum - variantsStockSum;

  function handleSelectMainImages(fileList: FileList | null) {
    setImageWarning("");
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList).filter((f) => f.size > 0);
    if (mainFileInputRef.current) mainFileInputRef.current.value = "";
    if (!incoming.length) return;

    const invalidType = incoming.find((f) => !ALLOWED_IMAGE_TYPES.has(f.type));
    if (invalidType) {
      setImageWarning(
        `«${invalidType.name}» no es un formato válido. Usa solo imágenes JPG, PNG o WebP.`,
      );
      return;
    }
    const tooBig = incoming.find((f) => f.size > MAX_IMAGE_BYTES);
    if (tooBig) {
      setImageWarning(
        `«${tooBig.name}» supera el tamaño máximo de 20 MB por fotografía.`,
      );
      return;
    }

    if (incoming.length > remainingImages) {
      if (remainingImages === 0) {
        setImageWarning(
          `No puedes cargar más de ${maxImages} imágenes por producto. Elimina alguna para agregar otra.${!isPro ? " Con Véndame Pro puedes subir hasta 5." : ""}`,
        );
      } else {
        setImageWarning(
          `No puedes cargar más de ${maxImages} imágenes por producto. Seleccionaste ${incoming.length}, pero solo te ${remainingImages === 1 ? "queda 1 espacio disponible" : `quedan ${remainingImages} espacios disponibles`}.${!isPro ? " Con Véndame Pro puedes subir hasta 5." : ""}`,
        );
      }
      return;
    }

    const nextPending: PendingFile[] = incoming.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPendingFiles((current) => [...current, ...nextPending]);
  }

  function removePendingFile(id: string) {
    setImageWarning("");
    setPendingFiles((current) => {
      const target = current.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return current.filter((f) => f.id !== id);
    });
  }

  function handleSelectVariantImages(index: number, fileList: FileList | null) {
    setVariantWarnings((prev) => ({ ...prev, [index]: "" }));
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList).filter((f) => f.size > 0);
    if (!incoming.length) return;

    const invalidType = incoming.find((f) => !ALLOWED_IMAGE_TYPES.has(f.type));
    if (invalidType) {
      setVariantWarnings((prev) => ({
        ...prev,
        [index]: `«${invalidType.name}» no es un formato válido. Usa solo imágenes JPG, PNG o WebP.`,
      }));
      return;
    }
    const tooBig = incoming.find((f) => f.size > MAX_IMAGE_BYTES);
    if (tooBig) {
      setVariantWarnings((prev) => ({
        ...prev,
        [index]: `«${tooBig.name}» supera el tamaño máximo de 20 MB por fotografía.`,
      }));
      return;
    }

    const existingCount = getVariantImages(variants[index]).length;
    const pendingCount = (variantPending[index] || []).length;
    const remaining = Math.max(0, maxVariantImages - existingCount - pendingCount);

    if (incoming.length > remaining) {
      const limitWord =
        maxVariantImages === 1
          ? "1 imagen por variante"
          : `${maxVariantImages} imágenes por variante`;
      const msg =
        maxVariantImages === 0
          ? `Tu plan actual no permite subir fotos individuales por variante.${!isPro ? " Con Véndame Pro puedes subir hasta 2 por variante." : ""}`
          : remaining === 0
            ? `No puedes cargar más de ${limitWord}. Elimina alguna para agregar otra.${!isPro ? " Con Véndame Pro puedes subir hasta 2 por variante." : ""}`
            : `No puedes cargar más de ${limitWord}. Seleccionaste ${incoming.length}, pero solo te ${remaining === 1 ? "queda 1 espacio disponible" : `quedan ${remaining} espacios disponibles`}.${!isPro ? " Con Véndame Pro puedes subir hasta 2 por variante." : ""}`;
      setVariantWarnings((prev) => ({ ...prev, [index]: msg }));
      return;
    }

    const nextPending: PendingFile[] = incoming.map((file, idx) => ({
      id: `${Date.now()}-${index}-${idx}-${file.name}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setVariantPending((current) => ({
      ...current,
      [index]: [...(current[index] || []), ...nextPending],
    }));
  }

  function removeVariantExistingImage(index: number, url: string) {
    setVariantWarnings((prev) => ({ ...prev, [index]: "" }));
    const nextImages = getVariantImages(variants[index]).filter((u) => u !== url);
    changeVariant(index, { images: nextImages, image: nextImages[0] });
  }

  function removeVariantPendingImage(index: number, pendingId: string) {
    setVariantWarnings((prev) => ({ ...prev, [index]: "" }));
    setVariantPending((current) => {
      const list = current[index] || [];
      const target = list.find((f) => f.id === pendingId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return {
        ...current,
        [index]: list.filter((f) => f.id !== pendingId),
      };
    });
  }

  function changeVariant(index: number, patch: Partial<VariantDraft>) {
    setVariants((current) =>
      current.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    );
  }

  function removeVariant(index: number) {
    setVariantPending((current) => {
      const next: Record<number, PendingFile[]> = {};
      Object.entries(current).forEach(([k, val]) => {
        const num = Number(k);
        if (num === index) {
          val?.forEach((p) => URL.revokeObjectURL(p.previewUrl));
        } else if (num > index) {
          next[num - 1] = val;
        } else {
          next[num] = val;
        }
      });
      return next;
    });
    setVariantWarnings((current) => {
      const next: Record<number, string> = {};
      Object.entries(current).forEach(([k, val]) => {
        const num = Number(k);
        if (num > index) next[num - 1] = val;
        else if (num < index) next[num] = val;
      });
      return next;
    });
    setVariants((current) => current.filter((_, i) => i !== index));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setImageWarning("");
    const form = new FormData(event.currentTarget);

    if (totalImages < 1) {
      const msg = "Agrega al menos 1 fotografía del producto antes de guardar.";
      setImageWarning(msg);
      setError(msg);
      return;
    }
    if (totalImages > maxImages) {
      const msg = `No puedes cargar más de ${maxImages} imágenes por producto en tu plan actual.`;
      setImageWarning(msg);
      setError(msg);
      return;
    }
    for (let i = 0; i < variants.length; i++) {
      const vTotal = getVariantImages(variants[i]).length + (variantPending[i] || []).length;
      const originalCount = product?.variants?.[i]
        ? getVariantImages(product.variants[i]).length
        : 0;
      const allowedForVariant = Math.max(maxVariantImages, originalCount);
      if (vTotal > allowedForVariant) {
        const msg =
          maxVariantImages === 1
            ? `La variante ${i + 1} supera el límite de 1 imagen en tu plan actual.`
            : `La variante ${i + 1} supera el límite de ${maxVariantImages} imágenes en tu plan actual.`;
        setVariantWarnings((prev) => ({ ...prev, [i]: msg }));
        setError(msg);
        return;
      }
    }

    setBusy(true);
    const uploadedMain: UploadedImage[] = [];
    const uploadedVariants: UploadedImage[] = [];
    let createdId: string | undefined;
    try {
      const db = getSupabase()!;
      const payload = {
        title: String(form.get("title")).trim(),
        description: String(form.get("description")).trim(),
        price: Number(form.get("price")),
        category: String(form.get("category")),
        condition: String(form.get("condition")),
        stock:
          variants.length > 0 && baseStockNum === 0
            ? variantsStockSum
            : baseStockNum,
        shipping_cost: Number(form.get("shipping_cost") || 0),
        allows_national_shipping: form.has("shipping"),
        is_unique_item: form.has("unique"),
        is_visible: form.has("visible"),
        available_colors: baseColors.map((x) => x.trim()).filter(Boolean),
        tags: [
          ...new Set(
            tags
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
            v.priceText.trim() === "" ||
            !Number.isFinite(Number(v.priceText)) ||
            Number(v.priceText) <= 0 ||
            v.stockText.trim() === "" ||
            !Number.isInteger(Number(v.stockText)) ||
            Number(v.stockText) < 0,
        )
      )
        throw new Error(
          "Revisa el nombre, precio e inventario de cada variante.",
        );
      if (variants.length > 0 && baseStockNum > 0 && variantsStockSum !== baseStockNum) {
        if (variantsStockSum > baseStockNum) {
          throw new Error(
            `La suma del stock de tus variantes (${variantsStockSum}) supera el stock general (${baseStockNum}). Ajusta las variantes o aumenta/pon en 0 el stock general.`,
          );
        }
        throw new Error(
          `La suma del stock de tus variantes (${variantsStockSum}) debe igualar el stock general (${baseStockNum}). Faltan ${baseStockNum - variantsStockSum} por repartir, o deja el stock general en 0 para que se calcule solo.`,
        );
      }

      if (pendingFiles.length) {
        const mainResults = await Promise.all(
          pendingFiles.map((item) => uploadImage(item.file, "products")),
        );
        uploadedMain.push(...mainResults);
      }

      const variantUploads = await Promise.all(
        variants.map(async (_variant, index) => {
          const pendingList = variantPending[index] || [];
          if (!pendingList.length) return [];
          return Promise.all(
            pendingList.map((item) => uploadImage(item.file, "products")),
          );
        }),
      );

      const variantPayload = variants.map((variant, index) => {
        const uploadedList = variantUploads[index] || [];
        uploadedVariants.push(...uploadedList);
        const uploadedUrls = uploadedList.map((item) => item.url);
        const allVariantUrls = [
          ...new Set([...getVariantImages(variant), ...uploadedUrls]),
        ];
        return {
          id: variant.id || null,
          name: variant.name.trim(),
          available_colors: variant.colors.map((c) => c.trim()).filter(Boolean),
          description: variant.description || null,
          image_url: allVariantUrls[0] || null,
          image_urls: allVariantUrls,
          price: Number(variant.priceText),
          stock: Number(variant.stockText),
        };
      });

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

      const finalMainImages = [...images, ...uploadedMain.map((i) => i.url)];
      const { error } = await db.rpc("save_my_product_editor", {
        p_product_id: id,
        p_product: payload,
        p_images: finalMainImages,
        p_variants: variantPayload,
      });
      if (error) throw error;

      if (product) {
        const retainedUrls = new Set<string>([
          ...finalMainImages,
          ...variantPayload.flatMap((v) => v.image_urls || []),
        ]);
        const previousUrls = new Set<string>([
          ...product.images,
          ...product.variants.flatMap((v) =>
            v.images?.length ? v.images : v.image ? [v.image] : [],
          ),
        ]);
        const removedUrls = [...previousUrls].filter(
          (url) => url && !retainedUrls.has(url),
        );
        if (removedUrls.length > 0) {
          void Promise.allSettled(
            removedUrls.map((url) => deleteImageByUrl(url, "products")),
          );
        }
      }

      notice(
        payload.is_visible
          ? "Producto guardado y publicado en tu tienda."
          : "Producto guardado como pausado.",
        "success",
      );
      onSaved();
    } catch (e) {
      if (createdId)
        await getSupabase()!.from("products").delete().eq("id", createdId);
      await Promise.allSettled(
        [...uploadedMain, ...uploadedVariants].map((image) =>
          deleteImage(image, "products"),
        ),
      );
      setError(extractErrorMessage(e, maxImages, maxVariants));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="inventory-editor">
      <div className="section-title">
        <h2>{product ? "Editar producto" : "Publicar un producto"}</h2>
        <button
          type="button"
          className="text-link"
          disabled={busy}
          onClick={onCancel}
        >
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
                type="text"
                inputMode="numeric"
                value={baseStockText}
                placeholder="0"
                onChange={(e) =>
                  setBaseStockText(sanitizeIntegerInput(e.target.value))
                }
                required={variants.length === 0}
              />
              {variants.length > 0 && (
                <span className="field-inline-note">
                  {isAutoBaseStock
                    ? `En 0 se autocompletará con ${variantsStockSum} uds. (suma de tus variantes).`
                    : `Límite a repartir entre variantes (${variantsStockSum}/${baseStockNum}).`}
                </span>
              )}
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
            Si lo dejas en 0%, se usará el descuento global de tu tienda si
            tienes uno activo.
          </p>

          <ChipInput
            id="product-colors-input"
            label="Colores disponibles (opcional)"
            value={baseColors}
            onChange={setBaseColors}
            placeholder="Ej. Negro, Blanco, Azul (escribe una coma para agregar)"
            hint="Escribe un color y presiona coma (,) o Enter para convertirlo en etiqueta."
            maxItems={12}
            disabled={busy}
          />

          <ChipInput
            id="product-tags-input"
            label="Etiquetas de búsqueda (opcional)"
            value={tags}
            onChange={setTags}
            placeholder="Ej. laptop, gamer, hp, 16gb, mochila"
            hint="Hasta 10 palabras clave para que encuentren tu producto aunque busquen sinónimos o marca."
            maxItems={10}
            minLength={2}
            lowercase
            disabled={busy}
          />

          {/* Main Product Images with Live Previews */}
          <div className="editor-images-section">
            <div className="editor-images-head">
              <div>
                <span className="editor-images-label">
                  Fotografías del producto
                </span>
                <p className="field-hint" style={{ marginTop: 2 }}>
                  JPG, PNG o WebP · Máx. 20 MB por foto. La primera será la
                  portada.
                  {!isPro &&
                    ` Plan Gratis incluye ${maxImages}; con Véndame Pro subes hasta 5.`}
                </p>
              </div>
              <span
                className={`editor-images-counter${totalImages >= maxImages ? " is-full" : ""}`}
              >
                {totalImages} / {maxImages}
              </span>
            </div>

            <div className="editor-preview-grid">
              {images.map((url, idx) => (
                <div className="editor-preview-tile" key={url}>
                  <ProductImage src={url} alt={`Fotografía ${idx + 1}`} />
                  {idx === 0 && (
                    <span className="editor-preview-badge">Portada</span>
                  )}
                  <button
                    type="button"
                    className="editor-preview-remove"
                    aria-label={`Quitar fotografía ${idx + 1}`}
                    onClick={() => {
                      setImageWarning("");
                      setImages((current) => current.filter((i) => i !== url));
                    }}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
              {pendingFiles.map((item, idx) => (
                <div className="editor-preview-tile is-new" key={item.id}>
                  <img src={item.previewUrl} alt={item.file.name} />
                  {images.length === 0 && idx === 0 ? (
                    <span className="editor-preview-badge">Portada</span>
                  ) : (
                    <span className="editor-preview-badge is-new">Nueva</span>
                  )}
                  <button
                    type="button"
                    className="editor-preview-remove"
                    aria-label={`Quitar ${item.file.name}`}
                    onClick={() => removePendingFile(item.id)}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
              {remainingImages > 0 && (
                <button
                  type="button"
                  className="editor-preview-add"
                  onClick={() => mainFileInputRef.current?.click()}
                >
                  <ImagePlus size={22} aria-hidden="true" />
                  <span>Agregar fotos</span>
                  <small>
                    {remainingImages}{" "}
                    {remainingImages === 1 ? "disponible" : "disponibles"}
                  </small>
                </button>
              )}
            </div>

            <input
              ref={mainFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              aria-label="Seleccionar fotografías del producto"
              onChange={(e) => handleSelectMainImages(e.target.files)}
            />

            {imageWarning && (
              <p className="editor-image-alert" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{imageWarning}</span>
              </p>
            )}
          </div>

          <label className="check-label">
            <input
              type="checkbox"
              name="shipping"
              defaultChecked={product?.shipping ?? true}
            />
            Acepto envíos nacionales
          </label>
          <input
            type="hidden"
            name="shipping_cost"
            value={product?.shippingCost ?? 0}
          />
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
            Publicar inmediatamente en mi tienda
          </label>

          <div className="editor-variants-section">
            <div className="editor-variants-head">
              <h3>Variantes</h3>
              {variants.length > 0 && (
                <div
                  className={`variant-stock-tracker${
                    isAutoBaseStock
                      ? " is-auto"
                      : stockDiff === 0
                        ? " is-ok"
                        : stockDiff > 0
                          ? " is-warn"
                          : " is-over"
                  }`}
                >
                  <span>
                    {isAutoBaseStock
                      ? `Stock automático: ${variantsStockSum} ${variantsStockSum === 1 ? "ud." : "uds."}`
                      : stockDiff === 0
                        ? `Repartido: ${variantsStockSum} / ${baseStockNum} uds.`
                        : stockDiff > 0
                          ? `Repartido: ${variantsStockSum} / ${baseStockNum} (faltan ${stockDiff})`
                          : `Repartido: ${variantsStockSum} / ${baseStockNum} (sobran ${Math.abs(stockDiff)})`}
                  </span>
                  {!isAutoBaseStock && stockDiff !== 0 && (
                    <button
                      type="button"
                      className="variant-stock-sync-btn"
                      onClick={() => setBaseStockText(String(variantsStockSum))}
                    >
                      Ajustar general a {variantsStockSum}
                    </button>
                  )}
                </div>
              )}
            </div>
            <p className="field-hint">
              Hasta {maxVariants} opciones con precio, stock y{" "}
              {maxVariantImages === 0
                ? "sin fotos individuales"
                : maxVariantImages === 1
                  ? "hasta 1 foto propia"
                  : `hasta ${maxVariantImages} fotos propias`}{" "}
              en tu plan. Las fotos de cada variante también aparecerán en el
              carrusel del producto para que el cliente elija con un clic.
            </p>
            {variants.map((variant, index) => {
              const existingVariantImgs = getVariantImages(variant);
              const pendingVariantImgs = variantPending[index] || [];
              const variantImgTotal =
                existingVariantImgs.length + pendingVariantImgs.length;
              const variantWarn = variantWarnings[index];
              return (
                <div className="variant-editor" key={variant.id || index}>
                  <div className="variant-editor-head">
                    <strong>Variante {index + 1}</strong>
                    <button
                      type="button"
                      className="text-link variant-remove-btn"
                      onClick={() => removeVariant(index)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Quitar variante
                    </button>
                  </div>
                  <div className="variant-photos-section">
                    <div className="editor-images-head">
                      <span className="editor-images-label">
                        Fotos de esta variante (opcional)
                      </span>
                      <span
                        className={`editor-images-counter${variantImgTotal >= maxVariantImages ? " is-full" : ""}`}
                      >
                        {variantImgTotal} / {maxVariantImages}
                      </span>
                    </div>
                    <div className="editor-preview-grid is-variant">
                      {existingVariantImgs.map((url, imgIdx) => (
                        <div
                          className="editor-preview-tile is-variant-multi"
                          key={url}
                        >
                          <ProductImage
                            src={url}
                            alt={`${variant.name || "Variante"} ${imgIdx + 1}`}
                          />
                          {imgIdx === 0 && (
                            <span className="editor-preview-badge">
                              Principal
                            </span>
                          )}
                          <button
                            type="button"
                            className="editor-preview-remove"
                            aria-label="Quitar foto de variante"
                            onClick={() =>
                              removeVariantExistingImage(index, url)
                            }
                          >
                            <X size={13} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                      {pendingVariantImgs.map((item, pIdx) => (
                        <div
                          className="editor-preview-tile is-variant-multi is-new"
                          key={item.id}
                        >
                          <img
                            src={item.previewUrl}
                            alt={`${variant.name || "Variante"} nueva ${pIdx + 1}`}
                          />
                          <span className="editor-preview-badge is-new">
                            {existingVariantImgs.length === 0 && pIdx === 0
                              ? "Principal"
                              : "Nueva"}
                          </span>
                          <button
                            type="button"
                            className="editor-preview-remove"
                            aria-label="Quitar foto seleccionada"
                            onClick={() =>
                              removeVariantPendingImage(index, item.id)
                            }
                          >
                            <X size={13} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                      {variantImgTotal < maxVariantImages && (
                        <label className="editor-preview-add is-variant-multi">
                          <ImagePlus size={18} aria-hidden="true" />
                          <span>
                            {maxVariantImages === 1 ? "Agregar foto" : "Agregar fotos"}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple={maxVariantImages > 1}
                            hidden
                            onChange={(e) => {
                              handleSelectVariantImages(index, e.target.files);
                              e.currentTarget.value = "";
                            }}
                          />
                        </label>
                      )}
                    </div>
                    {variantWarn && (
                      <p className="editor-image-alert" role="alert">
                        <AlertCircle
                          size={15}
                          aria-hidden="true"
                          style={{
                            display: "inline",
                            verticalAlign: "-2px",
                            marginRight: 6,
                          }}
                        />
                        {variantWarn}
                      </p>
                    )}
                  </div>
                  <div className="variant-editor-fields">
                      <label>
                        Nombre de variante
                        <input
                          value={variant.name}
                          placeholder="Ej. Talla M, 256 GB, Grande"
                          maxLength={80}
                          required
                          onChange={(e) =>
                            changeVariant(index, { name: e.target.value })
                          }
                        />
                      </label>
                      <div className="form-grid">
                        <label>
                          Precio de variante
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={variant.priceText}
                            required
                            onChange={(e) => {
                              const next = sanitizeDecimalInput(e.target.value);
                              changeVariant(index, {
                                priceText: next,
                                price: next === "" ? 0 : Number(next),
                              });
                            }}
                          />
                        </label>
                        <label>
                          Stock de variante
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="0"
                            className={
                              !isAutoBaseStock && stockDiff < 0
                                ? "is-input-error"
                                : undefined
                            }
                            value={variant.stockText}
                            required
                            onChange={(e) => {
                              const next = sanitizeIntegerInput(e.target.value);
                              changeVariant(index, {
                                stockText: next,
                                stock: next === "" ? 0 : Number(next),
                              });
                            }}
                          />
                          <span
                            className={`variant-stock-inline${
                              isAutoBaseStock
                                ? " is-auto"
                                : stockDiff === 0
                                  ? " is-ok"
                                  : stockDiff > 0
                                    ? " is-warn"
                                    : " is-over"
                            }`}
                          >
                            {isAutoBaseStock
                              ? `Total variantes: ${variantsStockSum} uds. (automático)`
                              : stockDiff === 0
                                ? `✓ ${variantsStockSum} / ${baseStockNum} uds. repartidas`
                                : stockDiff > 0
                                  ? `Faltan ${stockDiff} para llegar a ${baseStockNum} (${variantsStockSum}/${baseStockNum})`
                                  : `Sobran ${Math.abs(stockDiff)} del límite ${baseStockNum} (${variantsStockSum}/${baseStockNum})`}
                            {!isAutoBaseStock && stockDiff !== 0 && (
                              <button
                                type="button"
                                className="variant-stock-inline-btn"
                                onClick={() =>
                                  setBaseStockText(String(variantsStockSum))
                                }
                              >
                                Ajustar a {variantsStockSum}
                              </button>
                            )}
                          </span>
                        </label>
                    </div>
                  </div>
                  <label>
                    Descripción de la variante (opcional)
                    <textarea
                      rows={2}
                      value={variant.description || ""}
                      maxLength={500}
                      onChange={(e) =>
                        changeVariant(index, { description: e.target.value })
                      }
                    />
                  </label>
                  <ChipInput
                    id={`variant-colors-${index}`}
                    label="Colores de esta variante (opcional)"
                    value={variant.colors.filter(Boolean)}
                    onChange={(nextColors) =>
                      changeVariant(index, { colors: nextColors })
                    }
                    placeholder="Ej. Negro, Blanco, Rojo (separa con coma)"
                    hint="Escribe cada color disponible y presiona coma (,) o Enter."
                    maxItems={12}
                    disabled={busy}
                  />
                </div>
              );
            })}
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
                    price: product?.price || 0,
                    priceText: product?.price ? String(product.price) : "",
                    stock: 0,
                    stockText: "",
                    colors: [],
                    images: [],
                  },
                ])
              }
            >
              <Plus size={16} aria-hidden="true" />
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
          </div>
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
