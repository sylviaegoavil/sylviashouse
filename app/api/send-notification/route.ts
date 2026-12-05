/**
 * POST /api/send-notification — sends a notification email through Resend.
 * Body: { type: 'request_created' | 'request_reviewed', data: { title?, message?, ... } }
 *
 * Requires a signed-in user. Recipients are NOT taken from the request: it always
 * goes to the alert recipients configured in "Alertas por correo" (or the fallback),
 * so this endpoint can't be used to email arbitrary addresses.
 */

import { NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { createServiceRoleSupabaseClient } from "@/lib/supabase-server";
import { esc, sendMail, MailConfigError } from "@/lib/mailer";
import { configFromRow, recipientsOf } from "@/lib/vigencias-mail";

const TITLES: Record<string, string> = {
  request_created: "Nueva solicitud de personal",
  request_reviewed: "Solicitud de personal revisada",
};

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    if (!ctx) return Response.json({ error: "No autorizado" }, { status: 401 });

    const body = await request.json().catch(() => null);
    const type = String(body?.type ?? "");
    if (!TITLES[type]) return Response.json({ error: "Tipo de notificación no válido" }, { status: 400 });
    const data = (body?.data ?? {}) as Record<string, unknown>;

    // Recipients from the saved config (service role: readonly users can't read it via RLS).
    const supabase = createServiceRoleSupabaseClient();
    const { data: row } = await supabase
      .from("documentos_alertas_config")
      .select("destinatarios, dias_aviso, recordatorio_vencido, resumen_semanal")
      .eq("id", 1)
      .maybeSingle();
    const to = recipientsOf(configFromRow(row));

    const title = TITLES[type];
    const lines = Object.entries(data)
      .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
      .map(([k, v]) => [k, String(v)] as const);
    const html = `<div style="font-family:Arial,sans-serif;color:#34201A">
      <h2 style="font-family:Georgia,serif;font-weight:400">${esc(title)}</h2>
      <p>Por ${esc(ctx.profile.full_name || ctx.profile.email)}</p>
      <table style="border-collapse:collapse;font-size:14px">${lines
        .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#8A7366">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`)
        .join("")}</table></div>`;
    const text = [title, `Por ${ctx.profile.full_name || ctx.profile.email}`, ...lines.map(([k, v]) => `${k}: ${v}`)].join("\n");

    const { id } = await sendMail({ to, subject: `Sylvia's House · ${title}`, html, text });
    return Response.json({ success: true, id });
  } catch (error) {
    if (error instanceof MailConfigError) return Response.json({ error: error.message }, { status: 503 });
    console.error("Error in POST /api/send-notification:", error);
    return Response.json({ error: "No se pudo enviar la notificación" }, { status: 502 });
  }
}
