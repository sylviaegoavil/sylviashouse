/**
 * Documentos / Vigencias — shared types and the computed fields.
 *
 * Only the dates are stored. Days left, status and next alert are computed
 * when displayed (from fin_vigencia and today), never saved.
 */

export interface Documento {
  id: string;
  tipo_documento: string;
  asegurado: string;
  dni: string;
  compania_seguro: string | null; // COMPAÑÍA DE SEGUROS
  numero_poliza: string | null;   // N° PÓLIZA / N° CONTRATO (or plate)
  inicio_vigencia: string | null; // YYYY-MM-DD
  fin_vigencia: string;           // YYYY-MM-DD
  created_at?: string;
  updated_at?: string;
}

export type DocumentoInput = Omit<Documento, "id" | "created_at" | "updated_at">;

export type RecordatorioVencido = "diario" | "semanal" | "no";

export interface AlertasConfig {
  destinatarios: string[];
  dias_aviso: number[];
  recordatorio_vencido: RecordatorioVencido;
  resumen_semanal: boolean;
}

/** Thresholds used when no configuration is saved: 30/15/7/1 days and the due date. */
export const DEFAULT_ALERTAS: AlertasConfig = {
  destinatarios: [],
  dias_aviso: [30, 15, 7, 1],
  recordatorio_vencido: "diario",
  resumen_semanal: true,
};

/** Recipient used when none are configured in "Alertas por correo". */
export const FALLBACK_RECIPIENT = "sylvia.egoavil@outlook.com";

/** Chips offered on "Alertas por correo". */
export const DIAS_AVISO_OPCIONES = [90, 60, 30, 15, 7, 1];

// ─── Status buckets ───────────────────────────────────────────────────────────

export type Bucket = "venc" | "pronto" | "prox" | "ok";
export const BUCKET_ORDER: Bucket[] = ["venc", "pronto", "prox", "ok"];

export const BUCKETS: Record<Bucket, {
  card: string;   // triage card label
  pill: string;   // status pill
  group: string;  // heading in the grouped view
  bg: string;
  fg: string;
  bar: string;
}> = {
  venc:   { card: "Vencidos",         pill: "Vencido",    group: "Vencidos",                       bg: "#FCE4DE", fg: "#B3261E", bar: "#D9472F" },
  pronto: { card: "Vence en 30 días", pill: "Por vencer", group: "Vencen en los próximos 30 días", bg: "#FCE9DF", fg: "#A9412A", bar: "#E07A4F" },
  prox:   { card: "De 31 a 60 días",  pill: "Próximo",    group: "Vencen en 31 a 60 días",         bg: "#FBF0D9", fg: "#8A5A12", bar: "#D9A441" },
  ok:     { card: "A tiempo",         pill: "A tiempo",   group: "A tiempo · más de 60 días",      bg: "#E7F0E1", fg: "#3F6536", bar: "#7FA571" },
};

export function bucketOf(days: number): Bucket {
  return days < 0 ? "venc" : days <= 30 ? "pronto" : days <= 60 ? "prox" : "ok";
}

// ─── Dates (local, day precision) ────────────────────────────────────────────

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
export const MES_LARGO = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre"];

