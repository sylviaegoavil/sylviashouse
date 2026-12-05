/**
 * Vigencias alert emails: which documents to report today and the email body.
 * Server-only (used by the daily cron and the "Enviar correo de prueba" button).
 */

import {
  DEFAULT_ALERTAS, FALLBACK_RECIPIENT, cleanAlertas, fmtLong, parseDate, toView,
  type AlertasConfig, type DocView, type Documento,
} from "./documentos";
import { esc } from "./mailer";

export function recipientsOf(cfg: AlertasConfig): string[] {
  return cfg.destinatarios.length ? cfg.destinatarios : [FALLBACK_RECIPIENT];
}

/** Config row from Supabase (or the defaults: 30/15/7/1, daily reminder, weekly summary). */
export function configFromRow(row: Record<string, unknown> | null | undefined): AlertasConfig {
  return row ? cleanAlertas(row) : DEFAULT_ALERTAS;
}

// ─── Lima date ───────────────────────────────────────────────────────────────

/** Today's date in Peru as a local-midnight Date (the server runs in UTC). */
export function limaToday(now: Date = new Date()): Date {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return parseDate(ymd);
}

// ─── Selection ───────────────────────────────────────────────────────────────

export type Reason = "threshold" | "today" | "overdue";
export interface AlertItem { doc: DocView; reason: Reason }

/**
 * Daily alert: documents exactly at a threshold today (days left ∈ dias_aviso),
 * those due today (always notified) and overdue ones per the reminder setting
 * (diario = every day, semanal = every 7 days after expiry, no = never).
 */
export function selectDaily(docs: Documento[], cfg: AlertasConfig, today: Date): AlertItem[] {
  const out: AlertItem[] = [];
  for (const d of docs) {
    const v = toView(d, today, cfg);
    if (v.days > 0 && cfg.dias_aviso.includes(v.days)) out.push({ doc: v, reason: "threshold" });
    else if (v.days === 0) out.push({ doc: v, reason: "today" });
    else if (v.days < 0) {
      const due = cfg.recordatorio_vencido === "diario" || (cfg.recordatorio_vencido === "semanal" && -v.days % 7 === 0);
      if (due) out.push({ doc: v, reason: "overdue" });
    }
  }
  return out.sort((a, b) => a.doc.days - b.doc.days);
}

/** Weekly summary: everything overdue or due within the next 30 days. */
export function selectWeekly(docs: Documento[], cfg: AlertasConfig, today: Date): AlertItem[] {
  return docs
    .map((d) => toView(d, today, cfg))
    .filter((v) => v.days <= 30)
    .sort((a, b) => a.days - b.days)
    .map((doc) => ({ doc, reason: doc.days < 0 ? "overdue" : doc.days === 0 ? "today" : "threshold" }));
}

/** Weekly summary goes out on Mondays (Peru). */
export function isWeeklyDay(today: Date): boolean {
  return today.getDay() === 1;
}

// ─── Email ───────────────────────────────────────────────────────────────────

interface Group { title: string; color: string; bg: string; items: AlertItem[] }

function groupByUrgency(items: AlertItem[]): Group[] {
  const groups: Group[] = [
    { title: "Vencidos", color: "#B3261E", bg: "#FCE4DE", items: [] },
    { title: "Vencen hoy o en los próximos 7 días", color: "#A9412A", bg: "#FCE9DF", items: [] },
    { title: "Vencen en 8 a 15 días", color: "#A9412A", bg: "#FCE9DF", items: [] },
    { title: "Vencen en 16 a 30 días", color: "#8A5A12", bg: "#FBF0D9", items: [] },
    { title: "Vencen en más de 30 días", color: "#3F6536", bg: "#E7F0E1", items: [] },
  ];
  for (const it of items) {
    const d = it.doc.days;
    groups[d < 0 ? 0 : d <= 7 ? 1 : d <= 15 ? 2 : d <= 30 ? 3 : 4].items.push(it);
  }
  return groups.filter((g) => g.items.length > 0);
}

function daysText(d: DocView): string {
  if (d.days < 0) return `venció hace ${-d.days} ${d.days === -1 ? "día" : "días"}`;
  if (d.days === 0) return "vence hoy";
  return `en ${d.days} ${d.days === 1 ? "día" : "días"}`;
}

function appUrl(): string | null {
  const explicit = process.env.APP_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return prod ? `https://${prod}` : null;
}

export interface Email { subject: string; html: string; text: string }

