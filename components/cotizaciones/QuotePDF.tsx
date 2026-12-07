"use client";

import React from "react";
import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
  Svg,
  Path,
} from "@react-pdf/renderer";

export interface QuoteItem {
  id: string;
  position: number;
  quantity: number;
  productType: string;
  brandName: string;
  description: string;
  unitPrice: number;
  lineTotal: number;
}

export interface BankAccount {
  banco: string;
  cuenta: string;
  cci: string;
  moneda: string;
}

export interface CompanyData {
  company_name: string;
  trade_name?: string | null;
  ruc: string;
  address?: string | null;
  district?: string | null;
  phone?: string | null;
  email?: string | null;
  advisor_name?: string | null;
  advisor_role?: string | null;
  advisor_phone?: string | null;
  bank_accounts: BankAccount[];
}

export interface BrandLogo {
  name: string;
  logoBase64: string | null;
}

export interface QuotePDFProps {
  quoteNumber: string;
  issueDate: string;
  currency: string;
  company: CompanyData;
  logoBase64: string | null;
  brandLogos?: BrandLogo[];
  clientRuc: string;
  clientBusinessName: string;
  clientAddress: string;
  clientAttention: string;
  clientPhone: string;
  clientEmail: string;
  reference: string;
  paymentTerms: string;
  deliveryTime: string;
  offerValidity: string;
  deliveryPlace: string;
  items: QuoteItem[];
  subtotal: number;
  igv: number;
  total: number;
}

// ── Palette (design/cotizaciones · 3a/3b) ──────────────────────────────────
const INK        = "#2B1A14";
const TH_BG      = "#3A2219";
const CORAL      = "#C24E33";
const CORAL_SOFT = "#E07A4F";
const PEACH      = "#F2A07F";
const CREAM      = "#FBF6F0";
const ZEBRA      = "#FDFAF6";
const MUTED      = "#8A7366";
const TEXT2      = "#6E5A50";
const TEXT3      = "#4A342B";
const LINE       = "#DCCBBC";
const ROW_LINE   = "#F1E7DD";
const BOX_LINE   = "#EADDD1";
const SOFT_LINE  = "#EFE6DD";
const ON_DARK    = "#FFF6EE";
const ON_DARK_2  = "#D9C6B6";
const FOOT_TEXT  = "#E9DACC";

// Built-in PDF fonts (no network needed to render).
const SANS  = "Helvetica";
const SANSB = "Helvetica-Bold";
const SERIF = "Times-Bold";
const MONO  = "Courier-Bold";

// ── Geometry (pt). The design is 794px wide → 1px = 0.75pt on A4. ─────────
const PAGE_W   = 595.28;
const PAGE_H   = 841.89;
const MX       = 36;                  // horizontal page margin (48px)
const INNER_W  = PAGE_W - MX * 2;     // ≈ 523pt
const FOOTER_H = 24;
const SAFETY   = 14;                  // slack so estimates never overflow a sheet

const COL = { n: 24, qty: 40, unit: 76, total: 80 } as const;
const CELL_PX = 7.5;
const CELL_PY = 7.5;
const DESC_W = INNER_W - 1.5 - COL.n - COL.qty - COL.unit - COL.total - CELL_PX * 2;

const LH = 1.3;                       // line-height used for estimated text
const F = {
  title: 9,     // item title
  detail: 8.25, // item detail
  small: 7.5,
  body: 9,
};

