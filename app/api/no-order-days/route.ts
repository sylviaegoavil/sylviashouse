import { NextRequest } from "next/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase-server";
import { getAuthContext } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET — days marked "sin pedidos" of a group in a month.
 * Read with the service role (after checking the session), the same client that
 * POST/DELETE write with. Before, it read with the anon key and no session, so it
 * could return fewer days than the table has: the grid then showed marked days as
 * unmarked (wrong "% cargado") and clicking them tried to INSERT a duplicate.
 */
export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = request.nextUrl;
  const groupId = searchParams.get("groupId");
  const month = searchParams.get("month"); // "YYYY-MM"

  if (!groupId || !month) {
    return Response.json({ error: "Faltan parámetros" }, { status: 400 });
  }

  if (ctx.profile.role !== "super_admin" && !ctx.authorizedGroupIds.includes(groupId)) {
    return Response.json({ error: "No autorizado" }, { status: 403 });
  }

  const [y, m] = month.split("-");
  const startDate = `${y}-${m}-01`;
  const lastDay = new Date(Number(y), Number(m), 0).getDate();
  const endDate = `${y}-${m}-${String(lastDay).padStart(2, "0")}`;

  const supabase = createServiceRoleSupabaseClient();
  const { data, error } = await supabase
    .from("no_order_days")
    .select("no_order_date")
    .eq("group_id", groupId)
    .gte("no_order_date", startDate)
    .lte("no_order_date", endDate);

  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json((data ?? []).map((r) => r.no_order_date));
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx || (ctx.profile.role !== "super_admin" && ctx.profile.role !== "client_admin")) {
    return Response.json({ error: "No autorizado" }, { status: 403 });
  }

  const { groupId, date } = await request.json();
  if (!groupId || !date || !DATE_RE.test(date)) {
    return Response.json({ error: "Faltan parámetros" }, { status: 400 });
  }

  const supabase = createServiceRoleSupabaseClient();

  // A day with real orders (adicionales included) can't be marked "sin pedidos".
  const { count, error: countError } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("group_id", groupId)
    .eq("order_date", date);
  if (countError) return Response.json({ error: "Error al verificar pedidos del día" }, { status: 500 });
  if ((count ?? 0) > 0) {
    return Response.json(
      { error: `El día tiene ${count} pedido${count === 1 ? "" : "s"}: no se puede marcar como sin pedidos` },
      { status: 409 }
    );
  }

  // Idempotent: if the day is already marked (group_id + no_order_date), do nothing
  // (ON CONFLICT DO NOTHING) instead of failing with the raw duplicate-key error.
  const { error } = await supabase.from("no_order_days").upsert(
    { group_id: groupId, no_order_date: date, confirmed_by: ctx.profile.id },
    { onConflict: "group_id,no_order_date", ignoreDuplicates: true }
  );

  if (error) return Response.json({ error: "Error al marcar el día" }, { status: 500 });
  await logAudit("mark_no_order_day", "no_order_days", groupId, { date, by: ctx.profile.email });
  return Response.json({ success: true });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx || (ctx.profile.role !== "super_admin" && ctx.profile.role !== "client_admin")) {
    return Response.json({ error: "No autorizado" }, { status: 403 });
  }

  const { groupId, date } = await request.json();
  if (!groupId || !date || !DATE_RE.test(date)) {
    return Response.json({ error: "Faltan parámetros" }, { status: 400 });
  }

  // Idempotent: deleting a day that isn't marked is not an error.
  const supabase = createServiceRoleSupabaseClient();
  const { error } = await supabase
    .from("no_order_days")
    .delete()
    .eq("group_id", groupId)
    .eq("no_order_date", date);

  if (error) return Response.json({ error: "Error al desmarcar el día" }, { status: 500 });
  await logAudit("unmark_no_order_day", "no_order_days", groupId, { date, by: ctx.profile.email });
  return Response.json({ success: true });
}
