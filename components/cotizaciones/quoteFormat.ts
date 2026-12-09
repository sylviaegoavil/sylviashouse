/**
 * Presentation helpers shared by the quote PDF and the live web preview.
 * They only format values that already exist (no totals are computed here).
 */

// ── Formatting helpers (presentation only; values come from props) ────────
export function fmtNum(n: number) {
  const [ent, dec] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}${ent.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${dec}`;
}
export function fmt(n: number, sym: string) { return `${sym} ${fmtNum(n)}`; }
export function fmtQty(n: number) { return Number.isInteger(n) ? String(n) : n.toString(); }

export function formatDate(d: string) {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

/** "7 días" → issue date + 7, shown as dd/mm. Anything else → null. */
export function validUntil(issueDate: string, offerValidity: string): string | null {
  const m = /^\s*(\d{1,3})\s*d[ií]as?\b/i.exec(offerValidity ?? "");
  const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(issueDate ?? "");
  if (!m || !p) return null;
  const d = new Date(Date.UTC(+p[1], +p[2] - 1, +p[3] + Number(m[1])));
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ── Amount in words ("Son: … con 50/100 soles") ───────────────────────────
const U = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez",
  "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis",
  "veintisiete", "veintiocho", "veintinueve"];
const D = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const C = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos",
  "setecientos", "ochocientos", "novecientos"];
const w99 = (n: number) => (n < 30 ? U[n] : D[Math.floor(n / 10)] + (n % 10 ? " y " + U[n % 10] : ""));
const w999 = (n: number) =>
  n === 100 ? "cien" : n > 100 ? C[Math.floor(n / 100)] + (n % 100 ? " " + w99(n % 100) : "") : w99(n);
const apocope = (t: string) => t.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
function words(n: number): string {
  if (n === 0) return "cero";
  const mill = Math.floor(n / 1_000_000);
  const thou = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const out: string[] = [];
  if (mill) out.push(mill === 1 ? "un millón" : apocope(words(mill)) + " millones");
  if (thou) out.push(thou === 1 ? "mil" : apocope(w999(thou)) + " mil");
  if (rest) out.push(w999(rest));
  return out.join(" ");
}
export function amountInWords(total: number, currency: string) {
  const cents = Math.round(Math.abs(total) * 100);
  const ent = Math.floor(cents / 100);
  const w = words(ent);
  const unit = currency === "USD" ? "dólares americanos" : "soles";
  return `Son: ${w.charAt(0).toUpperCase()}${w.slice(1)} con ${String(cents % 100).padStart(2, "0")}/100 ${unit}`;
}

/** "Menú · Sylvia's House": product type and brand, shown under the description. */
export function itemDetail(it: { productType?: string | null; brandName?: string | null }) {
  return [it.productType, it.brandName].map(x => (x ?? "").trim()).filter(Boolean).join(" · ");
}

export function bankLine(b: { cuenta?: string; cci?: string; moneda?: string }) {
  return [b.cuenta ? `Cta. ${b.cuenta}` : "", b.cci ? `CCI ${b.cci}` : "", b.moneda].filter(Boolean).join(" · ");
}

/**
 * Brand row: every logo gets the same height and its natural width, and all of
 * them fit on ONE line. The height is the largest that makes
 * sum(widths) + minimum gaps <= available width, capped at maxH.
 */
export function brandRowLayout(ratios: number[], width: number, maxH: number, minGap: number) {
  const n = ratios.length;
  if (n === 0) return { h: 0, widths: [] as number[] };
  const total = ratios.reduce((a, r) => a + r, 0);
  const h = Math.min(maxH, (width - minGap * (n - 1)) / total);
  return { h, widths: ratios.map(r => r * h) };
}

/** Width/height of a PNG or JPEG data URL (null when it can't be read). */
export function dataUrlRatio(dataUrl: string): number | null {
  try {
    const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    const bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
    const at = (i: number) => bin.charCodeAt(i) & 0xff;
    const u16 = (i: number) => (at(i) << 8) | at(i + 1);
    const u32 = (i: number) => ((at(i) << 24) >>> 0) + (at(i + 1) << 16) + (at(i + 2) << 8) + at(i + 3);
    if (at(0) === 0x89 && bin.slice(1, 4) === "PNG") {
      const w = u32(16), h = u32(20);
      return w > 0 && h > 0 ? w / h : null;
    }
    if (at(0) === 0xff && at(1) === 0xd8) {
      let i = 2;
      while (i + 9 < bin.length) {
        if (at(i) !== 0xff) { i++; continue; }
        const m = at(i + 1);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          const h = u16(i + 5), w = u16(i + 7);
          return w > 0 && h > 0 ? w / h : null;
        }
        i += 2 + u16(i + 2);
      }
    }
  } catch { /* unreadable → caller falls back */ }
  return null;
}
