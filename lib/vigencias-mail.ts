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

// ─── Email (design: design/correo-informativo · "Correo Alerta Vencimientos") ─
// Email-safe HTML: tables + inline styles, MSO conditionals for Outlook, a dark
// brand header with the logo (absolute URL) and the text name as fallback.

function appUrl(): string | null {
  const explicit = process.env.APP_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return prod ? `https://${prod}` : null;
}

/** "Sábado 5 de diciembre de 2026" (today is already the Peru date). */
function longDate(d: Date): string {
  const s = d.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1).replace(",", "");
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Plates (ABC-123) are shown as "Placa", anything else as "Póliza". */
function refLabel(numero: string): string {
  return /^[A-Z0-9]{3}-?\d{3}$/i.test(numero.trim()) ? `Placa ${numero}` : `Póliza ${numero}`;
}

function badge(d: DocView): string {
  if (d.days < 0) return `Hace ${plural(-d.days, "día", "días")}`;
  if (d.days === 0) return "Vence hoy";
  return `En ${plural(d.days, "día", "días")}`;
}

const F = "font-family:Arial,Helvetica,sans-serif;";

function docRows(items: AlertItem[], overdue: boolean): string {
  const bar = overdue ? "#D9472F" : "#E07A4F";
  const pillBg = overdue ? "#FCE4DE" : "#FCE9DF";
  const pillFg = overdue ? "#B3261E" : "#A9412A";
  return items.map(({ doc: d }, i) => {
    const first = i === 0, last = i === items.length - 1;
    const radius = first && last ? "12px 0 0 12px" : first ? "12px 0 0 0" : last ? "0 0 0 12px" : "0";
    const meta = [d.compania_seguro, d.numero_poliza ? refLabel(d.numero_poliza) : null].filter(Boolean).join(" · ");
    return `
        <tr>
          <td width="5" style="width:5px;background:${bar};border-radius:${radius};font-size:0;">&nbsp;</td>
          <td class="ln" style="padding:14px 16px;${F}${last ? "" : "border-bottom:1px solid #F1E7DD;"}">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
              <td valign="top">
                <div class="ink" style="font-size:15px;line-height:20px;font-weight:bold;color:#2B1A14;">${esc(d.label)}</div>
                <div class="mut" style="font-size:13px;line-height:19px;color:#5E4A40;">${esc(d.asegurado)} <span style="color:#8A7366;font-size:12px;">· DNI ${esc(d.dni)}</span></div>
                ${meta ? `<div class="mut" style="font-size:12px;line-height:18px;color:#8A7366;word-break:break-all;">${esc(meta)}</div>` : ""}
                <div class="mut" style="font-size:12px;line-height:18px;color:#8A7366;">${d.days < 0 ? "Venció" : "Vence"} el ${esc(fmtLong(d.fin))}</div>
              </td>
              <td valign="top" align="right" class="st" style="white-space:nowrap;padding-left:12px;">
                <span style="display:inline-block;background:${pillBg};color:${pillFg};font-size:12px;line-height:16px;font-weight:bold;padding:5px 10px;border-radius:999px;">${esc(badge(d))}</span>
              </td>
            </tr></table>
          </td>
        </tr>`;
  }).join("");
}

function section(title: string, items: AlertItem[], overdue: boolean): string {
  if (items.length === 0) return "";
  return `
    <tr><td class="px ${overdue ? "lr" : "lo"}" style="padding:24px 36px 8px 36px;${F}font-size:12px;line-height:16px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:${overdue ? "#B3261E" : "#A9412A"};">${title}</td></tr>
    <tr><td class="px" style="padding:0 36px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ln" style="border:1px solid ${overdue ? "#F1C9BF" : "#EADDD1"};border-radius:12px;">${docRows(items, overdue)}
      </table>
    </td></tr>`;
}

export interface Email { subject: string; html: string; text: string }

