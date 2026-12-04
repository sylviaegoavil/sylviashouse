/**
 * Recent uploads (read-only)
 *
 * GET /api/orders/recent-uploads
 *
 * Derives the latest TXT upload per group from the `orders` table: the most
 * recent `created_at` among `source = 'whatsapp'` orders, and how many orders
 * belong to that batch. process-orders inserts rows one by one, so a batch is
 * the chain of orders whose consecutive `created_at` values are less than
 * BATCH_GAP_MS apart, walking back from the latest one.
 *
 * Groups with no WhatsApp orders are omitted.
 */

import { getAuthContext } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase-server";

const BATCH_GAP_MS = 5 * 60 * 1000;
const SCAN_LIMIT = 1000;

export async function GET() {
  try {
    const ctx = await getAuthContext();
    if (!ctx) return Response.json({ error: "No autorizado" }, { status: 401 });

    const supabase = createServerSupabaseClient();

    const { data: groups, error: groupsErr } = await supabase
      .from("groups")
      .select("id")
      .eq("client_id", ctx.selectedClientId);
    if (groupsErr) return Response.json({ error: groupsErr.message }, { status: 500 });

    const results = await Promise.all(
      (groups ?? []).map(async (g: { id: string }) => {
        const { data, error } = await supabase
          .from("orders")
          .select("created_at")
          .eq("group_id", g.id)
          .eq("source", "whatsapp")
          .order("created_at", { ascending: false })
          .limit(SCAN_LIMIT);
        if (error || !data || data.length === 0) return null;

        const times = data
          .map((r: { created_at: string | null }) => (r.created_at ? Date.parse(r.created_at) : NaN))
          .filter((t: number) => !Number.isNaN(t));
        if (times.length === 0) return null;

        let count = 1;
        for (let i = 1; i < times.length; i++) {
          if (times[i - 1] - times[i] > BATCH_GAP_MS) break;
          count++;
        }

        return {
          groupId: g.id,
          lastUploadAt: new Date(times[0]).toISOString(),
          count,
          // Scan hit the limit without finding the batch start → count is a lower bound.
          truncated: count === times.length && times.length === SCAN_LIMIT,
        };
      })
    );

    const uploads = results
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => b.lastUploadAt.localeCompare(a.lastUploadAt));

    return Response.json(uploads);
  } catch (error) {
    console.error("Error in GET /api/orders/recent-uploads:", error);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
