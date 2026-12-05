/**
 * POST /api/documentos/import — Excel import (same flow as the workers importer):
 * without `confirm` it returns a preview; with confirm=true it inserts the new rows.
 *
 * Columns (matched by header text, any order, any sheet):
 *   TIPO DE SEGURO · ASEGURADO · DNI/C.E. · INICIO VIGENCIA · FIN VIGENCIA
 *   optional: COMPAÑÍA DE SEGUROS · N° PÓLIZA / N° CONTRATO ("NA" or empty = null)
 * "DÍAS POR VENCER" and "STATUS" are ignored: they are recalculated on screen.
 */

import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { cleanDocumento, normalizeTipo, type DocImportPreview, type DocImportRow } from "@/lib/documentos";
import { requireDocumentosAdmin, dbError } from "@/lib/documentos-server";
import { logAudit } from "@/lib/audit";

type Col = "tipo" | "asegurado" | "dni" | "inicio" | "fin" | "compania" | "numero_poliza";

function norm(v: unknown): string {
  return normalizeTipo(String(v ?? "")).replace(/[.:]/g, "");
}

function headerCol(text: string): Col | null {
  if (!text) return null;
  if (/DIAS|STATUS|ESTADO/.test(text)) return null; // recalculated, ignored
  if (/COMPANIA|ASEGURADORA/.test(text)) return "compania";           // COMPAÑÍA DE SEGUROS
  if (/POLIZA|CONTRATO|PLACA|REFERENCIA/.test(text) && !text.includes("TIPO")) return "numero_poliza"; // N° PÓLIZA / N° CONTRATO
  if (text.includes("TIPO")) return "tipo";
  if (text.includes("ASEGURADO") || text === "TITULAR" || text.includes("NOMBRE")) return "asegurado";
  if (text.includes("DNI") || text.startsWith("C E") || text.includes("DOCUMENTO DE IDENTIDAD")) return "dni";
  if (text.includes("INICIO")) return "inicio";
  if (text.includes("FIN") || text.includes("VENCIMIENTO")) return "fin";
  return null;
}

