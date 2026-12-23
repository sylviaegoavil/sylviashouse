/**
 * Comment of an adicional (orders with is_additional = true).
 *
 * `notes` keeps the original TXT text and, optionally, a comment added by hand:
 *   "Elvis Camargo/76623835/adicional | Nota: pidió para su visita"
 * Manual adicionales (source='manual') have no TXT text: their notes are the comment.
 */

const NOTA_SEP = " | Nota: ";

/**
 * First day on which TXT adicionales are saved, commented and billed in every
 * group. Months before it are already billed and must stay exactly as they are:
 * no TXT adicional is added to / removed from them, their comments are not
 * editable and their billing total ignores adicionales (as it always did).
 */
export const ADICIONALES_DESDE = "2026-12-01";

/** Whether a day (YYYY-MM-DD) is open for the adicionales rules above. */
export function adicionalesAbiertos(date: string): boolean {
  return date >= ADICIONALES_DESDE;
}

/** TXT line as shown in the comment: no list number ("5."), single spaces. */
export function adicionalText(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\d{1,3}\s*[.\-)]\s*/, "")
    .replace(/\s*\/\s*/g, "/")
    .slice(0, 300);
}

export function splitAdicionalNotes(
  notes: string | null,
  source: string
): { txt: string; comment: string } {
  const n = notes ?? "";
  if (source !== "whatsapp") return { txt: "", comment: n };
  const i = n.indexOf(NOTA_SEP);
  return i < 0 ? { txt: n, comment: "" } : { txt: n.slice(0, i), comment: n.slice(i + NOTA_SEP.length) };
}

export function composeAdicionalNotes(txt: string, comment: string | null): string | null {
  const t = txt.trim();
  const c = (comment ?? "").trim();
  if (t && c) return `${t}${NOTA_SEP}${c}`;
  return t || c || null;
}