const s = StyleSheet.create({
  page: {
    fontFamily: SANS,
    fontSize: F.body,
    color: INK,
    backgroundColor: "#FFFFFF",
  },
  body: { minHeight: PAGE_H - FOOTER_H, flexDirection: "column" },

  // ── Full header (sheet 1) ───────────────────────────────────────────────
  hdr: {
    backgroundColor: INK,
    color: ON_DARK,
    paddingVertical: 19.5,
    paddingHorizontal: MX,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  hdrLeft: { flexDirection: "row", alignItems: "center", flex: 1, paddingRight: 14 },
  logoCircle: {
    width: 66, height: 66, borderRadius: 33, backgroundColor: "#FFFFFF",
    alignItems: "center", justifyContent: "center", marginRight: 12,
  },
  logoImg: { width: 58, height: 58, objectFit: "contain" },
  logoFallback: { fontFamily: SERIF, fontSize: 20, color: INK },
  brandName: { fontFamily: SERIF, fontSize: 17, color: ON_DARK },
  brandTag: { fontFamily: SANSB, fontSize: 7.5, color: PEACH, letterSpacing: 0.6, marginTop: 2 },
  hdrInfo: { fontSize: 8.25, color: ON_DARK_2, lineHeight: 1.5, marginTop: 4.5 },
  quoteBox: {
    borderWidth: 1.1, borderColor: CORAL_SOFT, borderRadius: 9,
    paddingVertical: 9, paddingHorizontal: 13.5, alignItems: "flex-end",
  },
  quoteTitle: { fontFamily: SERIF, fontSize: 19.5, color: ON_DARK },
  quoteNum: { fontFamily: MONO, fontSize: 10.5, color: PEACH, marginTop: 4.5 },
  quoteDate: { fontSize: 8.25, color: ON_DARK_2, marginTop: 1.5 },
  coral: { height: 4.5, backgroundColor: CORAL },

  // ── Compact header (sheet 2+) ───────────────────────────────────────────
  chdr: {
    backgroundColor: INK,
    paddingVertical: 10.5,
    paddingHorizontal: MX,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  clogoCircle: {
    width: 33, height: 33, borderRadius: 16.5, backgroundColor: "#FFFFFF",
    alignItems: "center", justifyContent: "center", marginRight: 9,
  },
  clogoImg: { width: 28.5, height: 28.5, objectFit: "contain" },
  cbrand: { fontFamily: SERIF, fontSize: 12, color: ON_DARK },
  csub: { fontSize: 7.5, color: ON_DARK_2, marginTop: 1 },
  cnum: { fontFamily: MONO, fontSize: 9.75, color: PEACH, textAlign: "right" },
  ccont: { fontSize: 7.5, color: ON_DARK_2, textAlign: "right", marginTop: 1.5 },
  ccoral: { height: 3, backgroundColor: CORAL },

  // ── Client block ────────────────────────────────────────────────────────
  client: {
    marginTop: 18, marginHorizontal: MX, padding: 13.5, borderRadius: 10.5,
    backgroundColor: CREAM, flexDirection: "row",
  },
  clientCol: { flex: 1.5, paddingRight: 21 },
  attnCol: { flex: 1 },
  label: { fontFamily: SANSB, fontSize: 7.5, letterSpacing: 0.75, color: MUTED, marginBottom: 2.25 },
  clientName: { fontFamily: SANSB, fontSize: 10.5, lineHeight: LH },
  clientMono: { fontFamily: "Courier", fontSize: 8.25, color: TEXT3, marginTop: 2.25 },
  clientSmall: { fontSize: 8.25, color: TEXT2, lineHeight: 1.45, marginTop: 2.25 },

  // ── Reference ───────────────────────────────────────────────────────────
  refWrap: { paddingTop: 15, paddingHorizontal: MX },
  refRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  refLeft: { flexDirection: "row", alignItems: "flex-end", flex: 1, paddingRight: 10 },
  refLabel: { fontFamily: SANSB, fontSize: 7.5, letterSpacing: 0.75, color: MUTED, marginRight: 7.5, marginBottom: 1.5 },
  refValue: { fontFamily: SANSB, fontSize: 11.25, color: CORAL, flex: 1, lineHeight: LH },
  refCurrency: { fontSize: 7.5, color: MUTED, marginBottom: 1.5 },
  intro: { fontSize: 9, color: TEXT2, marginTop: 4.5, lineHeight: LH },

  // ── Items table ─────────────────────────────────────────────────────────
  tableWrap: { paddingHorizontal: MX },
  table: { borderWidth: 0.75, borderColor: LINE, borderRadius: 7.5 },
  th: {
    flexDirection: "row", backgroundColor: TH_BG,
    borderTopLeftRadius: 6.75, borderTopRightRadius: 6.75,
  },
  thCell: { fontFamily: SANSB, fontSize: 9, color: ON_DARK, paddingVertical: 6.75, paddingHorizontal: CELL_PX },
  tr: { flexDirection: "row", borderTopWidth: 0.75, borderColor: ROW_LINE },
  td: { fontSize: 9, paddingVertical: CELL_PY, paddingHorizontal: CELL_PX, lineHeight: LH },
  tdN: { color: MUTED, textAlign: "center" },
  tdRight: { textAlign: "right" },
  itemTitle: { fontFamily: SANSB, fontSize: F.title, lineHeight: LH },
  itemDetail: { fontSize: F.detail, color: TEXT2, marginTop: 0.75, lineHeight: LH },
  contBar: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    paddingVertical: 7.5, paddingHorizontal: 9, borderTopWidth: 0.75, borderColor: LINE,
    backgroundColor: CREAM, borderBottomLeftRadius: 6.75, borderBottomRightRadius: 6.75,
  },
  vienenBar: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    paddingVertical: 6.75, paddingHorizontal: 9, backgroundColor: CREAM,
  },
  barText: { fontFamily: SANSB, fontSize: 8.25, color: TEXT2 },
  barAmountLabel: { fontSize: 9, color: MUTED },
  barAmount: { fontFamily: SANSB, fontSize: 9, marginLeft: 6 },

  // ── Conditions + totals ─────────────────────────────────────────────────
  sumRow: { paddingTop: 13.5, paddingHorizontal: MX, flexDirection: "row", alignItems: "flex-start" },
  condCol: { flex: 1, paddingRight: 21 },
  condBoxes: { flexDirection: "row", marginTop: 7.5 },
  condBox: {
    paddingVertical: 7.5, paddingHorizontal: 9,
    borderWidth: 0.75, borderColor: BOX_LINE, borderRadius: 7.5,
  },
  condLabel: { fontSize: 7.5, color: MUTED },
  condValue: { fontFamily: SANSB, fontSize: 9, marginTop: 1.5, lineHeight: LH },
  totCol: { width: 195 },
  totRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4.5, paddingHorizontal: 1.5 },
  totLabel: { fontSize: 9, color: TEXT2 },
  totValue: { fontSize: 9 },
  totalBox: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    marginTop: 7.5, paddingVertical: 9, paddingHorizontal: 10.5, borderRadius: 7.5,
    backgroundColor: CORAL,
  },
  totalLabel: { fontFamily: SANSB, fontSize: 9.75, color: "#FFFFFF" },
  totalValue: { fontFamily: SERIF, fontSize: 16.5, color: "#FFFFFF" },
  words: { fontSize: 7.5, color: MUTED, textAlign: "right", marginTop: 4.5, lineHeight: LH },

  // ── Advisor + banks ─────────────────────────────────────────────────────
  infoRow: { marginHorizontal: MX, flexDirection: "row" },
  infoBox: { padding: 10.5, borderRadius: 9, backgroundColor: CREAM },
  infoName: { fontFamily: SANSB, fontSize: 9.75, marginTop: 0.75 },
  infoSmall: { fontSize: 8.25, color: TEXT2, marginTop: 2.25, lineHeight: LH },
  bankRow: { flexDirection: "row", marginTop: 3, alignItems: "flex-start" },
  bankName: { fontFamily: SANSB, fontSize: 8.25, width: 62, lineHeight: LH },
  bankData: { fontFamily: "Courier", fontSize: 7.5, color: TEXT3, flex: 1, lineHeight: LH },

  // ── Brands ──────────────────────────────────────────────────────────────
  brands: {
    marginTop: 12, marginHorizontal: MX, paddingVertical: 9,
    borderTopWidth: 0.75, borderColor: SOFT_LINE,
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center",
  },
  brandCell: { width: INNER_W / 8, height: 28.5, paddingHorizontal: 3.75, alignItems: "center", justifyContent: "center" },
  brandImg: { maxHeight: 28.5, maxWidth: INNER_W / 8 - 7.5, objectFit: "contain" },

  // ── Footer ──────────────────────────────────────────────────────────────
  footer: {
    height: FOOTER_H,
    backgroundColor: INK, paddingHorizontal: MX,
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
  },
  footText: { fontSize: 7.5, color: FOOT_TEXT },
});

