"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Mail,
  Store,
  MapPin,
  ShieldCheck,
  Wallet,
  CheckCircle2,
} from "lucide-react";
import { Dialog } from "./dialog";
import { getSupabase } from "@/lib/supabase";
import { categories, categoryLabel } from "@/lib/types";
import {
  countries,
  countryDocumentLabels,
  type RegistrationCountry,
} from "@/lib/registration";
import { countryCurrencyCode } from "@/lib/shipping-coverage";
import {
  getPaymentProvider,
  getPaymentProvidersForCountry,
  toOnboardLegacyMethods,
} from "@/lib/payment-methods";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
import { legalVersion } from "@/lib/legal";
import { recordLegalConsent } from "@/lib/legal-consent";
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
export function SellerOnboarding({ onCreated }: { onCreated: () => void }) {
  const { user } = useShop();
  const [step, setStep] = useState(0),
    [type, setType] = useState("entrepreneur"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [duplicateDocKind, setDuplicateDocKind] = useState<"ci" | "nit" | null>(
      null,
    ),
    [contactOpen, setContactOpen] = useState(false),
    [contactMessage, setContactMessage] = useState(""),
    [contactCopied, setContactCopied] = useState(false),
    [created, setCreated] = useState(false);
  const [country, setCountry] = useState<RegistrationCountry>(
    Object.hasOwn(countries, user?.user_metadata?.country_code || "")
      ? user!.user_metadata.country_code
      : "BO",
  );
  const docLabels = countryDocumentLabels(country);
  const [fields, setFields] = useState({
    store_name: "",
    owner_name: String(user?.user_metadata?.full_name || ""),
    description: "",
    city: "",
    category: categories[1],
    address: "",
    pickup_name: "",
    pickup_instructions: "",
    ci_number: "",
    nit_number: "",
    legal_name: "",
  });
  const [locationMode, setLocationMode] = useState<
      "virtual" | "physical" | "pickup"
    >("virtual"),
    [location, setLocation] = useState<StoreLocation | null>(null),
    [ciFile, setCiFile] = useState<File | null>(null),
    [ciBackFile, setCiBackFile] = useState<File | null>(null),
    [nitFile, setNitFile] = useState<File | null>(null),
    [methods, setMethods] = useState<string[]>([]),
    [terms, setTerms] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null),
    lock = useRef(false),
    ownerEdited = useRef(false);
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void getSupabase()
      ?.from("profiles")
      .select("full_name,city")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
        const freshName = String(data.full_name || "").trim();
        const freshCity = String(data.city || "").trim();
        setFields((current) => ({
          ...current,
          owner_name:
            !ownerEdited.current && freshName ? freshName : current.owner_name,
          city:
            !current.city &&
            freshCity &&
            (countries[country].cities as readonly string[]).includes(freshCity)
              ? freshCity
              : current.city,
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, country]);
  const update = (key: keyof typeof fields, value: string) => {
    if (key === "owner_name") ownerEdited.current = true;
    if (key === "ci_number" || key === "nit_number") {
      setDuplicateDocKind(null);
    }
    setFields((current) => ({ ...current, [key]: value }));
  };
  function changeStep(next: number) {
    setStep(next);
    setError("");
    setDuplicateDocKind(null);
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
    if (
      index === 1 &&
      locationMode === "physical" &&
      (fields.address.trim().length < 5 || !location)
    )
      return "Escribe la dirección y marca la ubicación de tu local en el mapa.";
    if (
      index === 1 &&
      locationMode === "pickup" &&
      (fields.pickup_name.trim().length < 2 ||
        fields.address.trim().length < 5 ||
        !location)
    )
      return "Escribe el nombre y la dirección del punto de recojo, y márcalo en el mapa.";
    if (index === 2 && fields.ci_number.replace(/[^a-z0-9]/gi, "").length < 5)
      return `Ingresa un número de ${docLabels.idShort} válido.`;
    if (index === 2 && !ciFile)
      return `Adjunta una foto legible del anverso de tu ${docLabels.idShort}.`;
    if (index === 2 && !ciBackFile)
      return `Adjunta una foto legible del reverso de tu ${docLabels.idShort}.`;
    if (
      index === 2 &&
      type === "store" &&
      (!nitFile ||
        fields.nit_number.replace(/[^a-z0-9]/gi, "").length < 5 ||
        fields.legal_name.trim().length < 3)
    )
      return `Completa la razón social, el número de ${docLabels.taxShort} y su documento.`;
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
    if (step === 2) {
      setBusy(true);
      setError("");
      setDuplicateDocKind(null);
      try {
        const { data: avail, error: availErr } = await getSupabase()!.rpc(
          "check_identity_document_available",
          {
            p_country_code: country,
            p_ci_number: fields.ci_number.trim(),
            p_nit_number: type === "store" ? fields.nit_number.trim() : null,
          },
        );
        if (!availErr && avail && typeof avail === "object") {
          const check = avail as { ci_taken?: boolean; nit_taken?: boolean };
          if (check.ci_taken) {
            setDuplicateDocKind("ci");
            setError(
              "Este documento de identidad ya está registrado en otra tienda en Véndame.",
            );
            return;
          }
          if (check.nit_taken) {
            setDuplicateDocKind("nit");
            setError(
              `Este registro fiscal (${docLabels.taxShort}) ya está registrado en otra tienda en Véndame.`,
            );
            return;
          }
        }
      } finally {
        setBusy(false);
      }
      changeStep(3);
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
      const { data: createdStoreId, error } = await getSupabase()!.rpc(
        "onboard_seller",
        {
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
          p_accepted_payment_methods: toOnboardLegacyMethods(methods),
          p_physical_address:
            locationMode === "physical" ? fields.address.trim() : null,
          p_latitude: locationMode === "physical" ? location!.latitude : null,
          p_longitude: locationMode === "physical" ? location!.longitude : null,
        },
      );
      if (error) throw error;
      void recordLegalConsent({
        consentType: "seller_onboarding",
        documents: ["vendedores", "privacidad"],
        legalVersion,
        storeId: typeof createdStoreId === "string" ? createdStoreId : undefined,
        channel: "web",
        metadata: { seller_type: type, country_code: country },
      });
      if (user?.id) {
        const nextCurrency = countryCurrencyCode(country);
        const holderName = (
          type === "store" ? fields.legal_name : fields.owner_name
        ).trim();
        await getSupabase()!
          .from("stores")
          .update({
            country_code: country,
            currency_code: nextCurrency,
            shipping_countries: [country],
          })
          .eq("owner_id", user.id);

        const initialConfig = methods
          .map((code) => {
            const def = getPaymentProvider(code);
            if (!def) return null;
            return {
              id: `init-${code}`,
              provider_code: def.code,
              category: def.category,
              label: def.label,
              holder_name: holderName,
              identifier_type: def.identifierType,
              currency_code:
                def.scope === "international"
                  ? def.defaultCurrencies[0] || "USD"
                  : nextCurrency,
              active: true,
            };
          })
          .filter(Boolean);

        if (initialConfig.length > 0) {
          await getSupabase()!.rpc("set_my_store_initial_payment_methods", {
            p_accepted_methods: methods,
            p_payment_methods_config: initialConfig,
          });
        }
      }
      if (locationMode === "pickup" && createdStoreId && location) {
        await getSupabase()!.rpc("save_initial_pickup_point", {
          p_store_id: createdStoreId,
          p_name: fields.pickup_name.trim(),
          p_city: fields.city,
          p_address: fields.address.trim(),
          p_latitude: location.latitude,
          p_longitude: location.longitude,
          p_instructions: fields.pickup_instructions.trim() || null,
        });
      }
      setCreated(true);
    } catch (err) {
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
      const rawMsg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message?: unknown }).message || "")
            : "";
      const errCode =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code || "")
          : "";
      const lower = rawMsg.toLowerCase();
      if (
        lower.includes("ya está registrado en otra tienda") ||
        errCode === "23505"
      ) {
        const isNit = lower.includes("nit");
        setDuplicateDocKind(isNit ? "nit" : "ci");
        setError(
          isNit
            ? `Este registro fiscal (${docLabels.taxShort}) ya está registrado en otra tienda en Véndame.`
            : "Este documento de identidad ya está registrado en otra tienda en Véndame.",
        );
        return;
      }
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
                <option value="store">
                  Tienda · Tengo un negocio registrado (empresa / registro fiscal)
                </option>
              </select>
            </label>
            <p className="field-hint">
              {type === "store"
                ? `Necesitarás ambas caras del documento de identidad del representante y el documento fiscal (${docLabels.taxShort}) de la empresa.`
                : "Necesitarás ambas caras del documento de identidad del titular. No se requiere registro fiscal para este tipo de vendedor."}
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
                    const nextCountry = e.target.value as RegistrationCountry;
                    setCountry(nextCountry);
                    const { local, international } =
                      getPaymentProvidersForCountry(nextCountry);
                    const allowed = new Set([
                      ...local.map((p) => p.code),
                      ...international.map((p) => p.code),
                    ]);
                    setMethods((prev) => prev.filter((m) => allowed.has(m)));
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
            <div
              className="onboarding-location-modes"
              role="radiogroup"
              aria-label="Modalidad de ubicación de tu tienda"
            >
              {(
                [
                  [
                    "virtual",
                    "Solo tienda virtual",
                    "Coordinas envíos o entregas por chat sin publicar dirección.",
                  ],
                  [
                    "physical",
                    "Dirección física (local)",
                    "Los clientes pueden visitar tu tienda o recoger pedidos ahí.",
                  ],
                  [
                    "pickup",
                    "Punto de recojo",
                    "No tienes local al público, pero ofreces un punto fijo de entrega.",
                  ],
                ] as const
              ).map(([modeKey, title, desc]) => (
                <label
                  key={modeKey}
                  className={`onboarding-location-mode${locationMode === modeKey ? " is-selected" : ""}`}
                >
                  <input
                    type="radio"
                    name="location_mode"
                    value={modeKey}
                    checked={locationMode === modeKey}
                    onChange={() => {
                      setLocationMode(modeKey);
                      if (modeKey === "virtual") setLocation(null);
                    }}
                  />
                  <span>
                    <strong>{title}</strong>
                    <small>{desc}</small>
                  </span>
                </label>
              ))}
            </div>
            {locationMode === "physical" ? (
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
            ) : locationMode === "pickup" ? (
              <>
                <label>
                  Nombre del punto de recojo
                  <input
                    required
                    value={fields.pickup_name}
                    onChange={(e) => update("pickup_name", e.target.value)}
                    minLength={2}
                    maxLength={80}
                    placeholder="Ej. Oficina Central, Galería Comercial, Taller Zona Norte"
                  />
                </label>
                <label>
                  Dirección del punto de recojo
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
                <label>
                  Horarios o indicaciones (opcional)
                  <input
                    value={fields.pickup_instructions}
                    onChange={(e) =>
                      update("pickup_instructions", e.target.value)
                    }
                    maxLength={200}
                    placeholder="Ej. Lunes a viernes 10:00–18:00, avisar antes de pasar"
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
              {locationMode === "pickup"
                ? "Este será tu punto de recojo inicial. Si necesitas administrar varios puntos de recojo adicionales, podrás hacerlo con Véndame Pro."
                : "Este es el local principal de tu negocio. La administración de puntos de recojo adicionales está disponible con Pro vigente."}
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
              Número de {docLabels.idLabel}
              <input
                value={fields.ci_number}
                onChange={(e) => update("ci_number", e.target.value)}
                minLength={5}
                maxLength={40}
                required
                placeholder={docLabels.idPlaceholder}
              />
            </label>
            <label className="document-upload">
              Anverso del documento de identidad ({docLabels.idShort})
              <input
                aria-label={`Anverso del documento de identidad (${docLabels.idShort})`}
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
              Reverso del documento de identidad ({docLabels.idShort})
              <input
                aria-label={`Reverso del documento de identidad (${docLabels.idShort})`}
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
                  Número de registro fiscal ({docLabels.taxLabel})
                  <input
                    value={fields.nit_number}
                    minLength={5}
                    maxLength={40}
                    required
                    placeholder={docLabels.taxPlaceholder}
                    onChange={(e) =>
                      update(
                        "nit_number",
                        e.target.value.replace(/[^0-9A-Za-z.\-/ ]/g, ""),
                      )
                    }
                  />
                </label>
                <label className="document-upload">
                  Documento de registro fiscal ({docLabels.taxShort})
                  <input
                    aria-label={`Documento de registro fiscal (${docLabels.taxShort})`}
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
                      : `Fotografía o certificado con el ${docLabels.taxShort} y la razón social legibles.`}
                  </small>
                </label>
              </>
            )}
          </fieldset>
          <fieldset hidden={step !== 3} disabled={busy || step !== 3}>
            <legend className="sr-only">Pagos y confirmación</legend>
            <h3>Pagos que aceptas coordinar</h3>
            <p className="field-hint" style={{ marginTop: 0 }}>
              Elige los métodos que gestionas directamente (hasta 8). Luego
              podrás cargar tus números, QR o tags en{" "}
              <strong>Mi tienda → Cobros</strong>.
            </p>
            {(() => {
              const { local, international } =
                getPaymentProvidersForCountry(country);
              const toggleMethod = (code: string, checked: boolean) => {
                setMethods((current) => {
                  if (checked) {
                    if (current.includes(code) || current.length >= 8)
                      return current;
                    return [...current, code];
                  }
                  return current.filter((item) => item !== code);
                });
              };
              return (
                <div className="onboarding-payment-sections">
                  <div className="onboarding-payment-group">
                    <h4 className="onboarding-payment-group-title">
                      Disponibles en {countries[country].name}
                    </h4>
                    <div className="onboarding-payment-options">
                      {local.map((provider) => (
                        <label key={provider.code} className="check-label">
                          <input
                            type="checkbox"
                            checked={methods.includes(provider.code)}
                            disabled={
                              !methods.includes(provider.code) &&
                              methods.length >= 8
                            }
                            onChange={(e) =>
                              toggleMethod(provider.code, e.target.checked)
                            }
                          />
                          <span>{provider.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="onboarding-payment-group">
                    <h4 className="onboarding-payment-group-title">
                      Billeteras internacionales / USD (opcional)
                    </h4>
                    <div className="onboarding-payment-options">
                      {international.map((provider) => (
                        <label key={provider.code} className="check-label">
                          <input
                            type="checkbox"
                            checked={methods.includes(provider.code)}
                            disabled={
                              !methods.includes(provider.code) &&
                              methods.length >= 8
                            }
                            onChange={(e) =>
                              toggleMethod(provider.code, e.target.checked)
                            }
                          />
                          <span>{provider.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
            <p className="field-hint">
              Los cobros deben ir a nombre de{" "}
              {type === "store"
                ? fields.legal_name || "la razón social"
                : fields.owner_name || "el titular verificado"}
              . Véndame no recibe ni custodia estos pagos y mostrará al cliente
              una puntuación de verificabilidad según el método elegido.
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
                      ? `Tienda registrada (${docLabels.taxShort})`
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
                  <dd>
                    {locationMode === "physical"
                      ? "Virtual y local físico"
                      : locationMode === "pickup"
                        ? "Virtual con punto de recojo"
                        : "Virtual"}
                  </dd>
                </div>
                {locationMode === "physical" && (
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
                {locationMode === "pickup" && (
                  <div>
                    <dt>Punto de recojo</dt>
                    <dd>
                      {fields.pickup_name} — {fields.address}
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
                      ? `${docLabels.idShort} (anverso y reverso) y ${docLabels.taxShort} adjuntos`
                      : `${docLabels.idShort} (anverso y reverso) adjunto`}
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
            <div className="form-status form-error" role="alert">
              <p style={{ margin: 0 }}>{error}</p>
              {duplicateDocKind && (
                <div className="onboarding-duplicate-help">
                  <p style={{ margin: 0 }}>
                    Si necesitas ayuda o recuperar tu acceso, escríbenos a{" "}
                    <a
                      href="mailto:contact@vendame.app"
                      className="text-link"
                      style={{ fontWeight: 700 }}
                    >
                      contact@vendame.app
                    </a>{" "}
                    o usa nuestro formulario de contacto.
                  </p>
                  <div className="onboarding-duplicate-actions">
                    <button
                      type="button"
                      className="button outlined small"
                      onClick={() => {
                        setContactCopied(false);
                        setContactOpen(true);
                      }}
                    >
                      <Mail size={14} aria-hidden="true" />
                      Abrir formulario de contacto
                    </button>
                  </div>
                </div>
              )}
            </div>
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
      <Dialog
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        title="Contactar a soporte de Véndame"
      >
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const docLabel =
              duplicateDocKind === "nit"
                ? `Registro fiscal (${docLabels.taxShort}) ya registrado`
                : "Documento de identidad ya registrado";
            const subject = `${docLabel} (${countries[country].name})`;
            const body = [
              `Cuenta actual: ${user?.email || "No especificada"}`,
              `País: ${countries[country].name}`,
              `Motivo: ${docLabel}`,
              "",
              contactMessage.trim() ||
                "Necesito ayuda con un documento que figura registrado en otra tienda.",
            ].join("\n");
            window.location.href = `mailto:contact@vendame.app?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
            setContactOpen(false);
          }}
        >
          <p className="field-hint" style={{ marginTop: 0 }}>
            Cuéntanos brevemente tu caso y abriremos tu correo dirigido a{" "}
            <strong>contact@vendame.app</strong> con los datos prellenados.
          </p>
          <label>
            Tu correo de cuenta
            <input value={user?.email || ""} readOnly />
          </label>
          <label>
            Asunto
            <input
              value={
                duplicateDocKind === "nit"
                  ? `Registro fiscal (${docLabels.taxShort}) ya registrado en otra tienda`
                  : "Documento de identidad ya registrado en otra tienda"
              }
              readOnly
            />
          </label>
          <label>
            Cuéntanos cómo podemos ayudarte
            <textarea
              rows={4}
              required
              minLength={10}
              maxLength={800}
              value={contactMessage}
              onChange={(e) => setContactMessage(e.target.value)}
              placeholder="Ej. Perdí acceso a mi correo anterior, cambié de cuenta o necesito verificar la titularidad de mi negocio…"
            />
          </label>
          <div
            className="action-row"
            style={{ justifyContent: "space-between", flexWrap: "wrap" }}
          >
            <button
              type="button"
              className="button outlined small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText("contact@vendame.app");
                  setContactCopied(true);
                } catch {
                  setContactCopied(false);
                }
              }}
            >
              <Copy size={14} aria-hidden="true" />
              {contactCopied ? "Correo copiado" : "Copiar contact@vendame.app"}
            </button>
            <div className="action-row">
              <button
                type="button"
                className="button outlined"
                onClick={() => setContactOpen(false)}
              >
                Cancelar
              </button>
              <button type="submit" className="button primary">
                <Mail size={15} aria-hidden="true" />
                Enviar correo
              </button>
            </div>
          </div>
        </form>
      </Dialog>
    </section>
  );
}