export function buildEmail(
  items: AlertItem[],
  opts: { kind: "daily" | "weekly"; today: Date; cfg: AlertasConfig; test?: boolean }
): Email {
  const overdue = items.filter((i) => i.doc.days < 0);
  const upcoming = items.filter((i) => i.doc.days >= 0);
  const total = items.length;
  const url = appUrl();
  const docsUrl = url ? `${url}/vigencias` : null;
  const cfgUrl = url ? `${url}/vigencias/alertas` : null;
  const logoUrl = url ? `${url}/email-logo.png` : null;
  const within30 = upcoming.every((i) => i.doc.days <= 30);

  const title = total === 1 ? "1 documento requiere tu atención" : `${total} documentos requieren tu atención`;
  const prefix = opts.test ? "[Prueba] " : "";
  const subject = `${prefix}Vigencias MITS · ${opts.kind === "weekly" ? "Resumen semanal · " : ""}${[
    upcoming.length ? plural(upcoming.length, "documento por vencer", "documentos por vencer") : "",
    overdue.length ? plural(overdue.length, "vencido", "vencidos") : "",
  ].filter(Boolean).join(" · ") || "todo al día"}`;

  const parts = [
    overdue.length ? (overdue.length === 1 ? "1 documento ya venció" : `${overdue.length} documentos ya vencieron`) : "",
    upcoming.length
      ? `${upcoming.length === 1 ? "1 vence" : `${upcoming.length} vencen`} ${within30 ? "en los próximos 30 días" : "próximamente"}`
      : "",
  ].filter(Boolean);
  const human = `Hola, ${parts.join(" y ")}. Renuévalos para que el personal pueda seguir ingresando a planta.`;
  const preheader = [
    parts.join(" y "),
    items.slice(0, 4).map((i) => i.doc.label).join(", "),
  ].filter(Boolean).join(": ");

  const days = [...opts.cfg.dias_aviso].sort((a, b) => b - a);
  const nextNote = days.length
    ? `Próximos avisos: ${days.slice(0, -1).join(", ")}${days.length > 1 ? " y " : ""}${days[days.length - 1]} ${days.length === 1 && days[0] === 1 ? "día" : "días"} antes, y el día del vencimiento.`
    : "Se avisa el día del vencimiento.";
  // The date is in the header; the card names the kind of email.
  const dateLine = opts.kind === "weekly" ? "Resumen semanal" : "Aviso diario de vencimientos";

  const button = docsUrl ? `
    <tr><td class="px" style="padding:28px 36px 8px 36px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td align="center" bgcolor="#C24E33" style="border-radius:12px;background:#C24E33;">
          <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${esc(docsUrl)}" style="height:46px;v-text-anchor:middle;width:250px;" arcsize="26%" stroke="f" fillcolor="#C24E33"><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">Ver y renovar documentos</center></v:roundrect><![endif]-->
          <!--[if !mso]><!--><a href="${esc(docsUrl)}" style="display:block;padding:13px 24px;${F}font-size:15px;line-height:20px;font-weight:bold;color:#FFFFFF;text-decoration:none;border-radius:12px;">Ver y renovar documentos</a><!--<![endif]-->
        </td>
      </tr></table>
    </td></tr>` : "";

  const html = `<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(title)}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style>
@media (max-width:620px){.w{width:100%!important}.px{padding-left:20px!important;padding-right:20px!important}.st{display:block!important;width:100%!important;text-align:left!important;padding:4px 0 0 0!important}.hn{font-size:24px!important}.hd{display:block!important;width:100%!important;text-align:left!important;padding-top:6px!important}}
@media (prefers-color-scheme:dark){.bg{background:#1F1512!important}.card{background:#2A1D18!important}.ink{color:#F4E9DF!important}.mut{color:#C9B6A8!important}.ln{border-color:#4A362D!important}.acc{color:#F08A6E!important}.lr{color:#FF8A7A!important}.lo{color:#F2A07F!important}}
</style>
</head>
<body style="margin:0;padding:0;background:#F3ECE4;">
<span style="display:none;font-size:1px;color:#F3ECE4;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${esc(preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background:#F3ECE4;">
<tr><td align="center" style="padding:32px 12px;">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="w" style="width:600px;max-width:600px;">

${opts.test ? `<tr><td style="padding:0 0 12px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#FBF0D9;border-radius:10px;padding:10px 16px;${F}font-size:13px;line-height:18px;color:#8A5A12;">Correo de prueba enviado desde "Alertas por correo". Los avisos reales se envían cada mañana.</td></tr></table></td></tr>` : ""}

<!-- Cabecera oscura de marca -->
<tr><td bgcolor="#2B1A14" style="background:#2B1A14;border-radius:16px 16px 0 0;padding:18px 32px;" class="px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
    <td valign="middle">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        ${logoUrl ? `<td valign="middle" style="padding-right:12px;"><img src="${esc(logoUrl)}" width="44" height="45" alt="Sylvia's House" style="display:block;width:44px;height:45px;border:0;border-radius:22px;background:#FBEFE6;"></td>` : ""}
        <td valign="middle">
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:26px;mso-line-height-rule:exactly;color:#FFF6EE;">Sylvia's House</div>
          <div style="${F}font-size:12px;line-height:16px;color:#D9C4B6;letter-spacing:0.5px;">Alerta de vigencias</div>
        </td>
      </tr></table>
    </td>
    <td valign="middle" align="right" class="hd" style="${F}font-size:12px;line-height:16px;color:#D9C4B6;white-space:nowrap;">${esc(longDate(opts.today))}</td>
  </tr></table>
</td></tr>

<!-- Tarjeta principal -->
<tr><td class="card" style="background:#FFFDFB;border-radius:0 0 16px 16px;border:1px solid #EADDD1;border-top:0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td height="6" style="height:6px;line-height:6px;font-size:6px;background:#C24E33;">&nbsp;</td></tr>
    <tr><td class="px" style="padding:30px 36px 8px 36px;">
      <p class="acc" style="margin:0 0 10px 0;${F}font-size:13px;line-height:18px;font-weight:bold;color:#B4472F;">${esc(dateLine)}</p>
      <h1 class="hn ink" style="margin:0;font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:28px;line-height:34px;mso-line-height-rule:exactly;color:#2B1A14;">${esc(title)}</h1>
      <p class="mut" style="margin:12px 0 0 0;${F}font-size:15px;line-height:23px;color:#5E4A40;">${esc(human)}</p>
    </td></tr>

    <!-- Resumen -->
    <tr><td class="px" style="padding:22px 36px 6px 36px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="50%" style="padding-right:6px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#FCE4DE;border-radius:12px;padding:14px 16px;${F}">
            <div style="font-family:Georgia,serif;font-size:30px;line-height:32px;color:#B3261E;">${overdue.length}</div>
            <div style="font-size:13px;line-height:18px;font-weight:bold;color:#8F1F18;">${overdue.length === 1 ? "Vencido" : "Vencidos"}</div>
          </td></tr></table>
        </td>
        <td width="50%" style="padding-left:6px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#FCE9DF;border-radius:12px;padding:14px 16px;${F}">
            <div style="font-family:Georgia,serif;font-size:30px;line-height:32px;color:#A9412A;">${upcoming.length}</div>
            <div style="font-size:13px;line-height:18px;font-weight:bold;color:#8A3522;">${within30 ? "Vencen en 30 días" : "Por vencer"}</div>
          </td></tr></table>
        </td>
      </tr></table>
    </td></tr>
${section("Vencido", overdue, true)}
${section("Por vencer", upcoming, false)}
${button}
    <tr><td class="px mut" style="padding:10px 36px 30px 36px;${F}font-size:13px;line-height:19px;color:#8A7366;">Cuando registres la renovación, los avisos de ese documento se detienen solos.</td></tr>
  </table>
</td></tr>

<!-- Pie -->
<tr><td class="px mut" style="padding:22px 32px 0 32px;${F}font-size:12px;line-height:18px;color:#8A7366;">
  Recibes este aviso porque estás en la lista de alertas de documentos de Sylvia's House. ${esc(nextNote)}<br><br>
  ${cfgUrl ? `<a href="${esc(cfgUrl)}" class="acc" style="color:#B4472F;text-decoration:underline;">Configurar alertas</a><br><br>` : ""}
  Sylvia's House · Concesionario de alimentos · Lima, Perú
</td></tr>

</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;

  const line = (d: DocView) =>
    `- ${d.label} · ${d.asegurado} (DNI ${d.dni})${d.compania_seguro ? ` · ${d.compania_seguro}` : ""}${d.numero_poliza ? ` · ${refLabel(d.numero_poliza)}` : ""} · ${d.days < 0 ? "venció" : "vence"} el ${fmtLong(d.fin)} (${badge(d)})`;
  const text = [
    opts.test ? "[CORREO DE PRUEBA]\n" : "",
    `Sylvia's House · Alerta de vigencias · ${longDate(opts.today)}`,
    "",
    title,
    human,
    overdue.length ? `\nVENCIDO\n${overdue.map((i) => line(i.doc)).join("\n")}` : "",
    upcoming.length ? `\nPOR VENCER\n${upcoming.map((i) => line(i.doc)).join("\n")}` : "",
    docsUrl ? `\nVer y renovar documentos: ${docsUrl}` : "",
    "\nCuando registres la renovación, los avisos de ese documento se detienen solos.",
    nextNote,
    cfgUrl ? `Configurar alertas: ${cfgUrl}` : "",
  ].filter((l) => l !== "").join("\n");

  return { subject, html, text };
}