export function parseDate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function diffDays(a: Date, b: Date): number {
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

export function startOfToday(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** "05/12/2026" */
export function fmtLong(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

/** "11 dic" (adds the year when it isn't the current one). */
export function fmtShort(d: Date, today: Date): string {
  return `${d.getDate()} ${MES[d.getMonth()]}${d.getFullYear() !== today.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}

// ─── Document types (free text in DB; known ones get a nicer label + icon) ───

export type DocIconKey =
  | "contrato" | "salud" | "pension" | "vida" | "policiales" | "penales"
  | "ambiente" | "sso" | "examen" | "soat" | "otro";

interface KnownType { match: RegExp; label: string; short: string; icon: DocIconKey }

const KNOWN_TYPES: KnownType[] = [
  { match: /CONTRATO/, label: "Contrato de trabajo", short: "Contrato", icon: "contrato" },
  { match: /SCTR.*SALUD/, label: "SCTR Salud", short: "SCTR Salud", icon: "salud" },
  { match: /SCTR.*PENSI/, label: "SCTR Pensión", short: "SCTR Pensión", icon: "pension" },
  { match: /VIDA\s*LEY|SCTR.*VIDA/, label: "SCTR Vida Ley", short: "SCTR Vida", icon: "vida" },
  { match: /POLICIA/, label: "Antecedentes policiales", short: "Ant. policiales", icon: "policiales" },
  { match: /PENAL/, label: "Antecedentes penales", short: "Ant. penales", icon: "penales" },
  { match: /MEDIO\s*AMBIENTE/, label: "Inducción medio ambiente", short: "Ind. medio amb.", icon: "ambiente" },
  { match: /\bSSO\b|SEGURIDAD/, label: "Inducción SSO", short: "Ind. SSO", icon: "sso" },
  { match: /EXAMEN|EMO\b|MEDICO/, label: "Examen médico ocupacional", short: "Examen médico", icon: "examen" },
  { match: /SOAT/, label: "SOAT", short: "SOAT", icon: "soat" },
];

/** Uppercase, no accents, single spaces: how tipo_documento is compared and stored. */
export function normalizeTipo(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
}

function known(tipo: string): KnownType | undefined {
  const n = normalizeTipo(tipo);
  return KNOWN_TYPES.find((k) => k.match.test(n));
}

export function tipoLabel(tipo: string): string {
  return known(tipo)?.label ?? tipo;
}

export function tipoShort(tipo: string): string {
  return known(tipo)?.short ?? tipo;
}

export function tipoIcon(tipo: string): DocIconKey {
  return known(tipo)?.icon ?? "otro";
}

/** Suggestions for the "Tipo de documento" field (stored as typed, uppercased). */
export const TIPO_SUGERENCIAS = [
  "CONTRATO DE TRABAJO", "SCTR SALUD", "SCTR PENSIÓN", "SCTR VIDA LEY",
  "ANTECEDENTES POLICIALES", "ANTECEDENTES PENALES", "INDUCCIÓN MEDIO AMBIENTE",
  "INDUCCIÓN SSO", "EXAMEN MÉDICO OCUPACIONAL", "SOAT",
];

// ─── Computed view of a document ─────────────────────────────────────────────

export interface DocView extends Documento {
  ini: Date | null;
  fin: Date;
  days: number;           // fin_vigencia − today
  bucket: Bucket;
  label: string;          // pretty type
  icon: DocIconKey;
  iniS: string;
  finS: string;
  finShort: string;
  elapsed: number;        // 0..1 of the validity period already elapsed
  daysN: string;          // |days|
  daysL: string;          // "días" / "día" / "días vencido"
  next: string;           // next alert label
}

/**
 * Next alert: the first threshold date (N days before fin) from today on;
 * else the due date itself; overdue → reminder per configuration.
 */
export function nextAlert(fin: Date, days: number, today: Date, cfg: AlertasConfig): string {
  if (days < 0) {
    if (cfg.recordatorio_vencido === "no") return "Sin recordatorios";
    return cfg.recordatorio_vencido === "diario" ? "Mañana · recordatorio diario" : "En 7 días · recordatorio semanal";
  }
  if (days === 0) return "Hoy · día de vencimiento";
  const thresholds = [...cfg.dias_aviso].sort((a, b) => b - a);
  const n = thresholds.find((t) => addDays(fin, -t) >= today);
  if (n === undefined) return `${fmtShort(fin, today)} · día de vencimiento`;
  const when = addDays(fin, -n);
  return `${diffDays(when, today) === 0 ? "Hoy" : fmtShort(when, today)} · ${n === 1 ? "1 día antes" : `${n} días antes`}`;
}

export function toView(d: Documento, today: Date, cfg: AlertasConfig): DocView {
  const fin = parseDate(d.fin_vigencia);
  const ini = d.inicio_vigencia ? parseDate(d.inicio_vigencia) : null;
  const days = diffDays(fin, today);
  const span = ini ? Math.max(1, diffDays(fin, ini)) : 365;
  const from = ini ?? addDays(fin, -365);
  const elapsed = Math.min(1, Math.max(0, diffDays(today, from) / span));
  return {
    ...d,
    ini,
    fin,
    days,
    bucket: bucketOf(days),
    label: tipoLabel(d.tipo_documento),
    icon: tipoIcon(d.tipo_documento),
    iniS: ini ? fmtLong(ini) : "—",
    finS: fmtLong(fin),
    finShort: fmtShort(fin, today),
    elapsed,
    daysN: String(Math.abs(days)),
    daysL: days < 0 ? (days === -1 ? "día vencido" : "días vencido") : days === 1 ? "día" : "días",
    next: nextAlert(fin, days, today, cfg),
  };
}

// ─── Validation (API + forms) ────────────────────────────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Cleans and validates a document payload. Returns the row or an error message. */
export function cleanDocumento(raw: Record<string, unknown>): { ok: true; value: DocumentoInput } | { ok: false; error: string } {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
  const tipo = str(raw.tipo_documento).toUpperCase().replace(/\s+/g, " ");
  const asegurado = str(raw.asegurado).toUpperCase().replace(/\s+/g, " ");
  const dni = str(raw.dni);
  // "NA", "N/A", "-" or empty → null (as in the Excel).
  const opt = (v: unknown) => {
    const t = str(v).replace(/\s+/g, " ");
    return !t || /^(N\/?A|-+|—)$/i.test(t) ? null : t;
  };
  const compania_seguro = opt(raw.compania_seguro)?.toUpperCase() ?? null;
  const numero_poliza = opt(raw.numero_poliza);
  const ini = str(raw.inicio_vigencia) || null;
  const fin = str(raw.fin_vigencia);
  if (!tipo) return { ok: false, error: "Falta el tipo de documento" };
  if (!asegurado) return { ok: false, error: "Falta el titular" };
  if (!dni) return { ok: false, error: "Falta el DNI / C.E." };
  if (!DATE_RE.test(fin) || isNaN(parseDate(fin).getTime())) return { ok: false, error: "Fecha de fin de vigencia inválida" };
  if (ini !== null && (!DATE_RE.test(ini) || isNaN(parseDate(ini).getTime()))) return { ok: false, error: "Fecha de inicio de vigencia inválida" };
  if (ini !== null && ini > fin) return { ok: false, error: "El fin de vigencia debe ser posterior al inicio" };
  return { ok: true, value: { tipo_documento: tipo, asegurado, dni, compania_seguro, numero_poliza, inicio_vigencia: ini, fin_vigencia: fin } };
}

export function cleanAlertas(raw: Record<string, unknown>): AlertasConfig {
  const mails = Array.isArray(raw.destinatarios) ? raw.destinatarios : [];
  const dias = Array.isArray(raw.dias_aviso) ? raw.dias_aviso : [];
  const rec = raw.recordatorio_vencido;
  return {
    destinatarios: [...new Set(mails.map((m) => String(m).trim().toLowerCase()).filter((m) => /^\S+@\S+\.\S+$/.test(m)))],
    dias_aviso: [...new Set(dias.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 365))].sort((a, b) => b - a),
    recordatorio_vencido: rec === "semanal" || rec === "no" ? rec : "diario",
    resumen_semanal: raw.resumen_semanal !== false,
  };
}

// ─── Excel import (POST /api/documentos/import) ──────────────────────────────

export interface DocImportRow extends DocumentoInput {
  sheet: string;
  rowNumber: number;
}

export interface DocImportPreview {
  nuevos: DocImportRow[];
  duplicados: DocImportRow[];
  errores: { sheet: string; rowNumber: number; error: string }[];
}

/** Suggestions for "Compañía de seguros" (stored uppercased, as typed). */
export const COMPANIA_SUGERENCIAS = ["LA POSITIVA", "PACÍFICO", "RIMAC", "MAPFRE", "INTERSEGURO", "SANITAS"];
