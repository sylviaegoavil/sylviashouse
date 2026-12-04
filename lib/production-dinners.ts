/**
 * Production dinners ("cenas de producción").
 *
 * They are not rows in `orders`: they are entered day by day as the manual
 * product type named "CENAS PRODUCCIÓN" (table manual_product_types) in the
 * PRODUCCION group. lib/excel.ts builds the consolidado row "CENAS PRODUCCIÓN"
 * from that same manual product type (buildManualProductDailyQty(...,
 * "CENAS PRODUCCIÓN")) and bills it at the dinner price.
 *
 * Used by the "Raciones del mes" cards (Inicio and Dashboard) so they count
 * orders + production dinners. Other manual products (café, gaseosas,
 * bocaditos, desayunos…) are extras, not meals, and are NOT counted.
 */

import type { createBrowserSupabaseClient } from "@/lib/supabase";

/** Name of the manual product type, exactly as lib/excel.ts matches it. */
export const PRODUCTION_DINNERS_PRODUCT_TYPE = "CENAS PRODUCCIÓN";

/** Total quantity of production dinners for the given groups between two dates (inclusive). */
export async function sumProductionDinners(
  supabase: ReturnType<typeof createBrowserSupabaseClient>,
  groupIds: string[],
  from: string,
  to: string,
): Promise<number> {
  if (groupIds.length === 0) return 0;
  const { data, error } = await supabase
    .from("manual_products")
    .select("quantity, manual_product_types!inner(name)")
    .eq("manual_product_types.name", PRODUCTION_DINNERS_PRODUCT_TYPE)
    .in("group_id", groupIds)
    .gte("product_date", from)
    .lte("product_date", to)
    .limit(10000);
  if (error) throw error;
  return (data ?? []).reduce((sum, row) => sum + Number(row.quantity ?? 0), 0);
}
