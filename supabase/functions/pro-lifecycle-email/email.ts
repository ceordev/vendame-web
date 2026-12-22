import { sendResendEmail } from "../_shared/resend.mjs";

export type ProLifecycleEmailKind =
  | "welcome"
  | "renewal_failed_day2"
  | "grace_expiring_day8"
  | "grace_expired_day10"
  | "canceled_by_user"
  | "refund_completed"
  | "refund_pending";

export type ProLifecycleEmailJob = {
  id: string;
  recipient: string;
  email_kind: ProLifecycleEmailKind;
  payload: Record<string, unknown>;
  lease_token: string;
};

export type ProTemplateIds = {
  welcome?: string | null;
  paymentFailed?: string | null;
  canceled?: string | null;
  refund?: string | null;
};

const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char] ?? char,
  );

function formatDateLaPaz(iso: unknown): string {
  if (typeof iso !== "string" || !iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-BO", {
    dateStyle: "long",
    timeZone: "America/La_Paz",
  }).format(date);
}

function formatMoney(amount: unknown, currency: unknown): string {
  const num = Number(amount);
  const cur = typeof currency === "string" && currency ? currency.toUpperCase() : "USD";
  if (!Number.isFinite(num)) return `0.00 ${cur}`;
  return `${cur} ${num.toFixed(2)}`;
}

