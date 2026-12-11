/**
 * Excel generation for Sylvia's House
 *
 * Generates 3 workbooks: APT, PRODUCCION, PATIO
 * Each workbook has 3 sheets: CONSOLIDADO + 2 detail sheets
 */

import ExcelJS from "exceljs";
import { EXCEL_LOGO_PNG_BASE64, EXCEL_LOGO_SIZE } from "@/lib/excel-logo";
import { sizeNotesToContent } from "@/lib/excel-notes";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface WorkerOrder {
  workerId: string;
  workerName: string;
  docNumber: string;
  orderDate: string; // YYYY-MM-DD
  count: number;
}

export interface ManualProductEntry {
  productName: string;
  quantity: number;
  date: string; // YYYY-MM-DD
  unitPrice: number;
}

export interface SpecialOrderSummary {
  groupName: string; // e.g. "APT ALMUERZOS"
  label: string;     // e.g. "Almuerzo ejecutivo"
  price: number;     // unit price without IGV
  dailyQty: Record<string, number>; // date -> count
}

export interface GroupPriceEntry {
  concept: string;
  unitPrice: number;
}

export interface ExcelInput {
  month: number; // 1-12
  year: number;
  // Orders by group name
  orders: Record<string, WorkerOrder[]>;
  // Workers by group name
  workers: Record<string, { id: string; full_name: string; doc_number: string }[]>;
  // Adicionales by group name and date
  adicionales: Record<string, Record<string, number>>;
  // Manual products for each excel (APT / PRODUCCION / PATIO)
  manualProducts: ManualProductEntry[];
  // Special-price orders (from email, added manually)
  specialOrders: SpecialOrderSummary[];
  // Prices by concept
  prices: Record<string, number>;
  // Optional Excel notes (comments) for worker/day cells, keyed "workerId|YYYY-MM-DD".
  // Same text as the grid tooltip. Notes only — they never change any value.
  cellNotes?: Record<string, string>;
  // Optional "workerId|YYYY-MM-DD" keys of cells with a special-price order. When the
  // cell would otherwise be blank, it shows a visual "E" (text, never counted).
  specialCells?: string[];
  // Optional Excel notes for the ADICIONALES row: group name -> "YYYY-MM-DD" -> text.
  // Same text as the grid tooltip of that row. Notes only — they never change any value.
  adicionalNotes?: Record<string, Record<string, string>>;
  // Optional client shown in the sheet headers ("Cliente · RUC …").
  client?: { name: string; ruc: string | null } | null;
}

const DAY_NAMES = ["D", "L", "M", "M", "J", "V", "S"];

const IGV_RATE = 0.18;

const SPECIAL_MARK = "E";

// ─── Helper: get day of week label ───────────────────────────────────────────