function cellValue(cell: ExcelJS.Cell): unknown {
  const v = cell.value;
  if (v && typeof v === "object" && "result" in (v as object)) return (v as { result: unknown }).result;
  if (v && typeof v === "object" && "richText" in (v as object)) {
    return (v as { richText: { text: string }[] }).richText.map((r) => r.text).join("");
  }
  if (v && typeof v === "object" && "text" in (v as object)) return (v as { text: unknown }).text;
  return v;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Excel date (Date, serial number, "dd/mm/yyyy" or "yyyy-mm-dd") → "YYYY-MM-DD" | "" | null (invalid). */
function toIsoDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) {
    // ExcelJS returns dates as UTC midnight.
    return isNaN(v.getTime()) ? null : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === "number") {
    const d = new Date(Math.round((v - 25569) * 86_400_000)); // Excel serial → UTC
    return isNaN(d.getTime()) ? null : `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${y}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
  return null;
}

function toDni(v: unknown): string {
  if (v === null || v === undefined) return "";
  // Numbers lose leading zeros: pad to the 8 digits of a Peruvian DNI.
  if (typeof v === "number") return String(Math.trunc(v)).padStart(8, "0");
  return String(v).trim();
}

export async function POST(request: NextRequest) {
  const auth = await requireDocumentosAdmin();
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const confirm = formData.get("confirm") === "true";
    if (!file) return Response.json({ error: "Se requiere un archivo Excel" }, { status: 400 });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await file.arrayBuffer()) as unknown as ExcelJS.Buffer);

    const rows: DocImportRow[] = [];
    const errores: DocImportPreview["errores"] = [];
    let foundHeader = false;

    for (const ws of workbook.worksheets) {
      // Header = first row (within the first 20) with ASEGURADO and FIN VIGENCIA.
      let headerRow = 0;
      const cols = new Map<Col, number>();
      for (let r = 1; r <= Math.min(20, ws.rowCount) && !headerRow; r++) {
        const found = new Map<Col, number>();
        ws.getRow(r).eachCell((cell, c) => {
          const col = headerCol(norm(cellValue(cell)));
          if (col && !found.has(col)) found.set(col, c);
        });
        if (found.has("asegurado") && found.has("fin")) {
          headerRow = r;
          found.forEach((c, k) => cols.set(k, c));
        }
      }
      if (!headerRow) continue;
      foundHeader = true;

      const get = (row: ExcelJS.Row, k: Col) => (cols.has(k) ? cellValue(row.getCell(cols.get(k)!)) : undefined);

      for (let r = headerRow + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const asegurado = String(get(row, "asegurado") ?? "").trim();
        const tipo = String(get(row, "tipo") ?? "").trim();
        const dni = toDni(get(row, "dni"));
        const finRaw = get(row, "fin");
        if (!asegurado && !tipo && !dni && (finRaw === null || finRaw === undefined || finRaw === "")) continue; // empty row

        const ini = toIsoDate(get(row, "inicio"));
        const fin = toIsoDate(finRaw);
        if (ini === null) { errores.push({ sheet: ws.name, rowNumber: r, error: "Inicio de vigencia no es una fecha" }); continue; }
        if (!fin) { errores.push({ sheet: ws.name, rowNumber: r, error: "Fin de vigencia vacío o no es una fecha" }); continue; }

        const clean = cleanDocumento({
          tipo_documento: tipo,
          asegurado,
          dni,
          compania_seguro: get(row, "compania"),
          numero_poliza: get(row, "numero_poliza"),
          inicio_vigencia: ini,
          fin_vigencia: fin,
        });
        if (!clean.ok) { errores.push({ sheet: ws.name, rowNumber: r, error: clean.error }); continue; }
        rows.push({ ...clean.value, sheet: ws.name, rowNumber: r });
      }
    }

    if (!foundHeader) {
      return Response.json(
        { error: "No se encontró la cabecera. El Excel debe tener las columnas ASEGURADO y FIN VIGENCIA (además de TIPO DE SEGURO, DNI/C.E. e INICIO VIGENCIA)." },
        { status: 400 }
      );
    }

    // Duplicate = same DNI + type + end date already saved (or repeated in the file).
    const { data: existing, error } = await auth.supabase.from("documentos").select("dni, tipo_documento, fin_vigencia").limit(10000);
    if (error) return dbError(error);
    const key = (d: { dni: string; tipo_documento: string; fin_vigencia: string }) =>
      `${d.dni}|${normalizeTipo(d.tipo_documento)}|${d.fin_vigencia}`;
    const seen = new Set((existing ?? []).map(key));
    const nuevos: DocImportRow[] = [];
    const duplicados: DocImportRow[] = [];
    for (const r of rows) {
      const k = key(r);
      if (seen.has(k)) duplicados.push(r);
      else { seen.add(k); nuevos.push(r); }
    }

    if (!confirm) {
      const preview: DocImportPreview = { nuevos, duplicados, errores };
      return Response.json(preview);
    }

    if (nuevos.length > 0) {
      const insert = nuevos.map((r) => ({
        tipo_documento: r.tipo_documento, asegurado: r.asegurado, dni: r.dni,
        compania_seguro: r.compania_seguro, numero_poliza: r.numero_poliza,
        inicio_vigencia: r.inicio_vigencia, fin_vigencia: r.fin_vigencia,
      }));
      const { error: insErr } = await auth.supabase.from("documentos").insert(insert);
      if (insErr) return dbError(insErr);
    }
    await logAudit("import_documentos", "documentos", undefined, { inserted: nuevos.length, skipped: duplicados.length, by: auth.ctx.profile.email });
    return Response.json({ inserted: nuevos.length, skipped: duplicados.length, errores: errores.length });
  } catch (err) {
    console.error("Error in POST /api/documentos/import:", err);
    return Response.json({ error: "No se pudo leer el archivo Excel" }, { status: 400 });
  }
}
