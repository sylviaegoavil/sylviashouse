/**
 * POST /api/documentos/alertas/test — "Enviar correo de prueba" (admin only).
 * Sends a sample alert with the current documents (overdue + next 30 days) to the
 * configured recipients (or the fallback address). Marked as a test.
 */

import { sendMail, MailConfigError } from "@/lib/mailer";
import { requireDocumentosAdmin, dbError } from "@/lib/documentos-server";
import { buildEmail, configFromRow, limaToday, recipientsOf, selectWeekly } from "@/lib/vigencias-mail";
import { toView, type Documento } from "@/lib/documentos";
import { logAudit } from "@/lib/audit";

const COLUMNS = "id, tipo_documento, asegurado, dni, compania_seguro, numero_poliza, inicio_vigencia, fin_vigencia";

export async function POST() {
  const auth = await requireDocumentosAdmin();
  if (!auth.ok) return auth.response;

  const [docsRes, cfgRes] = await Promise.all([
    auth.supabase.from("documentos").select(COLUMNS).limit(10000),
    auth.supabase.from("documentos_alertas_config")
      .select("destinatarios, dias_aviso, recordatorio_vencido, resumen_semanal")
      .eq("id", 1)
      .maybeSingle(),
  ]);
  if (docsRes.error) return dbError(docsRes.error);
  if (cfgRes.error) return dbError(cfgRes.error);

  const cfg = configFromRow(cfgRes.data);
  const to = recipientsOf(cfg);
  const today = limaToday();
  const docs = (docsRes.data ?? []) as Documento[];
  // Overdue + next 30 days; if nothing is that close, the 5 next to expire as a sample.
  let items = selectWeekly(docs, cfg, today);
  if (items.length === 0) {
    items = docs
      .map((d) => toView(d, today, cfg))
      .sort((a, b) => a.days - b.days)
      .slice(0, 5)
      .map((doc) => ({ doc, reason: "threshold" as const }));
  }
  const email = buildEmail(items, { kind: "daily", today, cfg, test: true });

  try {
    const { id } = await sendMail({ to, ...email });
    await logAudit("test_alert_email", "documentos_alertas_config", undefined, { to: to.length, docs: items.length, by: auth.ctx.profile.email });
    return Response.json({ ok: true, id, to, count: items.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "No se pudo enviar";
    return Response.json({ error: msg }, { status: err instanceof MailConfigError ? 503 : 502 });
  }
}
