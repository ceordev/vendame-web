import { createClient } from "npm:@supabase/supabase-js@2";
import {
  deliverProLifecycleEmail,
  sameSecret,
  type ProLifecycleEmailJob,
  type ProTemplateIds,
} from "./email.ts";

Deno.serve(async (request) => {
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

  if (!["GET", "POST"].includes(request.method)) {
    return reply({ error: "Method not allowed" }, 405);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    return reply({ error: "PRO_EMAIL_NOT_CONFIGURED" }, 503);
  }

  const service = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const [runtime, mail] = await Promise.all([
      service.rpc("free_quota_email_runtime_config"),
      service.rpc("account_deletion_runtime_config"),
    ]);

    const apiKey = Deno.env.get("RESEND_API_KEY") || mail.data?.resend_api_key;
    const sender =
      Deno.env.get("PRO_EMAIL_FROM") ||
      Deno.env.get("WELCOME_EMAIL_FROM") ||
      Deno.env.get("QUOTA_EMAIL_FROM") ||
      Deno.env.get("ACCOUNT_DELETION_EMAIL_FROM") ||
      mail.data?.email_from;
    const secret = runtime.data?.dispatch_secret;

    const templates: ProTemplateIds = {
      welcome: (Deno.env.get("PRO_EMAIL_WELCOME_TEMPLATE_ID") ?? "").trim() || null,
      paymentFailed:
        (Deno.env.get("PRO_EMAIL_PAYMENT_FAILED_TEMPLATE_ID") ?? "").trim() || null,
      canceled:
        (Deno.env.get("PRO_EMAIL_CANCELED_TEMPLATE_ID") ?? "").trim() || null,
      refund: (Deno.env.get("PRO_EMAIL_REFUND_TEMPLATE_ID") ?? "").trim() || null,
    };

    if (request.method === "GET") {
      return reply({
        configured: !runtime.error && Boolean(secret && apiKey && sender),
        templates: {
          welcome: Boolean(templates.welcome),
          paymentFailed: Boolean(templates.paymentFailed),
          canceled: Boolean(templates.canceled),
          refund: Boolean(templates.refund),
        },
      });
    }

    if (
      !(await sameSecret(
        request.headers.get("x-pro-email-secret") || "",
        secret || "",
      ))
    ) {
      return reply({ error: "Unauthorized" }, 401);
    }

    if (!apiKey || !sender) {
      return reply({ error: "PRO_EMAIL_NOT_CONFIGURED" }, 503);
    }

    const jobsRes = await service.rpc("claim_pro_lifecycle_emails", {
      p_limit: 10,
    });
    if (jobsRes.error) throw jobsRes.error;

    const jobs = (jobsRes.data || []) as ProLifecycleEmailJob[];
    let processed = 0;

    for (const job of jobs) {
      const result = await deliverProLifecycleEmail(
        job,
        sender,
        templates,
        apiKey,
      );
      const rec = await service.rpc("record_pro_lifecycle_email", {
        p_id: job.id,
        p_lease_token: job.lease_token,
        p_result: result,
      });
      if (rec.error) throw rec.error;
      processed++;
      if (processed < jobs.length) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }

    return reply({ processed });
  } catch {
    return reply({ error: "PRO_EMAIL_RETRY_PENDING" }, 503);
  }
});
