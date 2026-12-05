/**
 * GET /api/cron/vigencias — daily Vigencias alert (Vercel Cron, see vercel.json).
 *
 * Protected like /api/keep-alive: Vercel sends "Authorization: Bearer <CRON_SECRET>";
 * without CRON_SECRET everything is rejected (fails closed).
 *
 * Sends ONE summary email when something is due today (threshold days, due today,
 * overdue reminders). Nothing to report → no email. On Mondays, if enabled, it also
 * sends the weekly summary. `?dry=1` returns what would be sent without sending.
 */

import { createServiceRoleSupabaseClient } from "@/lib/supabase-server";
import { sendMail } from "@/lib/mailer";
import {
  buildEmail, configFromRow, isWeeklyDay, limaToday, recipientsOf, selectDaily, selectWeekly,
} from "@/lib/vigencias-mail";
import { isoDate, type Documento } from "@/lib/documentos";

export const dynamic = "force-dynamic";

const COLUMNS = "id, tipo_documento, asegurado, dni, compania_seguro, numero_poliza, inicio_vigencia, fin_vigencia";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }
  const dry = new URL(request.url).searchParams.get("dry") === "1";

  try {
    // Service role: the cron has no user session and the tables are admin-only (RLS).
    const supabase = createServiceRoleSupabaseClient();
    const [docsRes, cfgRes] = await Promise.all([
      supabase.from("documentos").select(COLUMNS).limit(10000),
      supabase.from("documentos_alertas_config")
        .select("destinatarios, dias_aviso, recordatorio_vencido, resumen_semanal")
        .eq("id", 1)
        .maybeSingle(),
    ]);
    if (docsRes.error) throw new Error(`documentos: ${docsRes.error.message}`);
    if (cfgRes.error) throw new Error(`documentos_alertas_config: ${cfgRes.error.message}`);

    const docs = (docsRes.data ?? []) as Documento[];
    const cfg = configFromRow(cfgRes.data);
    const to = recipientsOf(cfg);
    const today = limaToday();

    const daily = selectDaily(docs, cfg, today);
    const weekly = cfg.resumen_semanal && isWeeklyDay(today) ? selectWeekly(docs, cfg, today) : [];

    const result = {
      date: isoDate(today),
      to,
      daily: { count: daily.length, sent: false as boolean, id: "" },
      weekly: { due: cfg.resumen_semanal && isWeeklyDay(today), count: weekly.length, sent: false as boolean, id: "" },
      dry,
    };

    // No empty emails.
    if (daily.length > 0 && !dry) {
      const { id } = await sendMail({ to, ...buildEmail(daily, { kind: "daily", today, cfg }) });
      result.daily = { ...result.daily, sent: true, id };
    }
    if (weekly.length > 0 && !dry) {
      const { id } = await sendMail({ to, ...buildEmail(weekly, { kind: "weekly", today, cfg }) });
      result.weekly = { ...result.weekly, sent: true, id };
    }

    console.log("cron vigencias:", JSON.stringify({ ...result, to: to.length }));
    return Response.json({ ok: true, ...result });
  } catch (err) {
    console.error("cron vigencias: error:", err);
    return Response.json({ ok: false, error: err instanceof Error ? err.message : "Error" }, { status: 500 });
  }
}
