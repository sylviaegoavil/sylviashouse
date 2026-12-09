/**
 * Text describing the orders of one worker on one day.
 * Shared by the grid tooltip (AttendanceGrid) and the Excel cell notes
 * (lib/excel.ts) so both always show the same information.
 */

export interface TooltipOrder {
  source: "whatsapp" | "manual" | string;
  notes: string | null;
  special_price: number | null;
  special_label: string | null;
}

export function isSpecialOrder(o: Pick<TooltipOrder, "special_price">): boolean {
  return o.special_price != null;
}

function specialText(o: TooltipOrder): string {
  const label = o.special_label?.trim() ? ` — ${o.special_label.trim()}` : "";
  const price = `S/${Number(o.special_price).toFixed(2)}`;
  const note = o.notes ? ` — ${o.notes}` : "";
  return `Especial ${price}${label}${note}`;
}

/** Whether a cell deserves a tooltip/note (same rule the grid uses). */
export function needsOrderTooltip(cellOrders: TooltipOrder[]): boolean {
  return cellOrders.length > 1 || cellOrders.some((o) => o.notes) || cellOrders.some(isSpecialOrder);
}

/**
 * Stricter rule for Excel notes: only when the text adds something beyond the
 * number in the cell — several orders, a special order, or a manual order with
 * a note. (WhatsApp orders store the raw message in `notes`, which the tooltip
 * never shows, so a single WhatsApp order gets no note.)
 */
export function needsExcelNote(cellOrders: TooltipOrder[]): boolean {
  return (
    cellOrders.length > 1 ||
    cellOrders.some(isSpecialOrder) ||
    cellOrders.some((o) => o.source === "manual" && !!o.notes)
  );
}

export function buildOrderTooltipText(cellOrders: TooltipOrder[]): string {
  const specials = cellOrders.filter(isSpecialOrder);
  const header = `${cellOrders.length} pedido${cellOrders.length !== 1 ? "s" : ""}`;

  // Single special order: one line, e.g. "1 pedido - Especial S/25.00"
  if (cellOrders.length === 1 && specials.length === 1) {
    return `${header} - ${specialText(specials[0])}`;
  }

  const waCount = cellOrders.filter((o) => o.source === "whatsapp" && !isSpecialOrder(o)).length;
  const manualNormal = cellOrders.filter((o) => o.source === "manual" && !isSpecialOrder(o));
  const lines: string[] = [header];
  if (waCount > 0) lines.push(`- WhatsApp: ${waCount}`);
  if (manualNormal.length > 0) {
    const notes = manualNormal.flatMap((o) => (o.notes ? [o.notes] : []));
    lines.push(notes.length > 0
      ? `- Manual: ${manualNormal.length} — ${notes.join("; ")}`
      : `- Manual: ${manualNormal.length}`
    );
  }
  for (const o of specials) {
    lines.push(`- ${specialText(o)}`);
  }
  return lines.join("\n");
}

/**
 * Text for one day of the ADICIONALES row (is_additional orders of that day).
 * Shared by the grid tooltip and the Excel cell note. Returns null when the grid
 * shows no tooltip for that cell (same rule as the grid).
 *
 * @param dayAdic  is_additional orders of the day
 * @param waCount  adicionales counted outside `orders` (legacy WhatsApp counts; 0 today)
 */
export function buildAdicionalTooltipText(dayAdic: TooltipOrder[], waCount = 0): string | null {
  const count = waCount + dayAdic.length;
  // is_additional rows saved from the TXT (source='whatsapp') vs. added by hand ('manual')
  const txtOrders = dayAdic.filter((o) => o.source === "whatsapp");
  const manualOrders = dayAdic.filter((o) => o.source !== "whatsapp");
  const needsTooltip = count > 0 && (
    (waCount > 0 || txtOrders.length > 0) && manualOrders.length > 0 ||
    dayAdic.some((o) => o.notes)
  );
  if (!needsTooltip) return null;

  const lines: string[] = [`${count} adicional${count !== 1 ? "es" : ""}`];
  if (waCount > 0) lines.push(`- WhatsApp: ${waCount}`);
  if (txtOrders.length > 0) {
    const notes = txtOrders.flatMap((o) => (o.notes ? [o.notes] : []));
    lines.push(notes.length > 0
      ? `- TXT: ${txtOrders.length} — ${notes.join("; ")}`
      : `- TXT: ${txtOrders.length}`
    );
  }
  if (manualOrders.length > 0) {
    const notes = manualOrders.flatMap((o) => (o.notes ? [o.notes] : []));
    lines.push(notes.length > 0
      ? `- Manual: ${manualOrders.length} — ${notes.join("; ")}`
      : `- Manual: ${manualOrders.length}`
    );
  }
  return lines.join("\n");
}