export function buildProLifecycleEmail(
  job: ProLifecycleEmailJob,
  sender: string,
  templates: ProTemplateIds,
) {
  const p = job.payload ?? {};
  const storeName = String(p.store_name || "Tu tienda");
  const planName = String(p.plan_name || "Véndame Pro");

  if (job.email_kind === "welcome") {
    const subject = "¡Bienvenido a Véndame Pro! Tu suscripción ya está activa";
    const amountFormatted = formatMoney(p.amount, p.currency);
    const periodEnd = formatDateLaPaz(p.period_end);
    const invoiceUrl =
      typeof p.invoice_url === "string" && /^https:\/\//i.test(p.invoice_url)
        ? p.invoice_url
        : "https://vendame.app/mi-tienda/suscripcion";

    if (templates.welcome) {
      return {
        from: sender,
        to: [job.recipient],
        subject,
        template: {
          id: templates.welcome,
          variables: {
            STORE_NAME: escape(storeName),
            PLAN_NAME: escape(planName),
            AMOUNT_FORMATTED: escape(amountFormatted),
            PERIOD_END: escape(periodEnd),
            INVOICE_URL: invoiceUrl,
          },
        },
      };
    }

    return {
      from: sender,
      to: [job.recipient],
      subject,
      text: `${subject}\n\nConfirmamos la activación de ${planName} para ${storeName}.\nMonto: ${amountFormatted}\nVigente hasta: ${periodEnd}\nFactura: ${invoiceUrl}\nHerramientas Pro: https://vendame.app/mi-tienda/pro`,
      html: `<!doctype html><html lang="es"><body style="margin:0;background:#f5f0fc;font-family:Arial,sans-serif;color:#271438;text-align:center"><table role="presentation" style="max-width:580px;width:100%;margin:32px auto;background:#fff;border-radius:20px;padding:32px"><tr><td><img src="https://vendame.app/brand/isotipo.png" width="48" height="48" alt="Vendame"><h1 style="font-size:26px">¡Bienvenido a Véndame Pro!</h1><p>Activamos <strong>${escape(planName)}</strong> para <strong>${escape(storeName)}</strong>.</p><div style="background:#f3edff;padding:20px;border-radius:14px"><strong style="font-size:20px;color:#5e17eb">${escape(amountFormatted)}</strong><p style="margin:8px 0 0">Vigente hasta el <strong>${escape(periodEnd)}</strong></p></div><p style="margin:20px 0"><a href="${escape(invoiceUrl)}" style="color:#5e17eb;font-weight:bold">Ver factura →</a></p><p><a href="https://vendame.app/mi-tienda/pro" style="display:inline-block;background:#5e17eb;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Ir a mis herramientas Pro</a></p></td></tr></table></body></html>`,
    };
  }

  if (
    job.email_kind === "renewal_failed_day2" ||
    job.email_kind === "grace_expiring_day8"
  ) {
    const isUrgent = job.email_kind === "grace_expiring_day8";
    const daysLeftNum = Math.max(1, Number(p.days_left ?? (isUrgent ? 2 : 8)));
    const daysLeftLabel = `${daysLeftNum} ${daysLeftNum === 1 ? "día restante" : "días restantes"}`;
    const graceEndsDate = formatDateLaPaz(p.grace_ends_at);
    const headline = isUrgent
      ? "Tu periodo de gracia termina en 2 días"
      : "No pudimos renovar tu suscripción Pro";
    const bodyMessage = isUrgent
      ? `Quedan pocos días antes de que ${storeName} vuelva al Plan Gratis. Actualiza tu método de pago antes del ${graceEndsDate} para conservar todos tus productos visibles y personalización Pro.`
      : `Hace 2 días intentamos renovar ${planName} para ${storeName}, pero el cobro no pudo completarse. Conservas tus beneficios durante el periodo de gracia hasta el ${graceEndsDate}.`;
    const subject = isUrgent
      ? "Aviso importante: tu periodo de gracia Véndame Pro termina pronto"
      : "No pudimos procesar la renovación de tu plan Véndame Pro";

    if (templates.paymentFailed) {
      return {
        from: sender,
        to: [job.recipient],
        subject,
        template: {
          id: templates.paymentFailed,
          variables: {
            STORE_NAME: escape(storeName),
            PLAN_NAME: escape(planName),
            HEADLINE: headline,
            BODY_MESSAGE: escape(bodyMessage),
            GRACE_ENDS_DATE: escape(graceEndsDate),
            DAYS_LEFT: daysLeftLabel,
          },
        },
      };
    }

    return {
      from: sender,
      to: [job.recipient],
      subject,
      text: `${headline}\n\n${bodyMessage}\nLímite de gracia: ${graceEndsDate} (${daysLeftLabel})\nActualizar pago: https://vendame.app/mi-tienda/suscripcion`,
      html: `<!doctype html><html lang="es"><body style="margin:0;background:#f5f0fc;font-family:Arial,sans-serif;color:#271438;text-align:center"><table role="presentation" style="max-width:580px;width:100%;margin:32px auto;background:#fff;border-radius:20px;padding:32px"><tr><td><img src="https://vendame.app/brand/isotipo.png" width="48" height="48" alt="Vendame"><h1 style="font-size:26px">${escape(headline)}</h1><p>${escape(bodyMessage)}</p><div style="background:#f3edff;padding:20px;border-radius:14px"><strong style="color:#5e17eb">${escape(storeName)} · ${escape(planName)}</strong><p style="margin:8px 0 0">Límite de gracia: <strong>${escape(graceEndsDate)}</strong> (${escape(daysLeftLabel)})</p></div><p style="margin-top:24px"><a href="https://vendame.app/mi-tienda/suscripcion" style="display:inline-block;background:#5e17eb;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Actualizar pago o renovar</a></p></td></tr></table></body></html>`,
    };
  }

  if (
    job.email_kind === "canceled_by_user" ||
    job.email_kind === "grace_expired_day10"
  ) {
    const isExpired = job.email_kind === "grace_expired_day10";
    const effectiveDate = formatDateLaPaz(
      isExpired ? p.grace_ends_at : p.ends_at,
    );
    const hiddenCount = Number(p.products_hidden ?? 0);
    const headline = isExpired
      ? "Tu suscripción Véndame Pro finalizó"
      : "Cancelaste la renovación automática";
    const bodyMessage = isExpired
      ? `Finalizó el periodo de gracia de 10 días para ${storeName} sin registrarse la renovación, por lo que tu tienda volvió al Plan Gratis.`
      : `Confirmamos que desactivamos la renovación automática de ${planName} para ${storeName}. No se realizarán más cobros al finalizar tu periodo actual.`;
    const extraNote = isExpired
      ? hiddenCount > 0
        ? `Tus productos más recientes siguen visibles dentro del cupo gratuito y ${hiddenCount} producto(s) excedente(s) pasaron a oculto de forma segura.`
        : "Tu catálogo continúa activo dentro del cupo del Plan Gratis."
      : `Seguirás disfrutando de todos tus beneficios Pro hasta el ${effectiveDate}. Puedes reactivar la renovación cuando gustes antes de esa fecha.`;
    const subject = isExpired
      ? "Tu suscripción Véndame Pro ha finalizado"
      : "Confirmación de cancelación de renovación · Véndame Pro";

    if (templates.canceled) {
      return {
        from: sender,
        to: [job.recipient],
        subject,
        template: {
          id: templates.canceled,
          variables: {
            STORE_NAME: escape(storeName),
            PLAN_NAME: escape(planName),
            HEADLINE: headline,
            BODY_MESSAGE: escape(bodyMessage),
            EFFECTIVE_DATE: escape(effectiveDate),
            EXTRA_NOTE: escape(extraNote),
          },
        },
      };
    }

    return {
      from: sender,
      to: [job.recipient],
      subject,
      text: `${headline}\n\n${bodyMessage}\nFecha efectiva: ${effectiveDate}\n${extraNote}\nVer suscripción: https://vendame.app/mi-tienda/suscripcion`,
      html: `<!doctype html><html lang="es"><body style="margin:0;background:#f5f0fc;font-family:Arial,sans-serif;color:#271438;text-align:center"><table role="presentation" style="max-width:580px;width:100%;margin:32px auto;background:#fff;border-radius:20px;padding:32px"><tr><td><img src="https://vendame.app/brand/isotipo.png" width="48" height="48" alt="Vendame"><h1 style="font-size:26px">${escape(headline)}</h1><p>${escape(bodyMessage)}</p><div style="background:#f3edff;padding:20px;border-radius:14px"><strong style="color:#5e17eb">${escape(storeName)} · ${escape(planName)}</strong><p style="margin:8px 0 0">Fecha efectiva: <strong>${escape(effectiveDate)}</strong></p></div><p style="margin-top:16px">${escape(extraNote)}</p><p style="margin-top:24px"><a href="https://vendame.app/mi-tienda/suscripcion" style="display:inline-block;background:#5e17eb;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Ver mi suscripción</a></p></td></tr></table></body></html>`,
    };
  }

  // refund_completed or refund_pending
  const isPending = job.email_kind === "refund_pending";
  const refundAmount = formatMoney(p.refund_amount, p.currency);
  const hiddenCount = Number(p.products_hidden ?? 0);
  const headline = isPending
    ? "Recibimos tu solicitud de reembolso"
    : "Tu reembolso fue procesado";
  const bodyMessage = isPending
    ? `Tu solicitud de reembolso para ${storeName} quedó en revisión administrativa por el historial reciente de reembolsos. Te avisaremos en cuanto sea resuelta.`
    : `Procesamos tu reembolso de ${planName} para ${storeName}. El monto volverá a tu método de pago original según los plazos de tu banco (generalmente 5 a 10 días hábiles).`;
  const statusNote = isPending
    ? "Mientras la solicitud está en revisión, nuestro equipo verificará los detalles del pago."
    : hiddenCount > 0
      ? `Tu suscripción Pro fue cancelada de inmediato y ${hiddenCount} producto(s) excedente(s) pasaron a oculto para ajustarse al Plan Gratis.`
      : "Tu suscripción Pro fue cancelada de inmediato y tu tienda volvió al Plan Gratis.";
  const subject = isPending
    ? "Solicitud de reembolso en revisión · Véndame Pro"
    : `Reembolso confirmado (${refundAmount}) · Véndame Pro`;

  if (templates.refund) {
    return {
      from: sender,
      to: [job.recipient],
      subject,
      template: {
        id: templates.refund,
        variables: {
          STORE_NAME: escape(storeName),
          PLAN_NAME: escape(planName),
          HEADLINE: headline,
          BODY_MESSAGE: escape(bodyMessage),
          REFUND_AMOUNT: escape(refundAmount),
          STATUS_NOTE: escape(statusNote),
        },
      },
    };
  }

  return {
    from: sender,
    to: [job.recipient],
    subject,
    text: `${headline}\n\n${bodyMessage}\nMonto: ${refundAmount}\n${statusNote}\nMi suscripción: https://vendame.app/mi-tienda/suscripcion`,
    html: `<!doctype html><html lang="es"><body style="margin:0;background:#f5f0fc;font-family:Arial,sans-serif;color:#271438;text-align:center"><table role="presentation" style="max-width:580px;width:100%;margin:32px auto;background:#fff;border-radius:20px;padding:32px"><tr><td><img src="https://vendame.app/brand/isotipo.png" width="48" height="48" alt="Vendame"><h1 style="font-size:26px">${escape(headline)}</h1><p>${escape(bodyMessage)}</p><div style="background:#f3edff;padding:20px;border-radius:14px"><strong style="font-size:20px;color:#5e17eb">${escape(refundAmount)}</strong><p style="margin:8px 0 0">${escape(storeName)} · ${escape(planName)}</p></div><p style="margin-top:16px">${escape(statusNote)}</p></td></tr></table></body></html>`,
  };
}

export async function deliverProLifecycleEmail(
  job: ProLifecycleEmailJob,
  sender: string,
  templates: ProTemplateIds,
  apiKey: string,
  fetcher = fetch,
) {
  return sendResendEmail({
    createMessage: () => buildProLifecycleEmail(job, sender, templates),
    apiKey,
    idempotencyKey: `pro-lifecycle/${job.id}`,
    fetcher,
  });
}

export async function sameSecret(received: string, expected: string) {
  if (!expected || !received) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(received)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}
