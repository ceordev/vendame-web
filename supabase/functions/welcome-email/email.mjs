import { sendResendEmail } from "../_shared/resend.mjs";

export function welcomeEmail(job) {
  const escape = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  const name = escape(job.display_name.trim().split(/\s+/)[0] || "");
  return {
    from: job.sender,
    to: [job.recipient],
    subject: "¡Bienvenido a Vendame!",
    text: `¡Te damos la bienvenida a Vendame!\nTu correo ya está confirmado. Descubre productos, conoce tiendas y conversa directamente con quienes venden.\nExplora el marketplace: https://vendame.app/explorar\n¿Quieres vender? Crea tu tienda: https://vendame.app/mi-tienda\nAyuda: contact@vendame.app`,
    html: `<!doctype html><html lang="es"><body style="margin:0;background:#f5f0fc;font-family:Arial,sans-serif;color:#271438"><table role="presentation" style="max-width:580px;width:100%;margin:32px auto;background:white;border-radius:20px;padding:36px"><tr><td><img src="https://vendame.app/brand/isotipo.png" width="54" height="54" alt="Vendame"><h1 style="font-size:30px;line-height:1.2">${name ? `Hola, ${name}.<br>` : ""}Qué bueno que estés aquí.</h1><p style="line-height:1.8;color:#756281">Tu correo ya está confirmado. Tu próxima compra, una conversación y nuevas tiendas por descubrir te esperan en Vendame.</p><p style="padding:20px 0"><a href="https://vendame.app/explorar" style="display:inline-block;background:#5e17eb;color:white;padding:15px 24px;border-radius:10px;text-decoration:none">Explorar Vendame</a></p><h2 style="font-size:19px">¿También tienes algo para vender?</h2><p style="line-height:1.8;color:#756281">Crea tu tienda con esta misma cuenta y comparte lo que ofreces con nuevos compradores.</p><a href="https://vendame.app/mi-tienda" style="color:#5e17eb">Crear mi tienda →</a><hr style="border:0;border-top:1px solid #eee4f6;margin:30px 0"><p style="font-size:12px;line-height:1.7;color:#8c7a96">Usa tu cuenta en la web y en las apps de Vendame.<br>¿Necesitas ayuda? <a href="mailto:contact@vendame.app">contact@vendame.app</a></p></td></tr></table></body></html>`,
  };
}
export async function deliverWelcome(job, apiKey, fetcher = fetch) {
  return sendResendEmail({
    createMessage: () => welcomeEmail(job),
    apiKey,
    idempotencyKey: `welcome/${job.user_id}`,
    fetcher,
  });
}