export function buildEmail(
  items: AlertItem[],
  opts: { kind: "daily" | "weekly"; today: Date; test?: boolean }
): Email {
  const overdue = items.filter((i) => i.doc.days < 0).length;
  const upcoming = items.length - overdue;
  const prefix = opts.test ? "[Prueba] " : "";
  const parts = [
    upcoming ? `${upcoming} ${upcoming === 1 ? "documento por vencer" : "documentos por vencer"}` : "",
    overdue ? `${overdue} ${overdue === 1 ? "vencido" : "vencidos"}` : "",
  ].filter(Boolean);
  const subject = opts.kind === "weekly"
    ? `${prefix}Vigencias MITS · Resumen semanal · ${parts.join(" · ") || "todo al día"}`
    : `${prefix}Vigencias MITS · ${parts.join(" · ") || "todo al día"}`;

  const intro = opts.kind === "weekly"
    ? "Resumen semanal: documentos vencidos y los que vencen en los próximos 30 días."
    : "Estos documentos llegan hoy a un aviso de vencimiento.";
  const url = appUrl();
  const groups = groupByUrgency(items);

  const th = "padding:8px 10px;text-align:left;font-size:11px;font-weight:600;color:#8A7366;text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid #EEE3D8";
  const td = "padding:9px 10px;font-size:13px;color:#34201A;border-bottom:1px solid #F3EAE1;vertical-align:top";
  const tables = groups.map((g) => `
    <tr><td style="padding:18px 0 6px">
      <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${g.bg};color:${g.color};font-size:12px;font-weight:700">${esc(g.title)} · ${g.items.length}</span>
    </td></tr>
    <tr><td>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;table-layout:fixed;background:#FFFFFF;border:1px solid #EEE3D8;border-radius:12px">
        <tr><th style="${th};width:26%">Persona</th><th style="${th};width:20%">Tipo</th><th style="${th};width:16%">Compañía</th><th style="${th};width:20%">N° póliza / contrato</th><th style="${th};width:18%">Vence</th></tr>
        ${g.items.map(({ doc: d }) => `
        <tr>
          <td style="${td}"><strong>${esc(d.asegurado)}</strong><br><span style="color:#8A7366;font-size:12px">DNI ${esc(d.dni)}</span></td>
          <td style="${td}">${esc(d.label)}</td>
          <td style="${td}">${esc(d.compania_seguro ?? "—")}</td>
          <td style="${td};font-family:Consolas,monospace;font-size:12px;word-break:break-all">${esc(d.numero_poliza ?? "—")}</td>
          <td style="${td};white-space:nowrap"><strong>${esc(fmtLong(d.fin))}</strong><br><span style="color:${g.color};font-size:12px;font-weight:700">${esc(daysText(d))}</span></td>
        </tr>`).join("")}
      </table>
    </td></tr>`).join("");

  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#FBF6F0;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FBF6F0"><tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:720px">
      ${opts.test ? `<tr><td style="padding:10px 14px;margin-bottom:12px;border-radius:10px;background:#FBF0D9;color:#8A5A12;font-size:13px">Correo de prueba enviado desde "Alertas por correo". Los avisos reales los envía el sistema cada mañana.</td></tr>` : ""}
      <tr><td style="padding:16px 0 4px;font-family:Georgia,serif;font-size:22px;color:#2B1A14">Sylvia's House · Vigencias</td></tr>
      <tr><td style="font-size:14px;color:#4A342B;line-height:1.5">${esc(intro)}</td></tr>
      ${tables}
      ${url ? `<tr><td style="padding:22px 0 6px"><a href="${esc(url)}/vigencias" style="display:inline-block;padding:11px 18px;border-radius:10px;background:#C24E33;color:#FFFFFF;font-size:14px;font-weight:600;text-decoration:none">Ver documentos</a></td></tr>` : ""}
      <tr><td style="padding:14px 0 0;font-size:11px;color:#8A7366">Recibes este aviso porque estás en la lista de alertas de Sylvia's House. Se configura en "Alertas por correo".</td></tr>
    </table>
  </td></tr></table></body></html>`;

  const text = [
    opts.test ? "[CORREO DE PRUEBA]\n" : "",
    intro,
    ...groups.map((g) => [
      `\n${g.title} (${g.items.length})`,
      ...g.items.map(({ doc: d }) =>
        `- ${d.asegurado} (DNI ${d.dni}) · ${d.label} · ${d.compania_seguro ?? "—"} · N° ${d.numero_poliza ?? "—"} · vence ${fmtLong(d.fin)} (${daysText(d)})`),
    ].join("\n")),
    url ? `\nVer documentos: ${url}/vigencias` : "",
  ].join("\n");

  return { subject, html, text };
}