function getDayLabel(year: number, month: number, day: number): string {
  const d = new Date(year, month - 1, day);
  return DAY_NAMES[d.getDay()];
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function dateStr(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// ─── Design palette (Excel redesign) ─────────────────────────────────────────
// Formatting only. None of these helpers read or change any value.

const COLORS = {
  ink: "FF2B1A14",
  muted: "FF7A665B",
  brown: "FF3A2219",       // header fill (weekdays)
  brown2: "FF5A3A2E",      // header fill (weekends)
  coral: "FFC24E33",       // totals, doubles, period, "Total a facturar"
  specialMark: "FFC1440E", // coral/terracotta "E" for special-only cells
  cream: "FFFBF6F0",       // adicionales row
  plum: "FF6B3F5C",        // adicionales text
  zebra: "FFFDFAF6",       // alternate rows
  white: "FFFFFFFF",
  saturdayBg: "FFF6F0EA",
  sundayBg: "FFEFE5DC",
  totalColBg: "FFFBEDE4",
  line: "FFEFE6DD",        // soft row separator
  rule: "FFCDBBAE",        // separator above adicionales / subtotal
  nameRule: "FF9C887C",    // right edge of the frozen name column
};

const MONEY_FMT = '"S/ "#,##0.00';

/** Brand info shown in the header of every sheet. */
interface BrandInfo {
  logoImageId?: number;
  clientLine: string; // e.g. "Industry & Logistics Management S.A. · RUC 20257926371"
  issuedOn: string;   // dd/mm/yyyy
}

const MONTH_TITLE_ES = [
  "", "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function fill(argb: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

function dayOfWeek(year: number, month: number, day: number): number {
  return new Date(year, month - 1, day).getDay();
}

/** Background for a day column: Sunday / Saturday tint, otherwise the row's zebra color. */
function dayBg(year: number, month: number, day: number, rowBg: string): string {
  const wd = dayOfWeek(year, month, day);
  return wd === 0 ? COLORS.sundayBg : wd === 6 ? COLORS.saturdayBg : rowBg;
}

function softBottom(cell: ExcelJS.Cell) {
  cell.border = { bottom: { style: "thin", color: { argb: COLORS.line } } };
}

/**
 * Rows 1–5: spacer, logo + title + period, client · RUC + right note, coral rule, spacer.
 * `firstCol`/`lastCol` bound the printable area; `titleCol` is where the title starts.
 */
function addBrandHeader(
  wb: ExcelJS.Workbook | null,
  ws: ExcelJS.Worksheet,
  brand: BrandInfo,
  opts: { firstCol: number; titleCol: number; lastCol: number; title: string; period: string; rightNote: string }
) {
  const { firstCol, titleCol, lastCol, title, period, rightNote } = opts;
  const rightFrom = Math.max(titleCol + 1, lastCol - 9);

  ws.addRow([]).height = 8;                       // 1
  const r2 = ws.addRow([]); r2.height = 54;       // 2
  const r3 = ws.addRow([]); r3.height = 22;       // 3
  const r4 = ws.addRow([]); r4.height = 6;        // 4
  ws.addRow([]).height = 10;                      // 5

  if (brand.logoImageId !== undefined && wb) {
    // Fills rows 1–4 (≈120px) and ends just above the coral rule; width keeps the PNG's ratio
    // (≈106px, fits in B+C of the detail sheets before the NOMBRES column where the title starts).
    const logoHeight = 108;
    ws.addImage(brand.logoImageId, {
      tl: { col: firstCol - 1 + 0.15, row: 0.2 },
      ext: { width: Math.round((logoHeight * EXCEL_LOGO_SIZE.width) / EXCEL_LOGO_SIZE.height), height: logoHeight },
      editAs: "oneCell",
    });
  }

  ws.mergeCells(2, titleCol, 2, rightFrom - 1);
  const t = ws.getCell(2, titleCol);
  t.value = title;
  t.font = { bold: true, size: 15, color: { argb: COLORS.ink } };
  t.alignment = { vertical: "middle", horizontal: "left" };

  ws.mergeCells(2, rightFrom, 2, lastCol);
  const p = ws.getCell(2, rightFrom);
  p.value = period;
  p.font = { bold: true, size: 13, color: { argb: COLORS.coral } };
  p.alignment = { vertical: "middle", horizontal: "right" };

  ws.mergeCells(3, titleCol, 3, rightFrom - 1);
  const c = ws.getCell(3, titleCol);
  c.value = brand.clientLine;
  c.font = { size: 9, color: { argb: COLORS.muted } };
  c.alignment = { vertical: "middle", horizontal: "left" };

  ws.mergeCells(3, rightFrom, 3, lastCol);
  const n = ws.getCell(3, rightFrom);
  n.value = rightNote;
  n.font = { size: 9, color: { argb: COLORS.muted } };
  n.alignment = { vertical: "middle", horizontal: "right" };

  for (let col = firstCol; col <= lastCol; col++) {
    ws.getCell(4, col).border = { bottom: { style: "medium", color: { argb: COLORS.coral } } };
  }
}

/** Row with weekday letters (D, L, M…) above the day-number header. Sundays in coral. */
function addWeekdayRow(ws: ExcelJS.Worksheet, year: number, month: number, days: number, firstDayCol: number) {
  const row = ws.addRow([]);
  row.height = 14;
  for (let d = 1; d <= days; d++) {
    const cell = row.getCell(firstDayCol + d - 1);
    const wd = dayOfWeek(year, month, d);
    cell.value = getDayLabel(year, month, d);
    cell.font = { bold: true, size: 8, color: { argb: wd === 0 ? COLORS.coral : COLORS.muted } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    if (wd === 0 || wd === 6) cell.fill = fill(dayBg(year, month, d, COLORS.white));
  }
  return row;
}

function headerCell(cell: ExcelJS.Cell, argb = COLORS.brown, align: "left" | "center" = "center") {
  cell.fill = fill(argb);
  cell.font = { bold: true, size: 9, color: { argb: COLORS.white } };
  cell.alignment = { horizontal: align, vertical: "middle", indent: align === "left" ? 1 : 0 };
}

/** Landscape, fit to one page wide, header rows repeated, no gridlines, frozen panes. */
function setupSheetView(ws: ExcelJS.Worksheet, xSplit: number, ySplit: number, lastCol: number) {
  ws.views = [{
    state: "frozen",
    xSplit,
    ySplit,
    topLeftCell: ws.getCell(ySplit + 1, xSplit + 1).address,
    showGridLines: false,
  }];
  ws.pageSetup = {
    orientation: "landscape",
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
    printTitlesRow: "6:7",
    printArea: `A1:${ws.getColumn(lastCol).letter}${ws.rowCount}`,
  };
  ws.headerFooter = { oddFooter: "&L&8Sylvia's House&R&8Página &P de &N" };
}

// ─── Build daily totals from orders ──────────────────────────────────────────

function buildDailyTotals(
  orders: WorkerOrder[],
  year: number,
  month: number
): Record<string, number> {
  const totals: Record<string, number> = {};
  const days = getDaysInMonth(year, month);
  for (let d = 1; d <= days; d++) {
    totals[dateStr(year, month, d)] = 0;
  }
  for (const o of orders) {
    if (totals[o.orderDate] !== undefined) {
      totals[o.orderDate] += o.count;
    }
  }
  return totals;
}

// Build a map: workerId -> { date -> count }
function buildWorkerDailyMap(
  orders: WorkerOrder[]
): Record<string, Record<string, number>> {
  const map: Record<string, Record<string, number>> = {};
  for (const o of orders) {
    if (!map[o.workerId]) map[o.workerId] = {};
    map[o.workerId][o.orderDate] = (map[o.workerId][o.orderDate] || 0) + o.count;
  }
  return map;
}

// ─── Detail sheet (workers × days) ───────────────────────────────────────────

function buildDetailSheet(
  ws: ExcelJS.Worksheet,
  title: string,
  year: number,
  month: number,
  workers: { id: string; full_name: string; doc_number: string }[],
  orders: WorkerOrder[],
  adicionales: Record<string, number>,
  showNN: boolean,
  cellNotes?: Record<string, string>,
  specialCells?: string[],
  brand?: BrandInfo,
  wb?: ExcelJS.Workbook,
  specialPrices: number[] = [],
  adicionalNotes: Record<string, string> = {}
) {
  const specialSet = new Set(specialCells ?? []);
  const days = getDaysInMonth(year, month);

  // Layout: A spacer · B N° · C DNI · D NOMBRE · E.. days · TOTAL
  const COL_N = 2, COL_DNI = 3, COL_NAME = 4, FIRST_DAY = 5;
  const COL_TOTAL = FIRST_DAY + days;
  const dayCol = (d: number) => FIRST_DAY + d - 1;

  // Column widths
  ws.getColumn(1).width = 1.5;
  ws.getColumn(COL_N).width = 4.5;
  ws.getColumn(COL_DNI).width = 11;
  ws.getColumn(COL_NAME).width = 34;
  for (let d = 1; d <= days; d++) ws.getColumn(dayCol(d)).width = 4.3;
  ws.getColumn(COL_TOTAL).width = 7.5;
  ws.getColumn(COL_TOTAL + 1).width = 1.5;

  // Worker rows — only workers with at least 1 order this month
  const workerDayMap = buildWorkerDailyMap(orders);
  const activeWorkers = workers.filter((w) => !!workerDayMap[w.id]);
  const dayTotals: number[] = new Array(days).fill(0);

  // Rows 1–5: brand header
  addBrandHeader(wb ?? null, ws, brand ?? { clientLine: "", issuedOn: "" }, {
    firstCol: COL_N,
    titleCol: COL_NAME,
    lastCol: COL_TOTAL,
    title: `Raciones · ${ws.name}`,
    period: `${MONTH_TITLE_ES[month]} ${year}`,
    rightNote: `${activeWorkers.length} trabajador${activeWorkers.length !== 1 ? "es" : ""}`,
  });

  // Row 6: weekday letters · Row 7: column headers (day numbers)
  addWeekdayRow(ws, year, month, days, FIRST_DAY);
  const headerRow = ws.addRow([]);
  headerRow.height = 20;
  headerRow.getCell(COL_N).value = "N°";
  headerRow.getCell(COL_DNI).value = "DNI";
  headerRow.getCell(COL_NAME).value = "NOMBRES";
  headerCell(headerRow.getCell(COL_N));
  headerCell(headerRow.getCell(COL_DNI), COLORS.brown, "left");
  headerCell(headerRow.getCell(COL_NAME), COLORS.brown, "left");
  headerRow.getCell(COL_NAME).border = { right: { style: "thin", color: { argb: COLORS.nameRule } } };
  for (let d = 1; d <= days; d++) {
    const cell = headerRow.getCell(dayCol(d));
    cell.value = d;
    const wd = dayOfWeek(year, month, d);
    headerCell(cell, wd === 0 || wd === 6 ? COLORS.brown2 : COLORS.brown);
  }
  headerRow.getCell(COL_TOTAL).value = "SUBTOTAL";
  headerCell(headerRow.getCell(COL_TOTAL), COLORS.coral);
  headerRow.getCell(COL_TOTAL).font = { bold: true, size: 8, color: { argb: COLORS.white } };

  activeWorkers.forEach((worker, idx) => {
    const zebra = idx % 2 ? COLORS.zebra : COLORS.white;
    const row = ws.addRow([]);
    row.height = 15;

    const nCell = row.getCell(COL_N);
    nCell.value = idx + 1;
    nCell.font = { size: 8, color: { argb: COLORS.muted } };
    nCell.alignment = { horizontal: "center", vertical: "middle" };

    const dniCell = row.getCell(COL_DNI);
    dniCell.value = worker.doc_number;
    dniCell.font = { size: 9, color: { argb: COLORS.muted } };
    dniCell.alignment = { horizontal: "left", vertical: "middle" };

    const nameCell = row.getCell(COL_NAME);
    nameCell.value = worker.full_name;
    nameCell.font = { size: 9.5, color: { argb: COLORS.ink } };
    nameCell.alignment = { horizontal: "left", vertical: "middle" };

    let subtotal = 0;
    for (let d = 1; d <= days; d++) {
      const ds = dateStr(year, month, d);
      const val = workerDayMap[worker.id]?.[ds] || 0;
      // "E" = special order that day, counted in its own CONSOLIDADO row. It is a text
      // marker only: subtotal and dayTotals below use `val`, never the cell content.
      const specialOnly = val === 0 && specialSet.has(`${worker.id}|${ds}`);
      subtotal += val;
      dayTotals[d - 1] += val;

      const cell = row.getCell(dayCol(d));
      cell.value = val > 0 ? val : specialOnly ? SPECIAL_MARK : null;
      cell.alignment = { horizontal: "center", vertical: "middle" };
      softBottom(cell);
      if (val >= 2) {
        cell.fill = fill(COLORS.coral);
        cell.font = { bold: true, size: 9, color: { argb: COLORS.white } };
      } else {
        cell.fill = fill(dayBg(year, month, d, zebra));
        cell.font = specialOnly
          ? { bold: true, size: 9, color: { argb: COLORS.specialMark } }
          : { size: 9, color: { argb: COLORS.ink } };
      }
    }

    const totalCell = row.getCell(COL_TOTAL);
    totalCell.value = subtotal || null;
    totalCell.fill = fill(COLORS.totalColBg);
    totalCell.font = { bold: true, size: 9, color: { argb: COLORS.ink } };
    totalCell.alignment = { horizontal: "center", vertical: "middle" };
    softBottom(totalCell);

    for (const c of [nCell, dniCell, nameCell]) {
      c.fill = fill(zebra);
      softBottom(c);
    }
    nameCell.border = {
      bottom: { style: "thin", color: { argb: COLORS.line } },
      right: { style: "thin", color: { argb: COLORS.nameRule } },
    };

    // Excel notes (same info as the grid tooltip). Added per day cell, including
    // cells left blank because the day's orders were special (counted in their own rows).
    if (cellNotes) {
      for (let d = 1; d <= days; d++) {
        const text = cellNotes[`${worker.id}|${dateStr(year, month, d)}`];
        if (text) row.getCell(dayCol(d)).note = text;
      }
    }
  });

  // NN row (only for APT/PRODUCCION)
  if (showNN) {
    const zebra = activeWorkers.length % 2 ? COLORS.zebra : COLORS.white;
    const row = ws.addRow([]);
    row.height = 15;
    const label = row.getCell(COL_NAME);
    label.value = "NN";
    label.font = { size: 9.5, color: { argb: COLORS.ink } };
    for (let col = COL_N; col <= COL_TOTAL; col++) {
      const cell = row.getCell(col);
      cell.fill = fill(col >= FIRST_DAY && col < COL_TOTAL ? dayBg(year, month, col - FIRST_DAY + 1, zebra) : col === COL_TOTAL ? COLORS.totalColBg : zebra);
      softBottom(cell);
    }
    label.border = {
      bottom: { style: "thin", color: { argb: COLORS.line } },
      right: { style: "thin", color: { argb: COLORS.nameRule } },
    };
  }

  // ADICIONALES row
  const adicRowEl = ws.addRow([]);
  adicRowEl.height = 16;
  let adicTotal = 0;
  for (let d = 1; d <= days; d++) {
    const ds = dateStr(year, month, d);
    const val = adicionales[ds] || 0;
    adicRowEl.getCell(dayCol(d)).value = val > 0 ? val : null;
    // Note with the grid tooltip text (only where the grid shows one).
    if (val > 0 && adicionalNotes[ds]) adicRowEl.getCell(dayCol(d)).note = adicionalNotes[ds];
    adicTotal += val;
    dayTotals[d - 1] += val;
  }
  adicRowEl.getCell(COL_NAME).value = "ADICIONALES";
  adicRowEl.getCell(COL_TOTAL).value = adicTotal || null;
  for (let col = COL_N; col <= COL_TOTAL; col++) {
    const cell = adicRowEl.getCell(col);
    cell.fill = fill(COLORS.cream);
    cell.font = { bold: true, size: 9, color: { argb: COLORS.plum } };
    cell.alignment = { horizontal: col === COL_NAME ? "left" : "center", vertical: "middle" };
    cell.border = { top: { style: "thin", color: { argb: COLORS.rule } } };
  }
  adicRowEl.getCell(COL_NAME).border = {
    top: { style: "thin", color: { argb: COLORS.rule } },
    right: { style: "thin", color: { argb: COLORS.nameRule } },
  };

  // TOTAL row
  const totalRowEl = ws.addRow([]);
  totalRowEl.height = 19;
  let grandTotal = 0;
  for (let d = 0; d < days; d++) {
    totalRowEl.getCell(dayCol(d + 1)).value = dayTotals[d] || null;
    grandTotal += dayTotals[d];
  }
  totalRowEl.getCell(COL_NAME).value = `TOTAL DEL DÍA · ${title.toUpperCase()}`;
  totalRowEl.getCell(COL_TOTAL).value = grandTotal || null;
  for (let col = COL_N; col <= COL_TOTAL; col++) {
    const cell = totalRowEl.getCell(col);
    cell.fill = fill(col === COL_TOTAL ? COLORS.coral : COLORS.brown);
    cell.font = { bold: true, size: 9, color: { argb: COLORS.white } };
    cell.alignment = { horizontal: col === COL_NAME ? "left" : "center", vertical: "middle" };
  }

  // Legend (outside the data area; text only, never part of any total)
  ws.addRow([]).height = 10;
  const legend = ws.addRow([]);
  legend.height = 16;
  const lg = legend.getCell(COL_NAME);
  lg.value = "Leyenda";
  lg.font = { bold: true, size: 9, color: { argb: COLORS.ink } };
  lg.alignment = { horizontal: "right", vertical: "middle" };
  const priceText = specialPrices.length > 0
    ? ` (${specialPrices.map((p) => `S/${Number.isInteger(p) ? p : p.toFixed(2)}`).join(" / ")})`
    : "";
  const items: { mark: string; markFill?: string; markColor: string; text: string; span: number }[] = [
    { mark: "2", markFill: COLORS.coral, markColor: COLORS.white, text: "Pedido doble", span: 5 },
    { mark: SPECIAL_MARK, markColor: COLORS.specialMark, text: `${SPECIAL_MARK} = Pedido especial${priceText}`, span: 9 },
    { mark: "", markFill: COLORS.sundayBg, markColor: COLORS.ink, text: "Domingo", span: 4 },
  ];
  let col = FIRST_DAY;
  for (const it of items) {
    if (col + it.span > COL_TOTAL) break;
    const m = legend.getCell(col);
    m.value = it.mark || null;
    m.font = { bold: true, size: 9, color: { argb: it.markColor } };
    m.alignment = { horizontal: "center", vertical: "middle" };
    if (it.markFill) m.fill = fill(it.markFill);
    ws.mergeCells(legend.number, col + 1, legend.number, col + it.span);
    const t = legend.getCell(col + 1);
    t.value = it.text;
    t.font = { size: 9, color: { argb: COLORS.muted } };
    t.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    col += it.span + 1;
  }

  setupSheetView(ws, COL_NAME, 7, COL_TOTAL + 1);
}

// ─── Summary block for CONSOLIDADO ───────────────────────────────────────────

interface ConsolidadoRow {
  concept: string;
  dailyQty: Record<string, number>; // date -> qty
  unitPrice: number;
}

function buildConsolidadoSheet(
  ws: ExcelJS.Worksheet,
  title: string,
  year: number,
  month: number,
  rows: ConsolidadoRow[],
  brand?: BrandInfo,
  wb?: ExcelJS.Workbook
) {
  const days = getDaysInMonth(year, month);

  // Layout: A spacer · B CONCEPTO · C.. days · TOTAL
  const COL_CONCEPT = 2, FIRST_DAY = 3;
  const COL_TOTAL = FIRST_DAY + days;
  const dayCol = (d: number) => FIRST_DAY + d - 1;

  ws.getColumn(1).width = 1.5;
  ws.getColumn(COL_CONCEPT).width = 30;
  for (let d = 1; d <= days; d++) ws.getColumn(dayCol(d)).width = 4.6;
  ws.getColumn(COL_TOTAL).width = 8;
  ws.getColumn(COL_TOTAL + 1).width = 1.5;

  // Rows 1–5: brand header
  addBrandHeader(wb ?? null, ws, brand ?? { clientLine: "", issuedOn: "" }, {
    firstCol: COL_CONCEPT,
    titleCol: FIRST_DAY,
    lastCol: COL_TOTAL,
    title: `Resumen de raciones · ${title}`,
    period: `${MONTH_TITLE_ES[month]} ${year}`,
    rightNote: brand?.issuedOn ? `Emitido el ${brand.issuedOn}` : "",
  });

  // Row 6: weekday letters · Row 7: headers
  addWeekdayRow(ws, year, month, days, FIRST_DAY);
  const headerRow = ws.addRow([]);
  headerRow.height = 20;
  headerRow.getCell(COL_CONCEPT).value = "CONCEPTO";
  headerCell(headerRow.getCell(COL_CONCEPT), COLORS.brown, "left");
  for (let d = 1; d <= days; d++) {
    const cell = headerRow.getCell(dayCol(d));
    cell.value = d;
    const wd = dayOfWeek(year, month, d);
    headerCell(cell, wd === 0 || wd === 6 ? COLORS.brown2 : COLORS.brown);
  }
  headerRow.getCell(COL_TOTAL).value = "TOTAL";
  headerCell(headerRow.getCell(COL_TOTAL), COLORS.coral);

  // Data rows
  const summaryData: { concept: string; total: number; unitPrice: number }[] = [];

  rows.forEach((row, idx) => {
    const zebra = idx % 2 ? COLORS.zebra : COLORS.white;
    const addedRow = ws.addRow([]);
    addedRow.height = 16;
    let total = 0;
    for (let d = 1; d <= days; d++) {
      const ds = dateStr(year, month, d);
      const val = row.dailyQty[ds] || 0;
      const cell = addedRow.getCell(dayCol(d));
      cell.value = val > 0 ? val : null;
      cell.fill = fill(dayBg(year, month, d, zebra));
      cell.font = { size: 9, color: { argb: COLORS.ink } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      softBottom(cell);
      total += val;
    }
    const conceptCell = addedRow.getCell(COL_CONCEPT);
    conceptCell.value = row.concept;
    conceptCell.fill = fill(zebra);
    conceptCell.font = { bold: true, size: 9, color: { argb: COLORS.ink } };
    conceptCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    softBottom(conceptCell);

    const totalCell = addedRow.getCell(COL_TOTAL);
    totalCell.value = total || null;
    totalCell.fill = fill(COLORS.totalColBg);
    totalCell.font = { bold: true, size: 9, color: { argb: COLORS.ink } };
    totalCell.alignment = { horizontal: "center", vertical: "middle" };
    softBottom(totalCell);

    if (row.unitPrice > 0) {
      summaryData.push({ concept: row.concept, total, unitPrice: row.unitPrice });
    }
  });

  // ─── Resumen de costos (below the grid) ───────────────────────────────────
  // Columns: B concepto · C–F cantidad · G–J p. unit. · K–O subtotal (merged)
  const QTY = [FIRST_DAY, FIRST_DAY + 3] as const;
  const UNIT = [FIRST_DAY + 4, FIRST_DAY + 7] as const;
  const SUB = [FIRST_DAY + 8, FIRST_DAY + 12] as const;

  const put = (
    r: number,
    [from, to]: readonly [number, number],
    value: ExcelJS.CellValue,
    style: { bold?: boolean; color?: string; bg?: string; size?: number; money?: boolean; align?: "left" | "right" | "center"; top?: boolean }
  ) => {
    ws.mergeCells(r, from, r, to);
    const cell = ws.getCell(r, from);
    cell.value = value;
    cell.font = { bold: !!style.bold, size: style.size ?? 9, color: { argb: style.color ?? COLORS.ink } };
    cell.alignment = { horizontal: style.align ?? "right", vertical: "middle" };
    if (style.money) cell.numFmt = MONEY_FMT;
    for (let c = from; c <= to; c++) {
      const each = ws.getCell(r, c);
      if (style.bg) each.fill = fill(style.bg);
      each.border = style.top
        ? { top: { style: "thin", color: { argb: COLORS.rule } } }
        : style.bg ? {} : { bottom: { style: "thin", color: { argb: COLORS.line } } };
    }
    return cell;
  };

  ws.addRow([]).height = 14;
  const titleRow = ws.addRow([]);
  titleRow.height = 20;
  const rt = titleRow.getCell(COL_CONCEPT);
  rt.value = "Resumen de costos";
  rt.font = { bold: true, size: 12, color: { argb: COLORS.ink } };
  rt.alignment = { vertical: "middle" };

  const head = ws.addRow([]);
  head.height = 18;
  headerCell(head.getCell(COL_CONCEPT), COLORS.brown, "left");
  head.getCell(COL_CONCEPT).value = "CONCEPTO";
  for (const [range, label] of [[QTY, "CANTIDAD"], [UNIT, "P. UNIT."], [SUB, "SUBTOTAL"]] as const) {
    const cell = put(head.number, range, label, { bold: true, color: COLORS.white, bg: COLORS.brown });
    cell.alignment = { horizontal: "right", vertical: "middle", indent: 1 };
  }

  let subtotalSum = 0;
  summaryData.forEach((item, i) => {
    const subtotal = item.total * item.unitPrice;
    subtotalSum += subtotal;
    const zebra = i % 2 ? COLORS.zebra : COLORS.white;
    const r = ws.addRow([]);
    r.height = 16;
    const c1 = r.getCell(COL_CONCEPT);
    c1.value = item.concept;
    c1.fill = fill(zebra);
    c1.font = { size: 9, color: { argb: COLORS.ink } };
    c1.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    softBottom(c1);
    put(r.number, QTY, item.total, { bg: zebra });
    put(r.number, UNIT, item.unitPrice, { bg: zebra, money: true, color: COLORS.muted });
    put(r.number, SUB, subtotal, { bg: zebra, money: true, bold: true });
    for (const c of [...range(QTY), ...range(UNIT), ...range(SUB)]) softBottom(ws.getCell(r.number, c));
  });

  const igv = subtotalSum * IGV_RATE;
  const total = subtotalSum + igv;

  const rSub = ws.addRow([]); rSub.height = 17;
  put(rSub.number, UNIT, "SUBTOTAL", { bold: true, top: true });
  put(rSub.number, SUB, subtotalSum, { bold: true, money: true, top: true });

  const rIgv = ws.addRow([]); rIgv.height = 17;
  put(rIgv.number, UNIT, "I.G.V. (18%)", { bold: true });
  put(rIgv.number, SUB, igv, { bold: true, money: true });

  const rTot = ws.addRow([]); rTot.height = 22;
  put(rTot.number, UNIT, "TOTAL A FACTURAR", { bold: true, bg: COLORS.coral, color: COLORS.white, size: 10 });
  put(rTot.number, SUB, total, { bold: true, bg: COLORS.coral, color: COLORS.white, size: 11, money: true });

  ws.addRow([]).height = 10;
  const foot = ws.addRow([]);
  const fc = foot.getCell(COL_CONCEPT);
  fc.value = "Montos en soles (PEN). Las celdas son números: puedes sumarlas y filtrarlas.";
  fc.font = { italic: true, size: 8, color: { argb: COLORS.muted } };

  // Only the header rows are frozen: a frozen CONCEPTO column made Excel draw a
  // pane divider down column B. The whole month already fits on screen.
  setupSheetView(ws, 0, 7, COL_TOTAL + 1);
}

function range([from, to]: readonly [number, number]): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

// ─── Build manual product daily quantities ────────────────────────────────────

function buildManualProductDailyQty(
  products: ManualProductEntry[],
  productName: string,
  year: number,
  month: number
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const p of products) {
    if (p.productName === productName) {
      result[p.date] = (result[p.date] || 0) + p.quantity;
    }
  }
  return result;
}

// ─── Dynamic manual product rows (all products with data, excluding named ones) ─

function buildDynamicManualRows(
  manualProducts: ManualProductEntry[],
  year: number,
  month: number,
  excludeNames: string[],
  prices: Record<string, number>
): ConsolidadoRow[] {
  const seen = new Set<string>();
  const rows: ConsolidadoRow[] = [];
  for (const mp of manualProducts) {
    if (seen.has(mp.productName) || excludeNames.includes(mp.productName)) continue;
    seen.add(mp.productName);
    rows.push({
      concept: mp.productName,
      dailyQty: buildManualProductDailyQty(manualProducts, mp.productName, year, month),
      unitPrice: prices[mp.productName] ?? mp.unitPrice,
    });
  }
  return rows;
}

// ─── Brand header data shared by every sheet of a workbook ────────────────────

function makeBrand(wb: ExcelJS.Workbook, input: ExcelInput): BrandInfo {
  let logoImageId: number | undefined;
  try {
    logoImageId = wb.addImage({ base64: EXCEL_LOGO_PNG_BASE64, extension: "png" });
  } catch {
    logoImageId = undefined; // header still renders without the logo
  }
  const c = input.client;
  const clientLine = c?.name
    ? `${c.name}${c.ruc ? ` · RUC ${c.ruc}` : ""}`
    : "Sylvia's House";
  const issuedOn = new Date().toLocaleDateString("es-PE", {
    timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric",
  });
  return { logoImageId, clientLine, issuedOn };
}

/** Distinct special prices of the given groups, for the "E = Pedido especial (S/x)" legend. */
function specialPricesFor(specialOrders: SpecialOrderSummary[], groupName: string): number[] {
  return [...new Set(specialOrders.filter((s) => s.groupName === groupName).map((s) => s.price))].sort((a, b) => a - b);
}

// ─── APT WORKBOOK ─────────────────────────────────────────────────────────────

export async function generateExcelAPT(input: ExcelInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Sylvia's House";
  wb.created = new Date();
  const brand = makeBrand(wb, input);

  const { month, year, orders, workers, adicionales, manualProducts, specialOrders, prices } = input;
  const days = getDaysInMonth(year, month);

  const aptAlmuerzosOrders = orders["APT ALMUERZOS"] || [];
  const aptCenasOrders = orders["APT CENAS"] || [];
  const aptAlmuerzosWorkers = workers["APT ALMUERZOS"] || [];
  const aptCenasWorkers = workers["APT CENAS"] || [];
  const adicAlmuerzos = adicionales["APT ALMUERZOS"] || {};
  const adicCenas = adicionales["APT CENAS"] || {};

  const almuerzoDailyTotals = buildDailyTotals(aptAlmuerzosOrders, year, month);
  const cenaDailyTotals = buildDailyTotals(aptCenasOrders, year, month);

  // Add adicionales to totals
  for (let d = 1; d <= days; d++) {
    const ds = dateStr(year, month, d);
    almuerzoDailyTotals[ds] = (almuerzoDailyTotals[ds] || 0) + (adicAlmuerzos[ds] || 0);
    cenaDailyTotals[ds] = (cenaDailyTotals[ds] || 0) + (adicCenas[ds] || 0);
  }

  const aptSpecialRows: ConsolidadoRow[] = specialOrders
    .filter((s) => s.groupName === "APT ALMUERZOS" || s.groupName === "APT CENAS")
    .map((s) => ({ concept: s.label.toUpperCase(), dailyQty: s.dailyQty, unitPrice: s.price }));

  const consolidadoRows: ConsolidadoRow[] = [
    { concept: "ALMUERZOS", dailyQty: almuerzoDailyTotals, unitPrice: prices["ALMUERZO"] || 0 },
    { concept: "CENAS", dailyQty: cenaDailyTotals, unitPrice: prices["CENA"] || 0 },
    ...aptSpecialRows,
    ...buildDynamicManualRows(manualProducts, year, month, [], prices),
  ];

  // Sheet 1: CONSOLIDADO APT
  const wsConsolidado = wb.addWorksheet("CONSOLIDADO APT");
  buildConsolidadoSheet(wsConsolidado, "APT", year, month, consolidadoRows, brand, wb);

  // Sheet 2: ALMUERZOS APT
  const wsAlmuerzos = wb.addWorksheet("ALMUERZOS APT");
  buildDetailSheet(wsAlmuerzos, "ALMUERZOS", year, month, aptAlmuerzosWorkers, aptAlmuerzosOrders, adicAlmuerzos, true, input.cellNotes, input.specialCells, brand, wb, specialPricesFor(specialOrders, "APT ALMUERZOS"), input.adicionalNotes?.["APT ALMUERZOS"]);

  // Sheet 3: CENAS APT
  const wsCenas = wb.addWorksheet("CENAS APT");
  buildDetailSheet(wsCenas, "CENAS", year, month, aptCenasWorkers, aptCenasOrders, adicCenas, true, input.cellNotes, input.specialCells, brand, wb, specialPricesFor(specialOrders, "APT CENAS"), input.adicionalNotes?.["APT CENAS"]);

  const buffer = await wb.xlsx.writeBuffer();
  return sizeNotesToContent(wb, buffer);
}

// ─── PRODUCCION WORKBOOK ──────────────────────────────────────────────────────

export async function generateExcelProduccion(input: ExcelInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Sylvia's House";
  wb.created = new Date();
  const brand = makeBrand(wb, input);

  const { month, year, orders, workers, adicionales, manualProducts, specialOrders, prices } = input;
  const days = getDaysInMonth(year, month);

  const prodOrders = orders["PRODUCCION"] || [];
  const staffOrders = orders["STAFF"] || [];
  const prodWorkers = workers["PRODUCCION"] || [];
  const staffWorkers = workers["STAFF"] || [];
  const adicProd = adicionales["PRODUCCION"] || {};
  const adicStaff = adicionales["STAFF"] || {};

  const prodDailyTotals = buildDailyTotals(prodOrders, year, month);
  const staffDailyTotals = buildDailyTotals(staffOrders, year, month);

  // Add adicionales to totals
  for (let d = 1; d <= days; d++) {
    const ds = dateStr(year, month, d);
    prodDailyTotals[ds] = (prodDailyTotals[ds] || 0) + (adicProd[ds] || 0);
    staffDailyTotals[ds] = (staffDailyTotals[ds] || 0) + (adicStaff[ds] || 0);
  }

  // Cenas from manual products (entered day-by-day via /products)
  const cenasDailyQty = buildManualProductDailyQty(manualProducts, "CENAS PRODUCCIÓN", year, month);

  // Combined almuerzos: PRODUCCION + STAFF summed per day (consolidado only)
  const combinedAlmuerzosDailyQty: Record<string, number> = {};
  for (let d = 1; d <= days; d++) {
    const ds = dateStr(year, month, d);
    combinedAlmuerzosDailyQty[ds] = (prodDailyTotals[ds] || 0) + (staffDailyTotals[ds] || 0);
  }

  const prodSpecialRows: ConsolidadoRow[] = specialOrders
    .filter((s) => s.groupName === "PRODUCCION" || s.groupName === "STAFF")
    .map((s) => ({ concept: s.label.toUpperCase(), dailyQty: s.dailyQty, unitPrice: s.price }));

  const consolidadoRows: ConsolidadoRow[] = [
    { concept: "ALMUERZOS PRODUCCIÓN", dailyQty: combinedAlmuerzosDailyQty, unitPrice: prices["ALMUERZO"] || 0 },
    { concept: "CENAS PRODUCCIÓN", dailyQty: cenasDailyQty, unitPrice: prices["CENA"] || 0 },
    ...prodSpecialRows,
    ...buildDynamicManualRows(manualProducts, year, month, ["CENAS PRODUCCIÓN"], prices),
  ];

  // Sheet 1: CONSOLIDADO PRODUCCION
  const wsConsolidado = wb.addWorksheet("CONSOLIDADO PRODUCCION");
  buildConsolidadoSheet(wsConsolidado, "PRODUCCIÓN", year, month, consolidadoRows, brand, wb);

  // Sheet 2: PRODUCCION detail
  const wsProduccion = wb.addWorksheet("PRODUCCION");
  buildDetailSheet(wsProduccion, "ALMUERZOS", year, month, prodWorkers, prodOrders, adicProd, true, input.cellNotes, input.specialCells, brand, wb, specialPricesFor(specialOrders, "PRODUCCION"), input.adicionalNotes?.["PRODUCCION"]);

  // Sheet 3: STAFF detail
  const wsStaff = wb.addWorksheet("STAFF");
  buildDetailSheet(wsStaff, "ALMUERZOS", year, month, staffWorkers, staffOrders, adicStaff, false, input.cellNotes, input.specialCells, brand, wb, specialPricesFor(specialOrders, "STAFF"), input.adicionalNotes?.["STAFF"]);

  const buffer = await wb.xlsx.writeBuffer();
  return sizeNotesToContent(wb, buffer);
}

// ─── PATIO WORKBOOK ───────────────────────────────────────────────────────────

export async function generateExcelPatio(input: ExcelInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Sylvia's House";
  wb.created = new Date();
  const brand = makeBrand(wb, input);

  const { month, year, orders, workers, adicionales, manualProducts, specialOrders, prices } = input;
  const days = getDaysInMonth(year, month);

  const patioAlmuerzosOrders = orders["PATIO ALMUERZOS"] || [];
  const patioCenasOrders = orders["PATIO CENAS"] || [];
  const patioAlmuerzosWorkers = workers["PATIO ALMUERZOS"] || [];
  const patioCenasWorkers = workers["PATIO CENAS"] || [];
  const adicAlmuerzos = adicionales["PATIO ALMUERZOS"] || {};
  const adicCenas = adicionales["PATIO CENAS"] || {};

  const almuerzoDailyTotals = buildDailyTotals(patioAlmuerzosOrders, year, month);
  const cenaDailyTotals = buildDailyTotals(patioCenasOrders, year, month);

  for (let d = 1; d <= days; d++) {
    const ds = dateStr(year, month, d);
    almuerzoDailyTotals[ds] = (almuerzoDailyTotals[ds] || 0) + (adicAlmuerzos[ds] || 0);
    cenaDailyTotals[ds] = (cenaDailyTotals[ds] || 0) + (adicCenas[ds] || 0);
  }

  const patioSpecialRows: ConsolidadoRow[] = specialOrders
    .filter((s) => s.groupName === "PATIO ALMUERZOS" || s.groupName === "PATIO CENAS")
    .map((s) => ({ concept: s.label.toUpperCase(), dailyQty: s.dailyQty, unitPrice: s.price }));

  const consolidadoRows: ConsolidadoRow[] = [
    { concept: "ALMUERZOS PATIO", dailyQty: almuerzoDailyTotals, unitPrice: prices["ALMUERZO"] || 0 },
    { concept: "CENAS PATIO", dailyQty: cenaDailyTotals, unitPrice: prices["CENA"] || 0 },
    ...patioSpecialRows,
    ...buildDynamicManualRows(manualProducts, year, month, [], prices),
  ];

  // Sheet 1: CONSOLIDADO PATIO
  const wsConsolidado = wb.addWorksheet("CONSOLIDADO PATIO");
  buildConsolidadoSheet(wsConsolidado, "PATIO", year, month, consolidadoRows, brand, wb);

  // Sheet 2: ALMUERZOS PATIO
  const wsAlmuerzos = wb.addWorksheet("ALMUERZOS PATIO");
  buildDetailSheet(wsAlmuerzos, "ALMUERZOS", year, month, patioAlmuerzosWorkers, patioAlmuerzosOrders, adicAlmuerzos, false, input.cellNotes, input.specialCells, brand, wb, specialPricesFor(specialOrders, "PATIO ALMUERZOS"), input.adicionalNotes?.["PATIO ALMUERZOS"]);

  // Sheet 3: CENAS PATIO
  const wsCenas = wb.addWorksheet("CENAS PATIO");
  buildDetailSheet(wsCenas, "CENAS", year, month, patioCenasWorkers, patioCenasOrders, adicCenas, false, input.cellNotes, input.specialCells, brand, wb, specialPricesFor(specialOrders, "PATIO CENAS"), input.adicionalNotes?.["PATIO CENAS"]);

  const buffer = await wb.xlsx.writeBuffer();
  return sizeNotesToContent(wb, buffer);
}

// Shared with the GRUNDFOS export (same visual family); ILM behavior unchanged.
export { COLORS as EXCEL_COLORS, fill as excelFill };
