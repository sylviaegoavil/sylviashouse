/**
 * GRUNDFOS — settlement Excel ("RELACIÓN DE RACIONES"), one sheet:
 *
 *   Sylvia's House brand header
 *   PERSONAL GPE / PERSONAL EXTERNO / LÍDERES, stacked. Each section has the
 *   period's day columns (Mon–Fri, plus any other day that has rations, like
 *   the grilla) grouped by month ("RACIONES OCTUBRE"), a weekday-letter row and
 *   a day-number row; one row per person (DNI or cargo, NOMBRES, the day's
 *   rations, SUBTOTAL, VALOR UNI INCLUIDO IGV, VALOR A DESCONTAR) and a TOTAL
 *   row with a subtotal under the last day of every week.
 *   RESUMEN box on the right: ALMUERZOS, manual products, SUBTOTAL, IGV, TOTAL.
 *
 * Every number comes from the same data and helpers as the grilla
 * (almuerzosCobrables, liquidacion, config). Cells are formulas with their
 * cached result, so the file reads correctly and still recalculates if edited.
 */

import ExcelJS from "exceljs";
import { EXCEL_LOGO_PNG_BASE64, EXCEL_LOGO_SIZE } from "@/lib/excel-logo";
import {
  type GrundfosConfig, type Grupo, type Persona, type Producto, type Racion,
  almuerzosCobrables, isBusinessDay, liquidacion, periodDates, periodRange, round2, weekday,
} from "./core";

export interface GrundfosExcelInput {
  periodo: string; // YYYY-MM
  config: GrundfosConfig;
  personas: Persona[];
  raciones: Pick<Racion, "persona_id" | "fecha" | "cantidad">[];
  productos: Pick<Producto, "nombre" | "cantidad" | "costo_unitario">[];
  client?: { name: string; ruc: string | null } | null;
  issuedOn?: string; // dd/mm/yyyy
}

const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
const MESES_TITLE = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const DOW = ["D", "L", "M", "M", "J", "V", "S"];

const COLORS = {
  ink: "FF2B1A14",
  muted: "FF7A665B",
  coral: "FFC24E33",
  black: "FF000000",
  section: "FFA9D08E",  // section title (green, as in the client's file)
  day: "FFFBE2D5",      // day numbers and "1" cells (light orange)
  double: "FFDAE3F3",   // 2 rations (light blue)
  head: "FFF2F2F2",
};
const MONEY = '"S/ "#,##0.00';
const DEC2 = "0.00";
const FONT = "Arial";

const SECTIONS: { grupo: Grupo; title: string }[] = [
  { grupo: "gpe", title: "PERSONAL GPE" },
  { grupo: "externo", title: "PERSONAL EXTERNO" },
  { grupo: "lider", title: "LÍDERES" },
];

const thin = { style: "thin" as const, color: { argb: COLORS.black } };
const box: Partial<ExcelJS.Borders> = { top: thin, left: thin, bottom: thin, right: thin };
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

function style(cell: ExcelJS.Cell, o: { bold?: boolean; size?: number; bg?: string; fmt?: string; align?: "left" | "center" | "right"; color?: string; border?: boolean } = {}) {
  cell.font = { name: FONT, bold: !!o.bold, size: o.size ?? 11, color: { argb: o.color ?? COLORS.black } };
  cell.alignment = { horizontal: o.align ?? "center", vertical: "middle", wrapText: false };
  if (o.bg) cell.fill = fill(o.bg);
  if (o.fmt) cell.numFmt = o.fmt;
  if (o.border !== false) cell.border = box;
}

/** "2026-11" → "Noviembre 2026 · del 16/10/2026 al 15/11/2026" */
function periodTitle(periodo: string): string {
  const [y, m] = periodo.split("-").map(Number);
  const { start, end } = periodRange(periodo);
  const dmy = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  return `${MESES_TITLE[m - 1]} ${y} · del ${dmy(start)} al ${dmy(end)}`;
}

