/**
 * GRUNDFOS — settlement Excel, same visual family as the ILM export
 * (mockup: design/Excel-grundfos/Rediseño-Excel-Grundfos.html).
 *
 * Sheet "Relación de raciones":
 *   logo + title + period, client · RUC, coral rule;
 *   header (repeated when printing): month row (RACIONES OCTUBRE / NOVIEMBRE),
 *   weekday letters, then N° · DNI · Nombres · day numbers · Subtotal ·
 *   V. unit. c/IGV · A descontar;
 *   PERSONAL GPE / PERSONAL EXTERNO / LÍDERES bands, zebra rows ("2" = double
 *   order), a dark total row per section (per-day column totals + subtotal)
 *   and the general total. V. unit. / A descontar only for PERSONAL GPE;
 *   Externo and Líderes show "—".
 * Sheet "Resumen": Almuerzos, manual products (fruit basket…), Subtotal,
 *   I.G.V., Total a facturar.
 *
 * Every number comes from the same data and helpers as the grilla
 * (almuerzosCobrables, liquidacion, config). Cells hold formulas with their
 * cached result, so the file reads right away and still recalculates if edited.
 */

import ExcelJS from "exceljs";
import { EXCEL_LOGO_PNG_BASE64, EXCEL_LOGO_SIZE } from "@/lib/excel-logo";
import { EXCEL_COLORS, excelFill as fill } from "@/lib/excel";
import {
  type GrundfosConfig, type Grupo, type Persona, type Producto, type Racion,
  almuerzosCobrables, isBusinessDay, liquidacion, periodDates, round2, weekday,
} from "./core";

export interface GrundfosExcelInput {
  periodo: string; // YYYY-MM
  config: GrundfosConfig;
  personas: Persona[];
  raciones: Pick<Racion, "persona_id" | "fecha" | "cantidad">[];
  productos: Pick<Producto, "nombre" | "cantidad" | "costo_unitario">[];
  client?: { name: string; ruc: string | null } | null;
}

// ILM palette (ink, muted, brown, brown2, coral, zebra, white, totalColBg, line, rule, nameRule…)
// plus the mockup's section band.
const K = { ...EXCEL_COLORS, band: "FFF4E9DF", daySep: "FF4A3128" };
const NUM = "#,##0.00";
const BLANK_ZERO = "0;-0;;@"; // totals row: empty when 0, like the mockup
const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
const MES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DOW = ["D", "L", "M", "M", "J", "V", "S"];

const SECTIONS: { grupo: Grupo; band: string; total: string }[] = [
  { grupo: "gpe", band: "PERSONAL GPE", total: "Total personal GPE" },
  { grupo: "externo", band: "PERSONAL EXTERNO", total: "Total personal externo" },
  { grupo: "lider", band: "LÍDERES", total: "Total líderes" },
];

const softLine = { style: "thin" as const, color: { argb: K.line } };
const nameRule = { style: "medium" as const, color: { argb: K.nameRule } };
const daySep = { style: "thin" as const, color: { argb: K.daySep } };

type Opts = { bold?: boolean; size?: number; color?: string; bg?: string; fmt?: string; align?: "left" | "center" | "right"; indent?: number };
function put(cell: ExcelJS.Cell, value: ExcelJS.CellValue, o: Opts = {}) {
  cell.value = value;
  cell.font = { bold: !!o.bold, size: o.size ?? 10, color: { argb: o.color ?? K.ink } };
  cell.alignment = { horizontal: o.align ?? "center", vertical: "middle", indent: o.indent };
  if (o.bg) cell.fill = fill(o.bg);
  if (o.fmt) cell.numFmt = o.fmt;
}

