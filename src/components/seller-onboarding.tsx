"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Store,
  MapPin,
  ShieldCheck,
  Wallet,
  CheckCircle2,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { categories, categoryLabel } from "@/lib/types";
import { countries, type RegistrationCountry } from "@/lib/registration";
import { countryCurrencyCode } from "@/lib/shipping-coverage";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
import { useShop } from "./providers";
import {
  StoreLocationPicker,
  type StoreLocation,
} from "./store-location-picker";
const steps = [
  {
    title: "Tu negocio",
    description: "Dale identidad a tu catálogo",
    Icon: Store,
  },
  { title: "Ubicación", description: "Dónde vendes y entregas", Icon: MapPin },
  {
    title: "Identidad",
    description: "Verificamos quién vende",
    Icon: ShieldCheck,
  },
  {
    title: "Pagos y revisión",
    description: "Confirma antes de comenzar",
    Icon: Wallet,
  },
];
const paymentMethods = [
  ["cash", "Efectivo"],
  ["qr", "QR"],
  ["bank_transfer", "Transferencia bancaria"],
] as const;
export function SellerOnboarding({ onCreated }: { onCreated: () => void }) {
  const { user } = useShop();
  const [step, setStep] = useState(0),
    [type, setType] = useState("entrepreneur"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [created, setCreated] = useState(false);
  const [country, setCountry] = useState<RegistrationCountry>(
    Object.hasOwn(countries, user?.user_metadata?.country_code || "")
      ? user!.user_metadata.country_code
      : "BO",
  );
  const [fields, setFields] = useState({
    store_name: "",
    owner_name: String(user?.user_metadata?.full_name || ""),
    description: "",
    city: "",
    category: categories[1],
    address: "",
    ci_number: "",
    nit_number: "",
    legal_name: "",
  });
  const [physical, setPhysical] = useState(false),
    [location, setLocation] = useState<StoreLocation | null>(null),
    [ciFile, setCiFile] = useState<File | null>(null),
    [ciBackFile, setCiBackFile] = useState<File | null>(null),
    [nitFile, setNitFile] = useState<File | null>(null),
    [methods, setMethods] = useState<string[]>([]),
    [terms, setTerms] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null),
    lock = useRef(false);
  const update = (key: keyof typeof fields, value: string) =>
    setFields((current) => ({ ...current, [key]: value }));
  function changeStep(next: number) {
    setStep(next);
    setError("");
    requestAnimationFrame(() => {
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }
  function validate(index: number) {
    if (
      index === 0 &&
      (fields.store_name.trim().length < 3 ||
        fields.owner_name.trim().length < 3 ||
        fields.description.trim().length < 20 ||
        fields.description.trim().length > 600)
    )
      return "Revisa el nombre del negocio, el titular y una descripción de 20 a 600 caracteres.";
    if (
      index === 1 &&
      !(countries[country].cities as readonly string[]).includes(fields.city)
    )
      return "Selecciona la ciudad de despacho.";
    if (index === 1 && physical && (!fields.address.trim() || !location))
      return "Escribe la dirección y marca la ubicación de tu local en el mapa.";
    if (index === 2 && fields.ci_number.replace(/[^a-z0-9]/gi, "").length < 5)
      return "Ingresa un número de CI válido, incluyendo su extensión si corresponde.";
    if (index === 2 && !ciFile)
      return "Adjunta una foto legible del anverso del CI.";
    if (index === 2 && !ciBackFile)
      return "Adjunta una foto legible del reverso del CI.";
    if (
      index === 2 &&
      type === "store" &&
      (!nitFile ||
        fields.nit_number.length < 5 ||
        fields.legal_name.trim().length < 3)
    )
      return "Completa la razón social, el NIT y su documento.";
    if (index === 3 && (!methods.length || !terms))
      return "Selecciona un método de pago y acepta los términos para vendedores.";
    return "";
  }
  function selectFile(file: File | undefined, side: "front" | "back" | "nit") {
    const setFile =
      side === "nit" ? setNitFile : side === "back" ? setCiBackFile : setCiFile;
    if (!file) {
      setFile(null);
      return;
    }
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 8 * 1024 * 1024 ||
      file.size === 0
    ) {
      setFile(null);
      setError("Selecciona una imagen JPG, PNG o WebP de hasta 8 MB.");
      return;
    }
    setError("");
    setFile(file);
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const problem = validate(step);
    if (problem) {
      setError(problem);
      return;
    }
    if (step < 3) {
      changeStep(step + 1);
      return;
    }
    for (let index = 0; index < 4; index++) {
      const message = validate(index);
      if (message) {
        changeStep(index);
        setError(message);
        return;
      }
    }
    lock.current = true;
    setBusy(true);
    setError("");
    const uploads: UploadedImage[] = [];
    let submitted = false;
    try {
      const ci = await uploadImage(ciFile!, "identity");
      uploads.push(ci);
      const ciBack = await uploadImage(ciBackFile!, "identity");
      uploads.push(ciBack);
      let nit: UploadedImage | undefined;
      if (type === "store") {
        nit = await uploadImage(nitFile!, "identity");
        uploads.push(nit);
      }
      submitted = true;
      const { error } = await getSupabase()!.rpc("onboard_seller", {
        p_store_name: fields.store_name.trim(),
        p_owner_name: fields.owner_name.trim(),
        p_payment_recipient_name: (type === "store"
          ? fields.legal_name
          : fields.owner_name
        ).trim(),
        p_store_description: fields.description.trim(),
        p_city: fields.city,
        p_category: fields.category,
        p_verification_type: type === "store" ? "nit" : "ci",
        p_document_number: (type === "store"
          ? fields.nit_number
          : fields.ci_number
        ).trim(),
        p_document_path: nit?.path || ci.path,
        p_ci_document_number: fields.ci_number.trim(),
        p_ci_document_path: ci.path,
        p_ci_back_document_path: ciBack.path,
        p_nit_legal_name: type === "store" ? fields.legal_name.trim() : null,
        p_seller_type: type,
        p_accepted_payment_methods: methods,
        p_physical_address: physical ? fields.address.trim() : null,
        p_latitude: physical ? location!.latitude : null,
        p_longitude: physical ? location!.longitude : null,
      });
      if (error) throw error;
      if (user?.id) {
        const nextCurrency = countryCurrencyCode(country);
        await getSupabase()!
          .from("stores")
          .update({
            country_code: country,
            currency_code: nextCurrency,
            shipping_countries: [country],
          })
          .eq("owner_id", user.id);
      }
      setCreated(true);
    } catch {
      if (submitted) {
        // A lost response can follow a committed registration. Keep documents
        // referenced by a created store, and never erase them on uncertainty.
        const check = await getSupabase()!
          .from("stores")
          .select("id")
          .eq("owner_id", user!.id)
          .maybeSingle();
        if (check.data) {
          setCreated(true);
          return;
        }
        if (check.error) {
          setError(
            "No pudimos confirmar el resultado. Abre de nuevo la vista de tienda antes de intentar otra solicitud.",
          );
          return;
        }
      }
      await Promise.allSettled(
        uploads.map((image) => deleteImage(image, "identity")),
      );
      setError(
        "No se pudo completar el alta. Conservamos tus datos en esta pantalla; comprueba tu conexión y vuelve a intentar. Si el problema continúa, contacta con soporte.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (created)
    return (
      <section className="store-onboarding-success">
        <CheckCircle2 size={56} />
        <span className="eyebrow muted">YA TIENES TU ESPACIO</span>
        <h1>Tu tienda está creada.</h1>
        <p>
          Ahora puedes preparar tu catálogo y gestionar tu negocio. La
          validación de identidad suele tomar de 2 a 3 días; podrás consultar su
          estado en la vista de tienda.
        </p>
        <button className="button primary" onClick={onCreated}>
          Ir a mi tienda <ArrowRight size={18} />
        </button>
      </section>
    );
  return (
    <section className="seller-onboarding">
      <div className="onboarding-intro">
        <span className="eyebrow muted">DE TU IDEA A TU TIENDA</span>
        <h1>Dale un lugar a lo que vendes</h1>
        <p>
          Vamos paso a paso. Usa tu misma cuenta para crear un espacio para tu
          negocio y conectar con tus próximos compradores.
        </p>
      </div>
      <div className="onboarding-layout">
        <aside className="onboarding-sidebar">
          <ol aria-label="Pasos para crear tu tienda">
            {steps.map(({ title, description, Icon }, index) => (
              <li
                key={title}
                aria-current={step === index ? "step" : undefined}
                className={index < step ? "completed" : ""}
              >
                <span className="onboarding-step-icon">
                  {index < step ? <Check size={18} /> : <Icon size={19} />}
                </span>
                <div>
                  <small>PASO {index + 1}</small>
                  <strong>{title}</strong>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="onboarding-assurance">
            <ShieldCheck size={22} />
            <strong>Tu información, protegida</strong>
            <p>
              Los documentos de identidad son privados y se usan para verificar
              a quien vende.
            </p>
            <Link href="/legal/vendedores" target="_blank">
              Conoce las condiciones
            </Link>
          </div>
          <Link href="/cuenta" className="text-link">
            Volver a mi cuenta de comprador
          </Link>
        </aside>
        <form
          className="onboarding-form content-card form-stack"
          onSubmit={submit}
        >
          <div className="onboarding-progress">
            <span>
              Paso {step + 1} de {steps.length}
            </span>
            <span>{Math.round(((step + 1) / steps.length) * 100)}%</span>
            <div>
              <i style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
            </div>
          </div>
          <header>
            <h2 ref={heading} tabIndex={-1}>
              {steps[step].title}
            </h2>
            <p>
              {
                [
                  "Cuéntanos qué vendes y cómo quieres presentar tu negocio.",
                  "Indica tu ciudad y, si tienes un local, dónde pueden encontrarte.",
                  "Ayúdanos a construir una comunidad de compradores y vendedores confiables.",
                  "Elige cómo coordinarás los cobros y revisa que todo esté correcto.",
                ][step]
              }
            </p>
          </header>
          <fieldset hidden={step !== 0} disabled={busy || step !== 0}>
            <legend className="sr-only">Datos del negocio</legend>
            <label>
              Tipo de vendedor
              <select
                aria-label="Tipo de vendedor"
                value={type}
                onChange={(event) => setType(event.target.value)}
              >
                <option value="casual">Casual · Vendo artículos propios</option>
                <option value="entrepreneur">
                  Emprendedor · Tengo un negocio
                </option>
                <option value="store">Tienda · Tengo un negocio con NIT</option>
              </select>
            </label>
            <p className="field-hint">
              {type === "store"
                ? "Necesitarás ambas caras del CI del representante y el documento de NIT de la tienda."
                : "Necesitarás ambas caras del CI del titular. No se requiere NIT para este tipo de vendedor."}
            </p>
            <label>
              Nombre de tu tienda o catálogo
              <input
                value={fields.store_name}
                onChange={(e) => update("store_name", e.target.value)}
                minLength={3}
                maxLength={80}
                required
                placeholder="Así te encontrarán tus compradores"
              />
            </label>
            <label>
              Nombre completo del titular o representante
              <input
                value={fields.owner_name}
                onChange={(e) => update("owner_name", e.target.value)}
                minLength={3}
                maxLength={120}
                required
                autoComplete="name"
              />
            </label>
            <label>
              Categoría principal
              <select
                aria-label="Categoría principal"
                value={fields.category}
                onChange={(e) => update("category", e.target.value)}
              >
                {categories.slice(1).map((category) => (
                  <option key={category} value={category}>
                    {categoryLabel(category)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Descripción
              <textarea
                value={fields.description}
                onChange={(e) => update("description", e.target.value)}
                minLength={20}
                maxLength={600}
                required
                rows={4}
                placeholder="Qué vendes, qué hace especial a tu negocio y qué pueden esperar tus clientes."
              />
            </label>
            <p className="field-hint">
              Entre 20 y 600 caracteres · {fields.description.length}/600
            </p>
          </fieldset>
          <fieldset hidden={step !== 1} disabled={busy || step !== 1}>
            <legend className="sr-only">Ubicación del negocio</legend>
            <div className="pro-form-grid">
              <label>
                País de despacho
                <select
                  aria-label="País de despacho"
                  value={country}
                  onChange={(e) => {
                    setCountry(e.target.value as RegistrationCountry);
                    update("city", "");
                    setLocation(null);
                  }}
                >
                  {Object.entries(countries).map(([code, data]) => (
                    <option key={code} value={code}>
                      {data.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ciudad de despacho
                <select
                  aria-label="Ciudad de despacho"
                  value={fields.city}
                  required
                  onChange={(e) => update("city", e.target.value)}
                >
                  <option value="" disabled>
                    Selecciona tu ciudad
                  </option>
                  {countries[country].cities.map((city) => (
                    <option key={city}>{city}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="onboarding-location-toggle">
              <input
                type="checkbox"
                checked={physical}
                onChange={(e) => {
                  setPhysical(e.target.checked);
                  if (!e.target.checked) setLocation(null);
                }}
              />
              <span>
                <strong>Tengo una dirección física</strong>
                <small>
                  Agrega el local si los clientes pueden visitarlo o recoger
                  pedidos.
                </small>
              </span>
            </label>
            {physical ? (
              <>
                <label>
                  Dirección del local
                  <input
                    required
                    value={fields.address}
                    onChange={(e) => update("address", e.target.value)}
                    minLength={5}
                    maxLength={250}
                    autoComplete="street-address"
                    placeholder="Calle, número y referencias de acceso"
                  />
                </label>
                {step === 1 && (
                  <StoreLocationPicker
                    country={country}
                    value={location}
                    onChange={setLocation}
                  />
                )}
              </>
            ) : (
              <div className="onboarding-note">
                <Store size={24} />
                <p>
                  Tu tienda será virtual. Podrás coordinar las entregas con tus
                  compradores sin publicar una dirección física.
                </p>
              </div>
            )}
            <p className="field-hint">
              Este es el local principal de tu negocio. La administración de
              puntos de recojo adicionales está disponible con Pro vigente.
            </p>
          </fieldset>
          <fieldset hidden={step !== 2} disabled={busy || step !== 2}>
            <legend className="sr-only">Documentos de identidad</legend>
            <div className="onboarding-note">
              <ShieldCheck size={25} />
              <p>
                Sube imágenes completas y legibles. Aceptamos JPG, PNG y WebP de
                hasta 8 MB por documento.
              </p>
            </div>
            <label>
              Número de CI y extensión
              <input
                value={fields.ci_number}
                onChange={(e) => update("ci_number", e.target.value)}
                minLength={5}
                maxLength={40}
                required
                placeholder="Número y extensión del documento"
              />
            </label>
            <label className="document-upload">
              Anverso del carnet (CI)
              <input
                aria-label="Anverso del carnet (CI)"
                aria-describedby="ci-front-formats"
                aria-required="true"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => selectFile(e.target.files?.[0], "front")}
              />
              <small id="ci-front-formats">
                JPG/JPEG, PNG o WebP · Máximo 8 MB. No se aceptan PDF.
              </small>
              <small>
                {ciFile
                  ? `Archivo seleccionado: ${ciFile.name}`
                  : "Incluye todos los bordes del documento, sin reflejos."}
              </small>
            </label>
            <label className="document-upload">
              Reverso del carnet (CI)
              <input
                aria-label="Reverso del carnet (CI)"
                aria-describedby="ci-back-formats"
                aria-required="true"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) =>
                  selectFile(event.target.files?.[0], "back")
                }
              />
              <small id="ci-back-formats">
                JPG/JPEG, PNG o WebP · Máximo 8 MB. No se aceptan PDF.
              </small>
              <small>
                {ciBackFile
                  ? `Archivo seleccionado: ${ciBackFile.name}`
                  : "Fotografía la cara posterior completa, con el texto legible."}
              </small>
            </label>
            {type === "store" && (
              <>
                <label>
                  Razón social
                  <input
                    value={fields.legal_name}
                    minLength={3}
                    maxLength={160}
                    required
                    onChange={(e) => update("legal_name", e.target.value)}
                  />
                </label>
                <label>
                  Número de NIT
                  <input
                    value={fields.nit_number}
                    inputMode="numeric"
                    pattern="[0-9]{5,}"
                    minLength={5}
                    maxLength={40}
                    required
                    onChange={(e) =>
                      update("nit_number", e.target.value.replace(/\D/g, ""))
                    }
                  />
                </label>
                <label className="document-upload">
                  Documento de NIT
                  <input
                    aria-label="Documento de NIT"
                    aria-describedby="nit-formats"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => selectFile(e.target.files?.[0], "nit")}
                  />
                  <small id="nit-formats">
                    JPG/JPEG, PNG o WebP · Máximo 8 MB. No se aceptan PDF.
                  </small>
                  <small>
                    {nitFile
                      ? `Archivo seleccionado: ${nitFile.name}`
                      : "Fotografía o certificado con el NIT y la razón social legibles."}
                  </small>
                </label>
              </>
            )}
          </fieldset>
          <fieldset hidden={step !== 3} disabled={busy || step !== 3}>
            <legend className="sr-only">Pagos y confirmación</legend>
            <h3>Pagos que aceptas coordinar</h3>
            <div className="onboarding-payment-options">
              {paymentMethods.map(([value, label]) => (
                <label key={value} className="check-label">
                  <input
                    type="checkbox"
                    checked={methods.includes(value)}
                    onChange={(e) =>
                      setMethods((current) =>
                        e.target.checked
                          ? [...current, value]
                          : current.filter((item) => item !== value),
                      )
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="field-hint">
              Los cobros deben ir a nombre de{" "}
              {type === "store"
                ? fields.legal_name || "la razón social"
                : fields.owner_name || "el titular verificado"}
              . Vendame no recibe ni custodia estos pagos.
            </p>
            <div className="onboarding-review">
              <h3>Así comenzará tu tienda</h3>
              <dl>
                <div>
                  <dt>Negocio</dt>
                  <dd>{fields.store_name}</dd>
                </div>
                <div>
                  <dt>Tipo de vendedor</dt>
                  <dd>
                    {type === "store"
                      ? "Tienda con NIT"
                      : type === "casual"
                        ? "Casual"
                        : "Emprendedor"}
                  </dd>
                </div>
                <div>
                  <dt>Ciudad</dt>
                  <dd>
                    {fields.city}, {countries[country].name}
                  </dd>
                </div>
                <div>
                  <dt>Modalidad</dt>
                  <dd>{physical ? "Virtual y física" : "Virtual"}</dd>
                </div>
                {physical && (
                  <div>
                    <dt>Local principal</dt>
                    <dd>
                      {fields.address}
                      <small>
                        {location?.latitude.toFixed(6)},{" "}
                        {location?.longitude.toFixed(6)}
                      </small>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Verificación</dt>
                  <dd>
                    {type === "store"
                      ? "CI (anverso y reverso) y NIT adjuntos"
                      : "CI (anverso y reverso) adjunto"}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                className="text-link"
                onClick={() => changeStep(0)}
              >
                Revisar mis datos
              </button>
            </div>
            <label className="check-label">
              <input
                type="checkbox"
                checked={terms}
                onChange={(e) => setTerms(e.target.checked)}
              />
              <span>
                Acepto los{" "}
                <Link
                  href="/legal/vendedores"
                  target="_blank"
                  className="text-link"
                >
                  términos para vendedores
                </Link>{" "}
                y la{" "}
                <Link
                  href="/legal/privacidad"
                  target="_blank"
                  className="text-link"
                >
                  política de privacidad
                </Link>
                .
              </span>
            </label>
          </fieldset>
          {error && (
            <p className="form-status form-error" role="alert">
              {error}
            </p>
          )}
          <div className="onboarding-actions">
            {step > 0 ? (
              <button
                className="button outlined"
                type="button"
                disabled={busy}
                onClick={() => changeStep(step - 1)}
              >
                <ArrowLeft size={17} />
                Anterior
              </button>
            ) : (
              <span />
            )}
            <button
              className="button primary"
              disabled={busy || (step === 3 && (!methods.length || !terms))}
            >
              {busy
                ? "Creando tu tienda…"
                : step === 3
                  ? "Crear mi tienda"
                  : "Siguiente"}
              {!busy && <ArrowRight size={17} />}
            </button>
          </div>
          <p className="onboarding-draft-note">
            Tu información se conserva mientras avances o retrocedas en estos
            pasos. Se enviará al crear la tienda.
          </p>
        </form>
      </div>
    </section>
  );
}
