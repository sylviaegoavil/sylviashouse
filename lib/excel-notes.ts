/**
 * Cell notes (comments) sized to their text.
 *
 * exceljs always writes a note's box as 2 columns × 4 rows from the cell
 * (`x:Anchor` in the VML drawing) and has no API to change it. In our sheets
 * the day columns are narrow, so the box cut the text and the comment had to
 * be stretched by hand. This rewrites each note's anchor (and its shape
 * width/height) after `writeBuffer`, measured from the note's text: width
 * from the longest line, height from the number of lines (wrapping included).
 * Only the boxes change; no cell value or text is touched.
 */
import type ExcelJS from "exceljs";
import JSZip from "jszip";

// Comments are shown in the workbook's default font (Calibri 11).
const CHAR_PX = 7.4; // average width, generous for UPPERCASE names
const LINE_PX = 20; // Calibri 11 line height (15 pt)
const PAD_X = 16; // inner margins + border
const PAD_Y = 10;
const MIN_W = 110;
const MAX_W = 380; // longer lines wrap
const MIN_H = 30;

/** Box size in pixels for a note's text. */
export function noteBoxPx(text: string): { w: number; h: number } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const w = Math.min(MAX_W, Math.max(MIN_W, Math.ceil(longest * CHAR_PX + PAD_X)));
  const perLine = Math.max(1, Math.floor((w - PAD_X) / CHAR_PX));
  const visualLines = lines.reduce((a, l) => a + wrappedLines(l, perLine), 0);
  const h = Math.max(MIN_H, Math.ceil(visualLines * LINE_PX + PAD_Y));
  return { w, h };
}

/** Lines a text line takes when wrapped by words at `perLine` characters (as Excel does). */
function wrappedLines(line: string, perLine: number): number {
  let count = 1;
  let len = 0;
  for (const word of line.split(" ")) {
    const wl = word.length;
    if (len === 0) {
      len = wl;
    } else if (len + 1 + wl <= perLine) {
      len += 1 + wl;
    } else {
      count++;
      len = wl;
    }
    while (len > perLine) { // a single word longer than the line
      count++;
      len -= perLine;
    }
  }
  return count;
}

function noteText(note: ExcelJS.Comment | string): string {
  if (typeof note === "string") return note;
  return (note.texts ?? []).map((t) => t.text).join("");
}

/** Column width (characters) → pixels, as Excel does for Calibri 11 (max digit width 7). */
function colPx(ws: ExcelJS.Worksheet, col1: number): number {
  const w = ws.getColumn(col1).width ?? ws.properties.defaultColWidth ?? 8.43;
  return Math.max(1, Math.floor(w * 7 + 5));
}
/** Row height (points) → pixels. */
function rowPx(ws: ExcelJS.Worksheet, row1: number): number {
  const h = ws.getRow(row1).height ?? ws.properties.defaultRowHeight ?? 15;
  return Math.max(1, Math.round((h * 4) / 3));
}

/** Walk cells from (start, offset) until `size` px are covered → [end index, end offset] (0-based). */
function walk(start0: number, offset: number, size: number, px: (i0: number) => number): [number, number] {
  let pos = offset + size;
  let i = start0;
  while (pos > px(i)) {
    pos -= px(i);
    i++;
  }
  return [i, Math.round(pos)];
}

interface Box { anchor: string; wPt: number; hPt: number }

/** Anchors for every note of a sheet, keyed "row0|col0" (the VML's x:Row / x:Column). */
function sheetBoxes(ws: ExcelJS.Worksheet): Map<string, Box> {
  const boxes = new Map<string, Box>();
  ws.eachRow({ includeEmpty: true }, (row, r) => {
    row.eachCell({ includeEmpty: true }, (cell, c) => {
      if (!cell.note) return;
      const { w, h } = noteBoxPx(noteText(cell.note));
      // Same top-left corner exceljs uses: next column, one row above.
      const left0 = c; // 0-based index of the column right of the cell
      const leftOff = 6;
      const top0 = Math.max(r - 2, 0);
      const topOff = 4;
      const [right0, rightOff] = walk(left0, leftOff, w, (i0) => colPx(ws, i0 + 1));
      const [bottom0, bottomOff] = walk(top0, topOff, h, (i0) => rowPx(ws, i0 + 1));
      boxes.set(`${r - 1}|${c - 1}`, {
        anchor: [left0, leftOff, top0, topOff, right0, rightOff, bottom0, bottomOff].join(", "),
        wPt: Math.round(w * 0.75 * 10) / 10,
        hPt: Math.round(h * 0.75 * 10) / 10,
      });
    });
  });
  return boxes;
}

/** Resize the note boxes of a workbook already written with `wb.xlsx.writeBuffer()`. */
export async function sizeNotesToContent(wb: ExcelJS.Workbook, written: ArrayBuffer | Buffer): Promise<Buffer> {
  const sheets = wb.worksheets
    .map((ws) => ({ id: ws.id, boxes: sheetBoxes(ws) }))
    .filter((s) => s.boxes.size > 0);
  if (sheets.length === 0) return Buffer.from(written as ArrayBuffer);

  const zip = await JSZip.loadAsync(written);
  for (const { id, boxes } of sheets) {
    const path = `xl/drawings/vmlDrawing${id}.vml`;
    const file = zip.file(path);
    if (!file) continue;
    const vml = await file.async("string");
    const out = vml.replace(/<v:shape\b[\s\S]*?<\/v:shape>/g, (shape) => {
      const row = shape.match(/<x:Row>(\d+)<\/x:Row>/)?.[1];
      const col = shape.match(/<x:Column>(\d+)<\/x:Column>/)?.[1];
      const box = row !== undefined && col !== undefined ? boxes.get(`${row}|${col}`) : undefined;
      if (!box) return shape;
      return shape
        .replace(/<x:Anchor>[^<]*<\/x:Anchor>/, `<x:Anchor>${box.anchor}</x:Anchor>`)
        .replace(/width:[\d.]+pt/, `width:${box.wPt}pt`)
        .replace(/height:[\d.]+pt/, `height:${box.hPt}pt`);
    });
    zip.file(path, out);
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
