/**
 * GRUNDFOS — shared types and pure helpers (periods, identifiers, settlement).
 * Safe to import from client and server code.
 */

export type Grupo = "gpe" | "externo" | "lider";
export type IdTipo = "telefono" | "handle";
export type Origen = "txt" | "manual";

export const GRUPOS: { value: Grupo; label: string; hint: string }[] = [
  { value: "gpe", label: "GPE", hint: "Con DNI" },
  { value: "externo", label: "Externo", hint: "Sin DNI" },
  { value: "lider", label: "Líderes", hint: "No se cobran" },
];

export const GRUPO_LABEL: Record<Grupo, string> = { gpe: "GPE", externo: "Externo", lider: "Líderes" };

export interface Identificador { id?: string; tipo: IdTipo; valor: string }

export interface Persona {
  id: string;
  nombre: string;
  dni: string | null;
  grupo: Grupo;
  cargo: string | null;
  activo: boolean;
  identificadores: Identificador[];
}

export interface Racion {
  id: string;
  persona_id: string;
  fecha: string; // YYYY-MM-DD
  cantidad: number;
  origen: Origen;
  nota: string | null;
}

export interface Producto {
  id: string;
  periodo: string;
  nombre: string;
  cantidad: number;
  costo_unitario: number;
  /** Optional day and note of a loose extra ("Pedidos manuales"). */
  fecha?: string | null;
  nota?: string | null;
}

export interface GrundfosConfig {
  precio_almuerzo: number;
  valor_descuento: number;
  igv_pct: number;
}

export const DEFAULT_CONFIG: GrundfosConfig = { precio_almuerzo: 15, valor_descuento: 3.54, igv_pct: 18 };
export const CANASTA_DEFAULT = { nombre: "Canasta de frutas", costo_unitario: 30 };

// ─── Dates (pure YYYY-MM-DD arithmetic in UTC) ──────────────────────────────

export function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}
export function parseISO(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export function addDays(s: string, n: number): string {
  const d = parseISO(s);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}
/** 0 = Sunday … 6 = Saturday */
export function weekday(s: string): number {
  return parseISO(s).getUTCDay();
}
export function isBusinessDay(s: string): boolean {
  const w = weekday(s);
  return w >= 1 && w <= 5;
}
export function prevBusinessDay(s: string): string {
  let d = addDays(s, -1);
  while (!isBusinessDay(d)) d = addDays(d, -1);
  return d;
}
export function nextBusinessDay(s: string): string {
  let d = addDays(s, 1);
  while (!isBusinessDay(d)) d = addDays(d, 1);
  return d;
}
/** Valid YYYY-MM-DD for a real calendar day? */
export function isValidDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
export function isoOf(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
/** "2026-11-03" → "03/11" */
export function ddmm(s: string): string {
  return `${s.slice(8, 10)}/${s.slice(5, 7)}`;
}

// ─── Settlement periods: 16th of previous month → 15th of the closing month ──

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

/** periodo "2026-11" → { start: "2026-10-16", end: "2026-11-15" } */
export function periodRange(periodo: string): { start: string; end: string } {
  const [y, m] = periodo.split("-").map(Number);
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  return { start: isoOf(prevY, prevM, 16), end: isoOf(y, m, 15) };
}

export function isValidPeriodo(p: string | null | undefined): p is string {
  return !!p && /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
}

/** Period that contains a date: day ≥ 16 belongs to the next month's period. */
export function periodoOf(date: string): string {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7)), d = Number(date.slice(8, 10));
  if (d <= 15) return `${y}-${String(m).padStart(2, "0")}`;
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function shiftPeriodo(p: string, n: number): string {
  const [y, m] = p.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** "Nov 2026" */
export function periodoLabel(p: string): string {
  const [y, m] = p.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
/** "16/10 – 15/11" */
export function periodoRangeLabel(p: string): string {
  const { start, end } = periodRange(p);
  return `${ddmm(start)} – ${ddmm(end)}`;
}

/** Every date of the period (inclusive). */
export function periodDates(p: string): string[] {
  const { start, end } = periodRange(p);
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

export function inPeriod(date: string, p: string): boolean {
  const { start, end } = periodRange(p);
  return date >= start && date <= end;
}

/** Current period for "today" in Lima. */
export function currentPeriodo(now: Date = new Date()): string {
  const lima = new Date(now.getTime() - 5 * 3600 * 1000);
  return periodoOf(toISO(lima));
}

// ─── WhatsApp identifiers ────────────────────────────────────────────────────

function stripAccents(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Does this sender look like a phone number (unsaved contact)? */
export function looksLikePhone(raw: string): boolean {
  const t = raw.replace(/[‎‏‪-‮]/g, "").trim();
  return /^\+?[\d\s\-().]{7,}$/.test(t) && (t.match(/\d/g)?.length ?? 0) >= 7;
}

/** Phone → digits only, Peruvian 51 prefix removed when it leaves 9 digits. */
export function normalizePhone(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("51")) d = d.slice(2);
  return d;
}

/** Handle / contact name → lowercase, no "~"/"@", no accents, single spaces. */
export function normalizeHandle(raw: string): string {
  return stripAccents(raw.replace(/[‎‏‪-‮]/g, ""))
    .replace(/^[\s~@]+/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function normalizeIdentifier(tipo: IdTipo, valor: string): string {
  return tipo === "telefono" ? normalizePhone(valor) : normalizeHandle(valor);
}

/** WhatsApp sender → identifier (tipo + normalized value). */
export function senderIdentifier(sender: string): Identificador {
  return looksLikePhone(sender)
    ? { tipo: "telefono", valor: normalizePhone(sender) }
    : { tipo: "handle", valor: normalizeHandle(sender) };
}

export function idKey(i: Identificador): string {
  return `${i.tipo}:${i.valor}`;
}

// ─── Settlement ──────────────────────────────────────────────────────────────

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Charged lunches: GPE + Externo rations (Líderes go at 0). */
export function almuerzosCobrables(personas: Pick<Persona, "id" | "grupo">[], raciones: Pick<Racion, "persona_id" | "cantidad">[]): number {
  const cobrable = new Set(personas.filter((p) => p.grupo === "gpe" || p.grupo === "externo").map((p) => p.id));
  return raciones.reduce((a, r) => a + (cobrable.has(r.persona_id) ? Number(r.cantidad) : 0), 0);
}

export function liquidacion(almuerzosCobrables: number, productos: Pick<Producto, "cantidad" | "costo_unitario">[], cfg: GrundfosConfig) {
  const almuerzosMonto = round2(almuerzosCobrables * cfg.precio_almuerzo);
  const productosMonto = round2(productos.reduce((a, p) => a + Number(p.cantidad) * Number(p.costo_unitario), 0));
  const subtotal = round2(almuerzosMonto + productosMonto);
  const igv = round2(subtotal * (cfg.igv_pct / 100));
  const total = round2(subtotal + igv);
  return { almuerzosMonto, productosMonto, subtotal, igv, total };
}

export function money(n: number): string {
  const [ent, dec] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}S/ ${ent.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${dec}`;
}
