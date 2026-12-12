import { sendResendEmail } from "../_shared/resend.mjs";

const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
export function quotaEmail(job) {
  const remaining = Math.max(0, job.quota_limit - job.used_count);
  const headline = remaining
    ? "Tu tienda está cerca de llenar su cupo"
    : "Tu tienda alcanzó su cupo de productos";
  const usage = `Tienes ${job.used_count} productos activos en ${job.store_name}. Tu cupo gratuito permite ${job.quota_limit}.`;
  const availability = remaining
    ? `Puedes activar ${remaining} producto${remaining === 1 ? "" : "s"} más con tu cupo actual.`
    : "Puedes pausar publicaciones para liberar espacio antes de activar otras.";
  if (job.template_id) {
    return {
      from: job.sender,
      to: [job.recipient],
      subject: headline,
      template: {
        id: job.template_id,
        variables: {
          HEADLINE: headline,
          STORE_NAME: escape(job.store_name),
          USED_COUNT: job.used_count,
          QUOTA_LIMIT: job.quota_limit,
          AVAILABILITY: availability,
        },
      },
    };
  }
  const promotion = job.promote_pro
    ? "Si necesitas ampliar tu cupo, puedes pasar a Vendame Pro. Consulta los planes y precios vigentes: https://vendame.app/pro"
    : "";
  return {
    from: job.sender,
    to: [job.recipient],
    subject: headline,
    text: `${headline}\n${usage}\n${availability}\nGestionar mis productos: https://vendame.app/mi-tienda/productos\n${promotion}\nRecibes este aviso por el uso del cupo de tu tienda. Ayuda: contact@vendame.app`,
    html: `<!doctype html><html lang="es"><body style="margin:0;background:#f5f0fc;font-family:Arial,sans-serif;color:#271438"><table role="presentation" style="max-width:580px;width:100%;margin:32px auto;background:white;border-radius:20px;padding:36px"><tr><td><img src="https://vendame.app/brand/isotipo.png" width="54" height="54" alt="Vendame"><h1 style="font-size:28px;line-height:1.2">${escape(headline)}</h1><p style="line-height:1.8">${escape(usage)}</p><div style="background:#f3edff;padding:22px;border-radius:12px"><strong style="font-size:26px;color:#5e17eb">${job.used_count} / ${job.quota_limit}</strong><p style="line-height:1.6">${escape(availability)}</p></div><p style="padding:16px 0"><a href="https://vendame.app/mi-tienda/productos" style="color:#5e17eb">Gestionar mis productos →</a></p>${job.promote_pro ? '<hr style="border:0;border-top:1px solid #eee4f6"><h2 style="font-size:21px">Dale más espacio a tu negocio con Pro</h2><p style="line-height:1.8;color:#756281">Si necesitas ampliar tu cupo, puedes pasar a Vendame Pro.</p><p><a href="https://vendame.app/pro" style="display:inline-block;background:#5e17eb;color:white;padding:15px 24px;border-radius:10px;text-decoration:none">Conocer Vendame Pro</a></p>' : ""}<p style="font-size:12px;line-height:1.7;color:#8c7a96">Este aviso informa sobre el uso del cupo de tu tienda. Ayuda: <a href="mailto:contact@vendame.app">contact@vendame.app</a></p></td></tr></table></body></html>`,
  };
}
export async function deliverQuotaEmail(job, apiKey, fetcher = fetch) {
  return sendResendEmail({
    createMessage: () => quotaEmail(job),
    apiKey,
    idempotencyKey: `free-quota/${job.id}`,
    fetcher,
  });
}
export async function sameSecret(received, expected) {
  if (!expected || !received) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(received)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const left = new Uint8Array(a),
    right = new Uint8Array(b);
  let difference = 0;
  for (let index = 0; index < left.length; index++)
    difference |= left[index] ^ right[index];
  return difference === 0;
}