// ── Formatting helpers (presentation only; values come from props) ────────
function fmtNum(n: number) {
  const [ent, dec] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}${ent.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${dec}`;
}
function fmt(n: number, sym: string) { return `${sym} ${fmtNum(n)}`; }
function fmtQty(n: number) { return Number.isInteger(n) ? String(n) : n.toString(); }

function formatDate(d: string) {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

/** "7 días" → issue date + 7, shown as dd/mm. Anything else → null. */
function validUntil(issueDate: string, offerValidity: string): string | null {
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
function amountInWords(total: number, currency: string) {
  const cents = Math.round(Math.abs(total) * 100);
  const ent = Math.floor(cents / 100);
  const w = words(ent);
  const unit = currency === "USD" ? "dólares americanos" : "soles";
  return `Son: ${w.charAt(0).toUpperCase()}${w.slice(1)} con ${String(cents % 100).padStart(2, "0")}/100 ${unit}`;
}

// ── Text measuring (Helvetica AFM widths, per 1000 em) ─────────────────────
const LOWER_R = [556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500];
const LOWER_B = [556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500];
const UPPER   = [667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611];
const UPPER_B = [722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611];
function charW(ch: string, bold: boolean): number {
  const c = ch.normalize("NFD")[0] ?? ch;
  const code = c.charCodeAt(0);
  if (code >= 97 && code <= 122) return (bold ? LOWER_B : LOWER_R)[code - 97];
  if (code >= 65 && code <= 90) return (bold ? UPPER_B : UPPER)[code - 65];
  if (code >= 48 && code <= 57) return 556;
  if (" ,.;:'!|ijl".includes(c)) return 278;
  if ("()-/[]".includes(c)) return 333;
  if (c === "%" ) return 889;
  if (c === "@" ) return 1015;
  return 600;
}
function textW(t: string, size: number, bold: boolean) {
  let w = 0;
  for (const ch of t) w += charW(ch, bold);
  return (w / 1000) * size * 1.03;
}
/** Estimated number of wrapped lines for `text` in a box `width` pt wide. */
function lineCount(text: string, width: number, size: number, bold = false): number {
  if (!text) return 0;
  const avail = width * 0.97;
  const spaceW = textW(" ", size, bold);
  let lines = 0;
  for (const para of String(text).split(/\r?\n/)) {
    let n = 1, cur = 0;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let ww = textW(word, size, bold);
      if (cur > 0 && cur + spaceW + ww <= avail) { cur += spaceW + ww; continue; }
      if (cur > 0) { n++; cur = 0; }
      while (ww > avail) { ww -= avail; n++; }
      cur = ww;
    }
    lines += n;
  }
  return lines;
}
const lh = (size: number, lines: number, k = LH) => size * k * lines;

// ── Height estimates (pt) ──────────────────────────────────────────────────
function itemDetail(it: QuoteItem) {
  return [it.productType, it.brandName].map(x => (x ?? "").trim()).filter(Boolean).join(" · ");
}
function itemH(it: QuoteItem) {
  const t = lh(F.title, Math.max(1, lineCount(it.description, DESC_W, F.title, true)));
  const det = itemDetail(it);
  const d = det ? 0.75 + lh(F.detail, lineCount(det, DESC_W, F.detail)) : 0;
  return CELL_PY * 2 + t + d + 0.75;
}

const TABLE_TH_H  = 6.75 * 2 + F.body * 1.2 + 1;
const CONT_BAR_H  = 7.5 * 2 + F.body * 1.2 + 1.5;
const VIENEN_H    = 6.75 * 2 + F.body * 1.2 + 1;
const COMPACT_H   = 10.5 * 2 + 33 + 3;

function fullHeaderH(p: QuotePDFProps) {
  const hdr = 19.5 * 2 + 66 + 4.5;
  const leftW = (INNER_W - 27 - 21) * 0.6;
  const rightW = (INNER_W - 27 - 21) * 0.4;
  const left =
    lh(7.5, 1) + 2.25 +
    lh(10.5, Math.max(1, lineCount(p.clientBusinessName, leftW, 10.5, true))) +
    (p.clientRuc ? 2.25 + lh(8.25, 1) : 0) +
    (p.clientAddress ? 2.25 + lh(8.25, lineCount(p.clientAddress, leftW, 8.25), 1.45) : 0);
  const right =
    lh(7.5, 1) + 2.25 +
    lh(10.5, Math.max(1, lineCount(p.clientAttention || "—", rightW, 10.5, true))) +
    (p.clientPhone ? 2.25 + lh(8.25, lineCount(p.clientPhone, rightW, 8.25), 1.45) : 0) +
    (p.clientEmail ? 2.25 + lh(8.25, lineCount(p.clientEmail, rightW, 8.25), 1.45) : 0);
  const client = 18 + 13.5 * 2 + Math.max(left, right);
  const ref = 15 + lh(11.25, Math.max(1, lineCount(p.reference || "—", INNER_W - 150, 11.25, true)))
    + 4.5 + lh(9, 1);
  return hdr + client + ref;
}

function finalH(p: QuotePDFProps, conds: Cond[], hasAdvisor: boolean, brandCount: number) {
  // conditions + totals row
  const boxH = 7.5 * 2 + lh(7.5, 1) + 1.5 + 1.5;
  const rowBoxes = conds.filter(c => !c.wide);
  const wide = conds.filter(c => c.wide);
  const boxW = rowBoxes.length ? (INNER_W - 195 - 21 - 6 * (rowBoxes.length - 1)) / rowBoxes.length - 18 : 0;
  const rowH = rowBoxes.length
    ? boxH + Math.max(...rowBoxes.map(c => lh(9, Math.max(1, lineCount(c.value, boxW, 9, true)))))
    : 0;
  const wideH = wide.reduce((a, c) => a + 6 + boxH + lh(9, Math.max(1, lineCount(c.value, INNER_W - 195 - 21 - 18, 9, true))), 0);
  const left = conds.length ? lh(7.5, 1) + 7.5 + rowH + wideH : 0;
  const right = (4.5 * 2 + lh(9, 1)) * 2 + 7.5 + 9 * 2 + 16.5 * 1.25 + 4.5 + lh(7.5, 3);
  const sum = 13.5 + Math.max(left, right);
  // advisor + banks
  const banks = p.company.bank_accounts ?? [];
  const bankH = banks.length
    ? 10.5 * 2 + lh(7.5, 1) + banks.reduce((a, b) => a + 3 + lh(7.5, lineCount(bankLine(b), INNER_W * 0.6 - 21 - 62, 7.5)), 0)
    : 0;
  const advH = hasAdvisor ? 10.5 * 2 + lh(7.5, 1) + 13 + lh(8.25, 3) + 5 : 0;
  const info = banks.length || hasAdvisor ? 12 + Math.max(bankH, advH) : 0;
  const brandRows = Math.ceil(brandCount / 8);
  const brands = brandRows ? 12 + 9 * 2 + brandRows * 28.5 + 0.75 : 0;
  return sum + info + brands + 12;
}

function bankLine(b: BankAccount) {
  return [b.cuenta ? `Cta. ${b.cuenta}` : "", b.cci ? `CCI ${b.cci}` : "", b.moneda].filter(Boolean).join(" · ");
}

interface Cond { label: string; value: string; wide?: boolean }

// ── Pagination ─────────────────────────────────────────────────────────────
interface Sheet {
  items: QuoteItem[];
  firstIdx: number;      // global index of the first item on this sheet
  vienen: number | null; // running total carried in (null on sheet 1)
  vienenUpTo: number;    // last item number carried in
  van: number | null;    // running total carried out (null on the last sheet)
  isLast: boolean;
}

function paginate(p: QuotePDFProps, finalBlockH: number): Sheet[] {
  const items = p.items;
  const heights = items.map(itemH);
  const usable = PAGE_H - FOOTER_H - SAFETY;
  const sheets: Sheet[] = [];
  let i = 0;
  let running = 0;
  const round2 = (n: number) => Math.round(n * 100) / 100;

  for (let page = 0; page < 500; page++) {
    const first = page === 0;
    const top = first
      ? fullHeaderH(p) + 10.5 + TABLE_TH_H
      : COMPACT_H + 16.5 + TABLE_TH_H + VIENEN_H;
    const avail = usable - top;
    const rest = heights.slice(i);
    const restSum = rest.reduce((a, h) => a + h, 0);
    const vienen = first ? null : round2(running);
    const vienenUpTo = i;

    // Everything left (plus totals/conditions/banks/brands) fits → last sheet.
    if (restSum + finalBlockH <= avail || (rest.length === 0)) {
      sheets.push({ items: items.slice(i), firstIdx: i, vienen, vienenUpTo, van: null, isLast: true });
      break;
    }

    // Otherwise fill this sheet leaving room for the "Continúa / Van" bar.
    let used = 0, k = 0;
    while (i + k < items.length && used + heights[i + k] + CONT_BAR_H <= avail) {
      used += heights[i + k];
      k++;
    }
    if (k === 0 && i < items.length) k = 1; // a single oversized item still gets its own sheet
    const chunk = items.slice(i, i + k);
    running += chunk.reduce((a, it) => a + (Number(it.lineTotal) || 0), 0);
    sheets.push({ items: chunk, firstIdx: i, vienen, vienenUpTo, van: round2(running), isLast: false });
    i += k;
  }
  return sheets;
}

// ── Pieces ─────────────────────────────────────────────────────────────────
function Logo({ src, big }: { src: string | null; big: boolean }) {
  return (
    <View style={big ? s.logoCircle : s.clogoCircle}>
      {src
        ? <Image src={src} style={big ? s.logoImg : s.clogoImg} />
        : <Text style={[s.logoFallback, big ? {} : { fontSize: 11 }]}>SH</Text>}
    </View>
  );
}

function TableHeader() {
  return (
    <View style={s.th}>
      <Text style={[s.thCell, { width: COL.n, textAlign: "center" }]}>#</Text>
      <Text style={[s.thCell, { flex: 1 }]}>Descripción</Text>
      <Text style={[s.thCell, { width: COL.qty, textAlign: "right" }]}>Cant.</Text>
      <Text style={[s.thCell, { width: COL.unit, textAlign: "right" }]}>V. unitario</Text>
      <Text style={[s.thCell, { width: COL.total, textAlign: "right" }]}>V. venta</Text>
    </View>
  );
}

function ItemRow({ it, idx, sym }: { it: QuoteItem; idx: number; sym: string }) {
  const det = itemDetail(it);
  return (
    <View style={[s.tr, { backgroundColor: idx % 2 ? ZEBRA : "#FFFFFF" }]} wrap={false}>
      <Text style={[s.td, s.tdN, { width: COL.n }]}>{it.position}</Text>
      <View style={{ flex: 1, paddingVertical: CELL_PY, paddingHorizontal: CELL_PX }}>
        <Text style={s.itemTitle}>{it.description}</Text>
        {det ? <Text style={s.itemDetail}>{det}</Text> : null}
      </View>
      <Text style={[s.td, s.tdRight, { width: COL.qty }]}>{fmtQty(it.quantity)}</Text>
      <Text style={[s.td, s.tdRight, { width: COL.unit }]}>{fmt(it.unitPrice, sym)}</Text>
      <Text style={[s.td, s.tdRight, { width: COL.total, fontFamily: SANSB }]}>{fmt(it.lineTotal, sym)}</Text>
    </View>
  );
}

// ── Main component ─────────────────────────────────────────────────────────
export function QuotePDFDocument(props: QuotePDFProps) {
  const {
    quoteNumber, issueDate, currency, company, logoBase64, brandLogos,
    clientRuc, clientBusinessName, clientAddress, clientAttention,
    clientPhone, clientEmail, reference,
    paymentTerms, deliveryTime, offerValidity, deliveryPlace,
    items, subtotal, igv, total,
  } = props;

  const sym = currency === "USD" ? "US$" : "S/";
  const currencyLabel = currency === "USD" ? "Dólares Americanos" : "Nuevos Soles";
  const visibleBrands = (brandLogos ?? []).filter(b => b.logoBase64);
  const issue = formatDate(issueDate);
  const until = validUntil(issueDate, offerValidity);
  const hasAdvisor = Boolean(company.advisor_name || company.advisor_role || company.advisor_phone);
  const banks = company.bank_accounts ?? [];

  const conds: Cond[] = [
    { label: "Forma de pago", value: paymentTerms },
    { label: "Entrega", value: deliveryTime },
    { label: "Validez", value: offerValidity },
    { label: "Lugar de entrega", value: deliveryPlace, wide: true },
  ].filter(c => c.value && c.value.trim());

  const sheets = paginate(props, finalH(props, conds, hasAdvisor, visibleBrands.length));
  const N = sheets.length;
  const compactSub = [clientBusinessName, reference].filter(Boolean).join(" · ");
  const compactSubShort = compactSub.length > 95 ? compactSub.slice(0, 94) + "…" : compactSub;

  const companyLine1 = `${company.company_name} · RUC ${company.ruc}`;
  const companyLine2 = [
    company.address ? `${company.address}${company.district ? `, ${company.district}` : ""}` : "",
    company.phone ?? "",
  ].filter(Boolean).join(" · ");

  return (
    <Document title={`Cotización ${quoteNumber}`}>
      {sheets.map((sh, si) => (
        <Page key={si} size="A4" orientation="portrait" style={s.page}>
          <View style={s.body}>
            {si === 0 ? (
              <>
                {/* ── FULL HEADER ─────────────────────────────────────── */}
                <View style={s.hdr}>
                  <View style={s.hdrLeft}>
                    <Logo src={logoBase64} big />
                    <View style={{ flex: 1 }}>
                      <Text style={s.brandName}>Sylvia&apos;s House</Text>
                      <Text style={s.brandTag}>CONCESIONARIO DE ALIMENTOS</Text>
                      <Text style={s.hdrInfo}>
                        {companyLine1}
                        {companyLine2 ? `\n${companyLine2}` : ""}
                      </Text>
                    </View>
                  </View>
                  <View style={s.quoteBox}>
                    <Text style={s.quoteTitle}>Cotización</Text>
                    <Text style={s.quoteNum}>N° {quoteNumber}</Text>
                    <Text style={s.quoteDate}>
                      {issue}{until ? ` · válida hasta ${until}` : ""}
                    </Text>
                  </View>
                </View>
                <View style={s.coral} />

                {/* ── CLIENT + ATTENTION ──────────────────────────────── */}
                <View style={s.client}>
                  <View style={s.clientCol}>
                    <Text style={s.label}>CLIENTE</Text>
                    <Text style={s.clientName}>{clientBusinessName}</Text>
                    {clientRuc
                      ? <Text style={s.clientMono}>{clientRuc.length === 8 ? "DNI" : "RUC"} {clientRuc}</Text>
                      : null}
                    {clientAddress ? <Text style={s.clientSmall}>{clientAddress}</Text> : null}
                  </View>
                  <View style={s.attnCol}>
                    <Text style={s.label}>ATENCIÓN</Text>
                    <Text style={s.clientName}>{clientAttention || "—"}</Text>
                    {clientPhone ? <Text style={s.clientSmall}>{clientPhone}</Text> : null}
                    {clientEmail ? <Text style={s.clientSmall}>{clientEmail}</Text> : null}
                  </View>
                </View>

                {/* ── REFERENCE ───────────────────────────────────────── */}
                <View style={s.refWrap}>
                  <View style={s.refRow}>
                    <View style={s.refLeft}>
                      <Text style={s.refLabel}>REFERENCIA</Text>
                      <Text style={s.refValue}>{reference || "—"}</Text>
                    </View>
                    <Text style={s.refCurrency}>Moneda: {currencyLabel}</Text>
                  </View>
                  <Text style={s.intro}>
                    Estimados señores: en atención a su amable solicitud, nos es grato ofrecerles lo siguiente.
                  </Text>
                </View>
              </>
            ) : (
              <>
                {/* ── COMPACT HEADER ──────────────────────────────────── */}
                <View style={s.chdr}>
                  <View style={{ flexDirection: "row", alignItems: "center", flex: 1, paddingRight: 12 }}>
                    <Logo src={logoBase64} big={false} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.cbrand}>Sylvia&apos;s House</Text>
                      <Text style={s.csub}>{compactSubShort}</Text>
                    </View>
                  </View>
                  <View>
                    <Text style={s.cnum}>Cotización N° {quoteNumber}</Text>
                    <Text style={s.ccont}>Continuación · {issue}</Text>
                  </View>
                </View>
                <View style={s.ccoral} />
              </>
            )}

            {/* ── ITEMS TABLE ─────────────────────────────────────────── */}
            <View style={[s.tableWrap, { paddingTop: si === 0 ? 10.5 : 16.5 }]}>
              <View style={s.table}>
                {sh.items.length > 0 || si === 0 ? <TableHeader /> : null}
                {sh.vienen !== null ? (
                  <View style={[s.vienenBar, sh.items.length === 0
                    ? { borderRadius: 6.75 }
                    : { borderBottomWidth: 0.75, borderColor: LINE }]}>
                    <Text style={[s.barText, { fontFamily: SANS }]}>
                      Vienen de la hoja {si} · ítems 1 al {sh.vienenUpTo}
                    </Text>
                    <Text>
                      <Text style={[s.barAmountLabel, { color: CORAL }]}>Vienen  </Text>
                      <Text style={s.barAmount}>{fmt(sh.vienen, sym)}</Text>
                    </Text>
                  </View>
                ) : null}
                {sh.items.map((it, k) => (
                  <ItemRow key={it.id ?? `${sh.firstIdx + k}`} it={it} idx={sh.firstIdx + k} sym={sym} />
                ))}
                {sh.van !== null ? (
                  <View style={s.contBar}>
                    <View style={{ flexDirection: "row", alignItems: "center" }}>
                      <Text style={[s.barText, { fontFamily: SANS }]}>Continúa en la hoja {si + 2}</Text>
                      <Svg width={9} height={7} viewBox="0 0 12 10" style={{ marginLeft: 4 }}>
                        <Path d="M0 5 H10 M6 1 L10.5 5 L6 9" stroke={TEXT2} strokeWidth={1.6} fill="none" />
                      </Svg>
                    </View>
                    <Text>
                      <Text style={s.barAmountLabel}>Van  </Text>
                      <Text style={s.barAmount}>{fmt(sh.van, sym)}</Text>
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            {sh.isLast ? (
              <>
                {/* ── CONDITIONS + TOTALS ─────────────────────────────── */}
                <View style={s.sumRow} wrap={false}>
                  <View style={s.condCol}>
                    {conds.length > 0 ? (
                      <>
                        <Text style={s.label}>CONDICIONES COMERCIALES</Text>
                        {conds.some(c => !c.wide) ? (
                          <View style={s.condBoxes}>
                            {conds.filter(c => !c.wide).map((c, k) => (
                              <View key={c.label} style={[s.condBox, { flex: 1 }, k > 0 ? { marginLeft: 6 } : {}]}>
                                <Text style={s.condLabel}>{c.label}</Text>
                                <Text style={s.condValue}>{c.value}</Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                        {conds.filter(c => c.wide).map(c => (
                          <View key={c.label} style={[s.condBox, { marginTop: 6 }]}>
                            <Text style={s.condLabel}>{c.label}</Text>
                            <Text style={s.condValue}>{c.value}</Text>
                          </View>
                        ))}
                      </>
                    ) : null}
                  </View>
                  <View style={s.totCol}>
                    <View style={s.totRow}>
                      <Text style={s.totLabel}>
                        Subtotal ({items.length} {items.length === 1 ? "ítem" : "ítems"})
                      </Text>
                      <Text style={s.totValue}>{fmt(subtotal, sym)}</Text>
                    </View>
                    <View style={[s.totRow, { borderBottomWidth: 0.75, borderColor: SOFT_LINE }]}>
                      <Text style={s.totLabel}>IGV (18%)</Text>
                      <Text style={s.totValue}>{fmt(igv, sym)}</Text>
                    </View>
                    <View style={s.totalBox}>
                      <Text style={s.totalLabel}>Total</Text>
                      <Text style={s.totalValue}>{fmt(total, sym)}</Text>
                    </View>
                    <Text style={s.words}>{amountInWords(total, currency)}</Text>
                  </View>
                </View>

                <View style={{ flexGrow: 1 }} />

                {/* ── ADVISOR + BANKS ─────────────────────────────────── */}
                {hasAdvisor || banks.length > 0 ? (
                  <View style={[s.infoRow, { marginTop: 12 }]} wrap={false}>
                    {hasAdvisor ? (
                      <View style={[s.infoBox, { flex: 1, marginRight: banks.length ? 9 : 0 }]}>
                        <Text style={s.label}>ASESORA DE VENTAS</Text>
                        {company.advisor_name ? <Text style={s.infoName}>{company.advisor_name}</Text> : null}
                        {company.advisor_role ? <Text style={s.infoSmall}>{company.advisor_role}</Text> : null}
                        {company.advisor_phone || company.email ? (
                          <Text style={s.infoSmall}>
                            {[company.advisor_phone, company.email].filter(Boolean).join(" · ")}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                    {banks.length > 0 ? (
                      <View style={[s.infoBox, { flex: 1.6 }]}>
                        <Text style={s.label}>DATOS BANCARIOS</Text>
                        {banks.map((b, k) => (
                          <View key={k} style={s.bankRow}>
                            <Text style={s.bankName}>{b.banco}</Text>
                            <Text style={s.bankData}>{bankLine(b)}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* ── BRANDS ──────────────────────────────────────────── */}
                {visibleBrands.length > 0 ? (
                  <View style={s.brands} wrap={false}>
                    {visibleBrands.map(b => (
                      <View key={b.name} style={s.brandCell}>
                        <Image src={b.logoBase64!} style={s.brandImg} />
                      </View>
                    ))}
                  </View>
                ) : null}
                <View style={{ height: 12 }} />
              </>
            ) : null}
          </View>

          {/* ── FOOTER ────────────────────────────────────────────────── */}
          <View style={s.footer}>
            <Text style={s.footText}>Sylvia&apos;s House · Concesionario de alimentos</Text>
            <Text style={s.footText}>Cotización N° {quoteNumber} · Hoja {si + 1} de {N}</Text>
          </View>
        </Page>
      ))}
    </Document>
  );
}