/** Monday of the week of a date (weeks group the subtotals). */
function weekKey(d: string): string {
  const dt = new Date(d + "T00:00:00Z");
  dt.setUTCDate(dt.getUTCDate() - ((weekday(d) + 6) % 7));
  return dt.toISOString().slice(0, 10);
}

export function grundfosExcelFileName(periodo: string): string {
  const [y, m] = periodo.split("-").map(Number);
  return `LIQUIDACION GRUNDFOS - ${MESES[m - 1]} ${y}.xlsx`;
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
  const cobrables = almuerzosCobrables(personas, raciones);
  const liq = liquidacion(cobrables, productos, config);

  // ── Columns ──
  const C_DNI = 2, C_NOM = 3, C_DAY0 = 4;
  const C_LASTDAY = C_DAY0 + days.length - 1;
  const C_SUB = C_LASTDAY + 1, C_UNI = C_SUB + 1, C_DESC = C_SUB + 2;
  const C_R0 = C_DESC + 2; // RESUMEN: concepto, cantidad, costo unitario, subtotal
  const LAST = C_R0 + 3;
  const L = (c: number) => colLetter(c);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Sylvia's House";
  // Recalculate on open (cached results of 0 are not stored by exceljs).
  wb.calcProperties = { fullCalcOnLoad: true };
  const ws = wb.addWorksheet("RELACIÓN DE RACIONES");

  ws.getColumn(1).width = 2;
  ws.getColumn(C_DNI).width = 21;
  ws.getColumn(C_NOM).width = 28;
  for (let c = C_DAY0; c <= C_LASTDAY; c++) ws.getColumn(c).width = 4.6;
  ws.getColumn(C_SUB).width = 12;
  ws.getColumn(C_UNI).width = 13;
  ws.getColumn(C_DESC).width = 14;
  ws.getColumn(C_DESC + 1).width = 3;
  ws.getColumn(C_R0).width = 26;
  ws.getColumn(C_R0 + 1).width = 12;
  ws.getColumn(C_R0 + 2).width = 18;
  ws.getColumn(C_R0 + 3).width = 15;

  // ── Brand header (rows 1–5), same look as the ILM export ──
  ws.addRow([]).height = 8;
  ws.addRow([]).height = 54;
  ws.addRow([]).height = 22;
  ws.addRow([]).height = 6;
  ws.addRow([]).height = 10;
  try {
    const logo = wb.addImage({ base64: EXCEL_LOGO_PNG_BASE64, extension: "png" });
    const h = 100;
    ws.addImage(logo, { tl: { col: 1.15, row: 0.2 }, ext: { width: Math.round((h * EXCEL_LOGO_SIZE.width) / EXCEL_LOGO_SIZE.height), height: h }, editAs: "oneCell" });
  } catch { /* header still renders without the logo */ }
  const titleFrom = C_NOM, rightFrom = Math.max(C_NOM + 1, C_SUB);
  ws.mergeCells(2, titleFrom, 2, rightFrom - 1);
  ws.getCell(2, titleFrom).value = "Liquidación de almuerzos — Relación de raciones";
  ws.getCell(2, titleFrom).font = { bold: true, size: 15, color: { argb: COLORS.ink } };
  ws.getCell(2, titleFrom).alignment = { vertical: "middle", horizontal: "left" };
  ws.mergeCells(2, rightFrom, 2, LAST);
  ws.getCell(2, rightFrom).value = periodTitle(periodo);
  ws.getCell(2, rightFrom).font = { bold: true, size: 13, color: { argb: COLORS.coral } };
  ws.getCell(2, rightFrom).alignment = { vertical: "middle", horizontal: "right" };
  const c = input.client;
  ws.mergeCells(3, titleFrom, 3, rightFrom - 1);
  ws.getCell(3, titleFrom).value = c?.name ? `${c.name}${c.ruc ? ` · RUC ${c.ruc}` : ""}` : "GRUNDFOS";
  ws.getCell(3, titleFrom).font = { size: 9, color: { argb: COLORS.muted } };
  ws.getCell(3, titleFrom).alignment = { vertical: "middle", horizontal: "left" };
  ws.mergeCells(3, rightFrom, 3, LAST);
  ws.getCell(3, rightFrom).value = input.issuedOn ? `Emitido el ${input.issuedOn}` : "";
  ws.getCell(3, rightFrom).font = { size: 9, color: { argb: COLORS.muted } };
  ws.getCell(3, rightFrom).alignment = { vertical: "middle", horizontal: "right" };
  for (let cc = C_DNI; cc <= LAST; cc++) ws.getCell(4, cc).border = { bottom: { style: "medium", color: { argb: COLORS.coral } } };

  // Month groups of the day columns.
  const months: { label: string; from: number; to: number }[] = [];
  days.forEach((d, i) => {
    const label = `RACIONES ${MESES[Number(d.slice(5, 7)) - 1]}`;
    const last = months[months.length - 1];
    if (last && last.label === label) last.to = C_DAY0 + i;
    else months.push({ label, from: C_DAY0 + i, to: C_DAY0 + i });
  });
  // Weeks: subtotal under the last day column of each week.
  const weeks: { from: number; to: number }[] = [];
  days.forEach((d, i) => {
    const k = weekKey(d);
    const last = weeks[weeks.length - 1];
    if (last && weekKey(days[last.from - C_DAY0]) === k) last.to = C_DAY0 + i;
    else weeks.push({ from: C_DAY0 + i, to: C_DAY0 + i });
  });

  const sectionTotalCell: Partial<Record<Grupo, string>> = {};
  const sectionTotalVal: Partial<Record<Grupo, number>> = {};
  let resumenRow = 0;

  for (const { grupo, title } of SECTIONS) {
    const isLider = grupo === "lider";
    const people = rowsOf(grupo);

    // Title
    const rt = ws.addRow([]); rt.height = 20;
    ws.mergeCells(rt.number, C_DNI, rt.number, C_DESC);
    rt.getCell(C_DNI).value = title;
    style(rt.getCell(C_DNI), { bold: true, size: 14, bg: COLORS.section, border: false });
    ws.addRow([]).height = 6;

    // Month row / weekday letters / day numbers
    const rm = ws.addRow([]); rm.height = 24;
    const rw = ws.addRow([]); rw.height = 16;
    const rd = ws.addRow([]); rd.height = 16;
    if (!resumenRow) resumenRow = rm.number;
    for (const m of months) {
      if (m.to > m.from) ws.mergeCells(rm.number, m.from, rm.number, m.to);
      rm.getCell(m.from).value = m.label;
      for (let cc = m.from; cc <= m.to; cc++) style(rm.getCell(cc), { bold: true, size: days.length > 12 ? 12 : 10 });
    }
    days.forEach((d, i) => {
      rw.getCell(C_DAY0 + i).value = DOW[weekday(d)];
      style(rw.getCell(C_DAY0 + i), { bold: true, size: 11 });
      rd.getCell(C_DAY0 + i).value = Number(d.slice(8, 10));
      style(rd.getCell(C_DAY0 + i), { bold: true, size: 11, bg: COLORS.day });
    });
    for (const [cc, label] of [[C_SUB, "SUBTOTAL"], [C_UNI, "VALOR UNI INCLUIDO I.G.V."], [C_DESC, "VALOR A DESCONTAR"]] as const) {
      ws.mergeCells(rm.number, cc, rd.number, cc);
      rm.getCell(cc).value = label;
      style(rm.getCell(cc), { bold: true, size: 10 });
      rm.getCell(cc).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    }
    for (const [cc, label] of [[C_DNI, isLider ? "CARGO" : "DNI"], [C_NOM, "NOMBRES"]] as const) {
      ws.mergeCells(rm.number, cc, rd.number, cc);
      rm.getCell(cc).value = label;
      style(rm.getCell(cc), { bold: true, size: 11 });
    }

    // People
    const firstRow = rd.number + 1;
    let sectionTotal = 0;
    for (const p of people) {
      const r = ws.addRow([]); r.height = 16;
      const dni = isLider ? p.cargo ?? "" : p.dni ?? "";
      r.getCell(C_DNI).value = dni && /^\d+$/.test(dni) ? Number(dni) : dni;
      style(r.getCell(C_DNI), { size: 11 });
      r.getCell(C_DNI).alignment = { horizontal: "center", vertical: "middle", shrinkToFit: true };
      r.getCell(C_NOM).value = p.nombre.toUpperCase();
      style(r.getCell(C_NOM), { size: 11, align: "left" });
      const row = byPersona.get(p.id);
      let t = 0;
      days.forEach((d, i) => {
        const n = row?.get(d) ?? 0;
        const cell = r.getCell(C_DAY0 + i);
        if (n > 0) cell.value = n;
        t += n;
        style(cell, { size: 11, bg: n > 1 ? COLORS.double : n > 0 ? COLORS.day : undefined });
      });
      sectionTotal += t;
      const sub = r.getCell(C_SUB);
      sub.value = { formula: `SUM(${L(C_DAY0)}${r.number}:${L(C_LASTDAY)}${r.number})`, result: t };
      style(sub, { bold: true, size: 11 });
      if (isLider) {
        r.getCell(C_UNI).value = "—";
        r.getCell(C_DESC).value = "—";
        style(r.getCell(C_UNI), { size: 11 });
        style(r.getCell(C_DESC), { size: 11 });
      } else {
        r.getCell(C_UNI).value = config.valor_descuento;
        style(r.getCell(C_UNI), { size: 11, fmt: DEC2 });
        r.getCell(C_DESC).value = { formula: `ROUND(${L(C_SUB)}${r.number}*${L(C_UNI)}${r.number},2)`, result: round2(t * config.valor_descuento) };
        style(r.getCell(C_DESC), { size: 11, fmt: MONEY });
      }
    }
    const lastRow = firstRow + people.length - 1;

    // TOTAL row: week subtotals under the last day of each week.
    const rtot = ws.addRow([]); rtot.height = 18;
    rtot.getCell(C_NOM).value = "TOTAL";
    style(rtot.getCell(C_NOM), { bold: true, size: 11, align: "right" });
    style(rtot.getCell(C_DNI), {});
    for (let cc = C_DAY0; cc <= C_LASTDAY; cc++) style(rtot.getCell(cc), { bold: true, size: 11 });
    for (const w of weeks) {
      let v = 0;
      for (const p of people) for (let cc = w.from; cc <= w.to; cc++) v += byPersona.get(p.id)?.get(days[cc - C_DAY0]) ?? 0;
      const cell = rtot.getCell(w.to);
      cell.value = people.length ? { formula: `SUM(${L(w.from)}${firstRow}:${L(w.to)}${lastRow})`, result: v } : 0;
      style(cell, { bold: true, size: 11, bg: COLORS.day });
    }
    const tot = rtot.getCell(C_SUB);
    tot.value = people.length ? { formula: `SUM(${L(C_SUB)}${firstRow}:${L(C_SUB)}${lastRow})`, result: sectionTotal } : 0;
    style(tot, { bold: true, size: 12, bg: COLORS.head });
    style(rtot.getCell(C_UNI), { bg: COLORS.head });
    const totDesc = rtot.getCell(C_DESC);
    if (isLider) totDesc.value = "—";
    else totDesc.value = people.length ? { formula: `SUM(${L(C_DESC)}${firstRow}:${L(C_DESC)}${lastRow})`, result: round2(sectionTotal * config.valor_descuento) } : 0;
    style(totDesc, { bold: true, size: 11, bg: COLORS.head, fmt: MONEY });

    sectionTotalCell[grupo] = `${L(C_SUB)}${rtot.number}`;
    sectionTotalVal[grupo] = sectionTotal;
    ws.addRow([]).height = 12;
  }

  // ── RESUMEN (right of the first section) ──
  let r = resumenRow;
  ws.mergeCells(r, C_R0, r + 1, C_R0 + 3);
  ws.getCell(r, C_R0).value = "RESUMEN";
  style(ws.getCell(r, C_R0), { bold: true, size: 18 });
  r += 2;
  ["CONCEPTO", "CANTIDAD", "COSTO UNITARIO", "SUBTOTAL"].forEach((h, i) => {
    ws.getCell(r, C_R0 + i).value = h;
    style(ws.getCell(r, C_R0 + i), { bold: true, size: 11, bg: COLORS.head });
  });
  r++;
  const itemsFrom = r;
  const item = (concepto: string, qty: ExcelJS.CellValue, unit: number, sub: number) => {
    ws.getCell(r, C_R0).value = concepto;
    style(ws.getCell(r, C_R0), { bold: true, size: 11, align: "left" });
    ws.getCell(r, C_R0 + 1).value = qty;
    style(ws.getCell(r, C_R0 + 1), { size: 11 });
    ws.getCell(r, C_R0 + 2).value = unit;
    style(ws.getCell(r, C_R0 + 2), { size: 11, fmt: MONEY });
    ws.getCell(r, C_R0 + 3).value = { formula: `ROUND(${L(C_R0 + 1)}${r}*${L(C_R0 + 2)}${r},2)`, result: sub };
    style(ws.getCell(r, C_R0 + 3), { size: 11, fmt: MONEY });
    r++;
  };
  // Charged lunches = GPE + Externo (Líderes go at 0), as in the grilla.
  item("ALMUERZOS", { formula: `${sectionTotalCell.gpe}+${sectionTotalCell.externo}`, result: cobrables }, config.precio_almuerzo, liq.almuerzosMonto);
  for (const p of productos) {
    item(p.nombre.toUpperCase(), Number(p.cantidad), Number(p.costo_unitario), round2(Number(p.cantidad) * Number(p.costo_unitario)));
  }
  const itemsTo = r - 1;
  const total = (label: string, formula: string, result: number, strong = false) => {
    ws.getCell(r, C_R0 + 2).value = label;
    style(ws.getCell(r, C_R0 + 2), { bold: true, size: strong ? 12 : 11, bg: strong ? COLORS.section : undefined });
    ws.getCell(r, C_R0 + 3).value = { formula, result };
    style(ws.getCell(r, C_R0 + 3), { bold: true, size: strong ? 12 : 11, fmt: MONEY, bg: strong ? COLORS.section : undefined });
    r++;
  };
  const subRow = r;
  total("SUBTOTAL", `SUM(${L(C_R0 + 3)}${itemsFrom}:${L(C_R0 + 3)}${itemsTo})`, liq.subtotal);
  const igvRow = r;
  total(`I.G.V. (${config.igv_pct}%)`, `ROUND(${L(C_R0 + 3)}${subRow}*${config.igv_pct}/100,2)`, liq.igv);
  total("TOTAL", `${L(C_R0 + 3)}${subRow}+${L(C_R0 + 3)}${igvRow}`, liq.total, true);
  ws.getCell(r + 1, C_R0).value = `Precios sin IGV. Líderes: ${sectionTotalVal.lider ?? 0} almuerzo(s), van en 0.`;
  ws.getCell(r + 1, C_R0).font = { name: FONT, size: 9, italic: true, color: { argb: COLORS.muted } };

  // ── View / print ──
  ws.views = [{ state: "frozen", xSplit: C_NOM, ySplit: 5, showGridLines: false }];
  ws.pageSetup = {
    orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
    margins: { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
    printArea: `A1:${L(LAST)}${ws.rowCount}`,
  };
  ws.headerFooter = { oddFooter: "&L&8Sylvia's House&R&8Página &P de &N" };

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** 1 → "A", 27 → "AA". */
function colLetter(n: number): string {
  let s = "";
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