/** 1 → "A", 27 → "AA". */
function colLetter(n: number): string {
  let s = "";
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** "Raciones_Grundfos_16oct-13nov_2026.xlsx" (business days of the period). */
export function grundfosExcelFileName(periodo: string): string {
  const d = periodDates(periodo).filter(isBusinessDay);
  const f = (s: string) => `${Number(s.slice(8, 10))}${MES_CORTO[Number(s.slice(5, 7)) - 1]}`;
  return `Raciones_Grundfos_${f(d[0])}-${f(d[d.length - 1])}_${d[d.length - 1].slice(0, 4)}.xlsx`;
}

/** Rows 1–5: logo, title + period (coral), client line + note, coral rule. */
function brandHeader(
  wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet,
  o: { logoCol: number; titleFrom: number; titleTo: number; rightFrom: number; rightTo: number; indent: number; title: string; period: string; sub: string; subRight: string },
) {
  // Same proportions as the ILM header: the logo fills rows 1–4 (≈100px).
  [8, 54, 22, 6, 10].forEach((h, i) => { ws.getRow(i + 1).height = h; });
  try {
    const id = wb.addImage({ base64: EXCEL_LOGO_PNG_BASE64, extension: "png" });
    const h = 100;
    ws.addImage(id, {
      tl: { col: o.logoCol - 1 + 0.15, row: 0.2 },
      ext: { width: Math.round((h * EXCEL_LOGO_SIZE.width) / EXCEL_LOGO_SIZE.height), height: h },
      editAs: "oneCell",
    });
  } catch { /* header still renders without the logo */ }
  ws.mergeCells(2, o.titleFrom, 2, o.titleTo);
  put(ws.getCell(2, o.titleFrom), o.title, { bold: true, size: 15, align: "left", indent: o.indent });
  ws.mergeCells(2, o.rightFrom, 2, o.rightTo);
  put(ws.getCell(2, o.rightFrom), o.period, { bold: true, size: 11.5, color: K.coral, align: "right" });
  ws.mergeCells(3, o.titleFrom, 3, o.titleTo);
  put(ws.getCell(3, o.titleFrom), o.sub, { size: 9, color: K.muted, align: "left", indent: o.indent });
  ws.mergeCells(3, o.rightFrom, 3, o.rightTo);
  put(ws.getCell(3, o.rightFrom), o.subRight, { size: 9, color: K.muted, align: "right" });
  for (let c = o.titleFrom; c <= o.rightTo; c++) ws.getCell(4, c).border = { bottom: { style: "medium", color: { argb: K.coral } } };
}

export async function generateGrundfosExcel(input: GrundfosExcelInput): Promise<Buffer> {
  const { periodo, config, personas, raciones, productos } = input;

  // ── Data (same rules as the grilla) ──
  const byPersona = new Map<string, Map<string, number>>();
  for (const r of raciones) {
    const row = byPersona.get(r.persona_id) ?? new Map<string, number>();
    row.set(r.fecha, (row.get(r.fecha) ?? 0) + Number(r.cantidad));
    byPersona.set(r.persona_id, row);
  }
  const withData = new Set(raciones.filter((r) => Number(r.cantidad) > 0).map((r) => r.fecha));
  const days = periodDates(periodo).filter((d) => isBusinessDay(d) || withData.has(d));
  const visible = personas.filter((p) => p.activo || byPersona.has(p.id));
  const rowsOf = (g: Grupo) => visible.filter((p) => p.grupo === g).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const personTotal = (id: string) => [...(byPersona.get(id)?.values() ?? [])].reduce((a, b) => a + b, 0);
  const totalOf = (g: Grupo) => rowsOf(g).reduce((a, p) => a + personTotal(p.id), 0);
  const cobrables = almuerzosCobrables(personas, raciones);
  const liq = liquidacion(cobrables, productos, config);
  const unit = config.valor_descuento;

  const lastDay = days[days.length - 1];
  const periodLabel = `Período ${ddmm(days[0])} – ${ddmm(lastDay)}/${lastDay.slice(0, 4)}`;
  const clientLine = input.client?.name
    ? `${input.client.name}${input.client.ruc ? ` · RUC ${input.client.ruc}` : ""}`
    : "GRUNDFOS";

  const wb = new ExcelJS.Workbook();
  wb.creator = "Sylvia's House";
  // Recalculate on open (exceljs does not store cached results of 0).
  wb.calcProperties = { fullCalcOnLoad: true };

  // ═══ Sheet 1: Relación de raciones ═══
  const ws = wb.addWorksheet("Relación de raciones", { properties: { tabColor: { argb: K.coral } } });
  const C_N = 1, C_DNI = 2, C_NOM = 3, C_D0 = 4;
  const C_DL = C_D0 + days.length - 1;
  const C_SUB = C_DL + 1, C_UNI = C_SUB + 1, C_DESC = C_SUB + 2, LAST = C_DESC;
  const L = colLetter;
  ws.getColumn(C_N).width = 5;
  ws.getColumn(C_DNI).width = 17;
  ws.getColumn(C_NOM).width = 30;
  for (let col = C_D0; col <= C_DL; col++) ws.getColumn(col).width = 4.2;
  ws.getColumn(C_SUB).width = 9.5;
  ws.getColumn(C_UNI).width = 11.5;
  ws.getColumn(C_DESC).width = 13;

  brandHeader(wb, ws, {
    logoCol: C_N, titleFrom: C_NOM, titleTo: C_DL, rightFrom: C_SUB, rightTo: LAST, indent: 1,
    title: "Relación de raciones · Grundfos", period: periodLabel,
    sub: `${clientLine} · Personal GPE, personal externo y líderes`, subRight: "Montos en soles (S/)",
  });

  // Header rows 6–8 (repeated on every printed page).
  const R_MONTH = 6, R_WD = 7, R_HEAD = 8;
  ws.getRow(R_MONTH).height = 15;
  ws.getRow(R_WD).height = 12;
  ws.getRow(R_HEAD).height = 19.5;
  const monthOf = (d: string) => Number(d.slice(5, 7));
  const dayBg = (d: string) => (monthOf(d) === monthOf(days[0]) ? K.brown : K.brown2);
  let from = 0;
  days.forEach((d, i) => {
    if (i < days.length - 1 && monthOf(days[i + 1]) === monthOf(d)) return;
    const a = C_D0 + from, b = C_D0 + i;
    if (b > a) ws.mergeCells(R_MONTH, a, R_MONTH, b);
    put(ws.getCell(R_MONTH, a), `RACIONES ${MESES[monthOf(d) - 1]}`, { bold: true, size: 9, color: K.white, bg: dayBg(d) });
    from = i + 1;
  });
  days.forEach((d, i) => {
    put(ws.getCell(R_WD, C_D0 + i), DOW[weekday(d)], { bold: true, size: 8, color: K.muted });
    put(ws.getCell(R_HEAD, C_D0 + i), Number(d.slice(8, 10)), { bold: true, size: 10, color: K.white, bg: dayBg(d) });
    ws.getCell(R_HEAD, C_D0 + i).border = { right: daySep };
  });
  put(ws.getCell(R_HEAD, C_N), "N°", { bold: true, size: 9, color: K.white, bg: K.brown });
  put(ws.getCell(R_HEAD, C_DNI), "DNI", { bold: true, size: 9, color: K.white, bg: K.brown, align: "left", indent: 1 });
  put(ws.getCell(R_HEAD, C_NOM), "Nombres", { bold: true, size: 9, color: K.white, bg: K.brown, align: "left", indent: 1 });
  ws.getCell(R_HEAD, C_NOM).border = { right: nameRule };
  put(ws.getCell(R_HEAD, C_SUB), "Subtotal", { bold: true, size: 9, color: K.white, bg: K.coral });
  put(ws.getCell(R_HEAD, C_UNI), "V. unit. c/IGV", { bold: true, size: 8, color: K.white, bg: K.coral });
  put(ws.getCell(R_HEAD, C_DESC), "A descontar", { bold: true, size: 9, color: K.white, bg: K.coral });

  let r = R_HEAD + 1;
  const sectionTotalRow: Partial<Record<Grupo, number>> = {};

  for (const s of SECTIONS) {
    const priced = s.grupo === "gpe"; // V. unit. / A descontar: only PERSONAL GPE
    const people = rowsOf(s.grupo);

    // Band
    ws.getRow(r).height = 16.5;
    ws.mergeCells(r, C_N, r, LAST);
    put(ws.getCell(r, C_N), s.band, { bold: true, size: 10, color: K.coral, bg: K.band, align: "left", indent: 1 });
    r++;

    const first = r;
    people.forEach((p, i) => {
      const z = i % 2 ? K.zebra : K.white;
      const row = ws.getRow(r);
      row.height = 15.75;
      put(row.getCell(C_N), i + 1, { size: 9, color: K.muted, bg: z });
      put(row.getCell(C_DNI), (s.grupo === "lider" ? p.cargo : p.dni) ?? "", { size: 10, color: K.muted, bg: z, align: "left", indent: 1, fmt: "@" });
      put(row.getCell(C_NOM), p.nombre.toUpperCase(), { size: 10, bg: z, align: "left", indent: 1 });
      const map = byPersona.get(p.id);
      days.forEach((d, j) => {
        const n = map?.get(d) ?? 0;
        if (n > 1) put(row.getCell(C_D0 + j), n, { bold: true, size: 10, color: K.white, bg: K.brown2 });
        else put(row.getCell(C_D0 + j), n > 0 ? n : null, { size: 10, bg: z });
      });
      const t = personTotal(p.id);
      put(row.getCell(C_SUB), { formula: `SUM(${L(C_D0)}${r}:${L(C_DL)}${r})`, result: t }, { bold: true, size: 10, bg: K.totalColBg });
      if (priced) {
        put(row.getCell(C_UNI), unit, { size: 10, bg: z, fmt: NUM });
        put(row.getCell(C_DESC), { formula: `ROUND(${L(C_SUB)}${r}*${L(C_UNI)}${r},2)`, result: round2(t * unit) }, { bold: true, size: 10, bg: z, fmt: NUM });
      } else {
        put(row.getCell(C_UNI), "—", { size: 10, color: K.muted, bg: z });
        put(row.getCell(C_DESC), "—", { size: 10, color: K.muted, bg: z });
      }
      for (let col = C_N; col <= LAST; col++) {
        row.getCell(col).border = col === C_NOM ? { bottom: softLine, right: nameRule } : { bottom: softLine };
      }
      r++;
    });
    const last = r - 1;
    const has = people.length > 0;

    // Dark total row: per-day column totals + section subtotal.
    const tr = ws.getRow(r);
    tr.height = 18;
    ws.mergeCells(r, C_N, r, C_NOM);
    put(tr.getCell(C_N), s.total, { bold: true, size: 10, color: K.white, bg: K.brown, align: "left", indent: 1 });
    days.forEach((d, j) => {
      const col = C_D0 + j;
      const v = people.reduce((a, p) => a + (byPersona.get(p.id)?.get(d) ?? 0), 0);
      put(tr.getCell(col), has ? { formula: `SUM(${L(col)}${first}:${L(col)}${last})`, result: v } : 0,
        { bold: true, size: 9, color: K.white, bg: K.brown, fmt: BLANK_ZERO });
    });
    const T = totalOf(s.grupo);
    put(tr.getCell(C_SUB), has ? { formula: `SUM(${L(C_SUB)}${first}:${L(C_SUB)}${last})`, result: T } : 0, { bold: true, size: 10, color: K.white, bg: K.coral });
    put(tr.getCell(C_UNI), null, { bg: K.brown });
    if (priced) {
      put(tr.getCell(C_DESC), has ? { formula: `SUM(${L(C_DESC)}${first}:${L(C_DESC)}${last})`, result: round2(T * unit) } : 0,
        { bold: true, size: 10, color: K.white, bg: K.coral, fmt: NUM });
    } else {
      put(tr.getCell(C_DESC), null, { bg: K.brown });
    }
    sectionTotalRow[s.grupo] = r;
    ws.getRow(r + 1).height = 7.5;
    r += 2;
  }

  // Total general de raciones (the three sections).
  {
    const tr = ws.getRow(r);
    tr.height = 18;
    ws.mergeCells(r, C_N, r, C_NOM);
    put(tr.getCell(C_N), "Total general de raciones", { bold: true, size: 10, color: K.white, bg: K.brown, align: "left", indent: 1 });
    const totRows = SECTIONS.map((s) => sectionTotalRow[s.grupo]!);
    days.forEach((d, j) => {
      const col = C_D0 + j;
      const v = visible.reduce((a, p) => a + (byPersona.get(p.id)?.get(d) ?? 0), 0);
      put(tr.getCell(col), { formula: totRows.map((x) => `${L(col)}${x}`).join("+"), result: v },
        { bold: true, size: 9, color: K.white, bg: K.brown, fmt: BLANK_ZERO });
    });
    const all = SECTIONS.reduce((a, s) => a + totalOf(s.grupo), 0);
    put(tr.getCell(C_SUB), { formula: totRows.map((x) => `${L(C_SUB)}${x}`).join("+"), result: all }, { bold: true, size: 10, color: K.white, bg: K.coral });
    put(tr.getCell(C_UNI), null, { bg: K.brown });
    put(tr.getCell(C_DESC), null, { bg: K.brown });
    r += 2;
  }

  // Legend
  ws.getRow(r).height = 16.5;
  put(ws.getCell(r, C_D0), 2, { bold: true, size: 10, color: K.white, bg: K.brown2 });
  ws.mergeCells(r, C_D0 + 1, r, C_D0 + 6);
  put(ws.getCell(r, C_D0 + 1), "Pedido doble (2 raciones)", { size: 9, color: K.muted, align: "left", indent: 1 });
  ws.mergeCells(r, C_D0 + 7, r, LAST);
  put(ws.getCell(r, C_D0 + 7), `V. unit. c/IGV = S/ ${unit.toFixed(2)} por ración · A descontar = Subtotal × valor unitario (solo personal GPE) · Líderes sin cobro`,
    { size: 9, color: K.muted, align: "left", indent: 1 });
  r++;
  ws.mergeCells(r, C_D0, r, LAST);
  put(ws.getCell(r, C_D0), "Las celdas son números: puedes sumarlas y filtrarlas. Los días sin servicio quedan en blanco.",
    { size: 9, color: K.muted, align: "left", indent: 1 });

  ws.views = [{ state: "frozen", xSplit: C_NOM, ySplit: R_HEAD, showGridLines: false }];
  ws.pageSetup = {
    orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
    margins: { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
    printTitlesRow: `${R_MONTH}:${R_HEAD}`,
    printArea: `A1:${L(LAST)}${r}`,
  };
  ws.headerFooter = { oddFooter: `&L&8${clientLine} · ${periodLabel}&R&8Página &P de &N` };

  // ═══ Sheet 2: Resumen ═══
  const wr = wb.addWorksheet("Resumen", { properties: { tabColor: { argb: K.brown2 } } });
  [2, 42, 14, 18, 20, 2].forEach((w, i) => { wr.getColumn(i + 1).width = w; });
  brandHeader(wb, wr, {
    logoCol: 2, titleFrom: 2, titleTo: 3, rightFrom: 4, rightTo: 5, indent: 13,
    title: "Resumen de raciones · Grundfos", period: periodLabel, sub: clientLine, subRight: "Montos en soles (S/)",
  });
  wr.getRow(6).height = 10;

  let q = 7;
  wr.getRow(q).height = 18;
  ["Concepto", "Cantidad", "Costo unit. (S/)", "Subtotal (S/)"].forEach((h, i) =>
    put(wr.getCell(q, 2 + i), h, { bold: true, size: 10, color: K.white, bg: K.brown, align: i === 0 ? "left" : "center", indent: i === 0 ? 1 : undefined }));
  q++;
  const itemsFrom = q;
  const rel = `'Relación de raciones'!`;
  const item = (concepto: string, qty: ExcelJS.CellValue, cost: number, sub: number) => {
    wr.getRow(q).height = 18;
    put(wr.getCell(q, 2), concepto, { bold: true, size: 10.5, align: "left", indent: 1 });
    put(wr.getCell(q, 3), qty, { size: 10.5 });
    put(wr.getCell(q, 4), cost, { size: 10.5, color: K.muted, fmt: NUM });
    put(wr.getCell(q, 5), { formula: `ROUND(C${q}*D${q},2)`, result: sub }, { bold: true, size: 10.5, fmt: NUM });
    for (let col = 2; col <= 5; col++) wr.getCell(q, col).border = { bottom: softLine };
    q++;
  };
  // Charged lunches = GPE + Externo (Líderes go at 0), as in the grilla.
  item("Almuerzos",
    { formula: `${rel}${L(C_SUB)}${sectionTotalRow.gpe}+${rel}${L(C_SUB)}${sectionTotalRow.externo}`, result: cobrables },
    config.precio_almuerzo, liq.almuerzosMonto);
  for (const p of productos) item(p.nombre, Number(p.cantidad), Number(p.costo_unitario), round2(Number(p.cantidad) * Number(p.costo_unitario)));
  const itemsTo = q - 1;

  wr.getRow(q).height = 18;
  put(wr.getCell(q, 2), "Subtotal", { bold: true, size: 10.5, align: "left", indent: 1 });
  put(wr.getCell(q, 5), { formula: `SUM(E${itemsFrom}:E${itemsTo})`, result: liq.subtotal }, { bold: true, size: 10.5, fmt: NUM });
  for (let col = 2; col <= 5; col++) wr.getCell(q, col).border = { top: { style: "thin", color: { argb: K.rule } } };
  const subRow = q++;
  wr.getRow(q).height = 18;
  put(wr.getCell(q, 2), `I.G.V. (${config.igv_pct}%)`, { size: 10.5, align: "left", indent: 1 });
  put(wr.getCell(q, 5), { formula: `ROUND(E${subRow}*${config.igv_pct}/100,2)`, result: liq.igv }, { size: 10.5, fmt: NUM });
  const igvRow = q++;
  wr.getRow(q).height = 22.5;
  for (let col = 2; col <= 5; col++) wr.getCell(q, col).fill = fill(K.coral);
  put(wr.getCell(q, 2), "Total a facturar", { bold: true, size: 12, color: K.white, bg: K.coral, align: "left", indent: 1 });
  put(wr.getCell(q, 5), { formula: `E${subRow}+E${igvRow}`, result: liq.total }, { bold: true, size: 12, color: K.white, bg: K.coral, fmt: NUM });
  q += 2;
  wr.mergeCells(q, 2, q, 5);
  put(wr.getCell(q, 2),
    `Almuerzos: ${totalOf("gpe")} de personal GPE + ${totalOf("externo")} de personal externo (líderes sin cobro). Precios sin IGV.`,
    { size: 9, color: K.muted, align: "left", indent: 1 });

  wr.views = [{ showGridLines: false }];
  wr.pageSetup = {
    orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    printArea: `A1:F${q}`,
  };
  wr.headerFooter = { oddFooter: `&L&8${clientLine} · ${periodLabel}&R&8Página &P de &N` };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
