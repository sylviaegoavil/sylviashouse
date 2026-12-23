import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * First month whose prices can be edited and whose manual-product prices come
 * from `manual_product_type_prices` (precio por mes).
 *
 * Months before this are already billed: they keep using exactly what they used
 * until now — the product's base price (`manual_product_types.unit_price`) — and
 * their prices can no longer be edited. Rows of `manual_product_type_prices`
 * dated before this (e.g. the old 2026-04-01 row, never read because the table
 * had no RLS policy) are ignored everywhere, so they cannot move any month.
 */
export const PRECIOS_MES_DESDE = "2026-12-01";

/** "YYYY-MM" or "YYYY-MM-DD" → true when the month is open (>= PRECIOS_MES_DESDE). */
export function mesPreciosAbierto(monthOrDate: string): boolean {
  return `${monthOrDate.slice(0, 7)}-01` >= PRECIOS_MES_DESDE;
}

/**
 * Month price of each manual product type for the month starting at
 * `startOfMonth` (YYYY-MM-01): the most recent row with
 * PRECIOS_MES_DESDE <= effective_from <= startOfMonth.
 * Closed months → empty map (callers fall back to the base price, as before).
 */
export async function fetchProductMonthPrices(
  supabase: Pick<SupabaseClient, "from">,
  startOfMonth: string,
): Promise<Map<string, { price: number; effectiveFrom: string }>> {
  const map = new Map<string, { price: number; effectiveFrom: string }>();
  if (!mesPreciosAbierto(startOfMonth)) return map;
  const { data } = await supabase
    .from("manual_product_type_prices")
    .select("product_type_id, unit_price, effective_from")
    .gte("effective_from", PRECIOS_MES_DESDE)
    .lte("effective_from", startOfMonth)
    .order("effective_from", { ascending: false });
  for (const row of data ?? []) {
    if (!map.has(row.product_type_id)) {
      map.set(row.product_type_id, { price: Number(row.unit_price), effectiveFrom: row.effective_from });
    }
  }
  return map;
}

// ─── Display helpers (Productos Manuales) ────────────────────────────────────
// Same cutoff rule as fetchProductMonthPrices, applied in memory over the rows
// of manual_product_type_prices. Display only — billing/Excel don't use these.

export interface ProductMonthPriceRow {
  product_type_id: string;
  unit_price: number;
  effective_from: string;
  updated_at?: string | null;
  created_at?: string | null;
}

export interface EffectiveProductPrice {
  price: number;
  /** "mes": precio por mes vigente; "base": precio base del producto. */
  source: "mes" | "base";
  effectiveFrom: string | null;
  /** When the month price was saved (updated_at / created_at), if the table has it. */
  savedAt: string | null;
}

/** Effective price of a product for the month of `date` (YYYY-MM-DD or YYYY-MM). */
export function effectiveProductPrice(
  rows: ProductMonthPriceRow[],
  productTypeId: string,
  basePrice: number,
  date: string,
): EffectiveProductPrice {
  const startOfMonth = `${date.slice(0, 7)}-01`;
  if (mesPreciosAbierto(startOfMonth)) {
    let best: ProductMonthPriceRow | null = null;
    for (const r of rows) {
      if (r.product_type_id !== productTypeId) continue;
      if (r.effective_from < PRECIOS_MES_DESDE || r.effective_from > startOfMonth) continue;
      if (!best || r.effective_from > best.effective_from) best = r;
    }
    if (best) {
      return {
        price: Number(best.unit_price),
        source: "mes",
        effectiveFrom: best.effective_from,
        savedAt: best.updated_at ?? best.created_at ?? null,
      };
    }
  }
  return { price: Number(basePrice), source: "base", effectiveFrom: null, savedAt: null };
}
