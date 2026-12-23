import { NextRequest } from "next/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase-server";
import { canEdit, getAuthContext } from "@/lib/auth";
import { adicionalesAbiertos, composeAdicionalNotes, splitAdicionalNotes } from "@/lib/adicional-notes";
import { logAudit } from "@/lib/audit";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthContext();
    if (!ctx || ctx.profile.role !== "super_admin") {
      return Response.json({ error: "No autorizado" }, { status: 403 });
    }

    const { id: orderId } = await params;
    if (!orderId) {
      return Response.json({ error: "Falta el id del pedido" }, { status: 400 });
    }

    const supabase = createServiceRoleSupabaseClient();

    // Fetch order first to log context
    const { data: order } = await supabase
      .from("orders")
      .select("id, group_id, worker_id, order_date")
      .eq("id", orderId)
      .maybeSingle();

    if (!order) {
      return Response.json({ error: "Pedido no encontrado" }, { status: 404 });
    }

    const { error } = await supabase.from("orders").delete().eq("id", orderId);

    if (error) return Response.json({ error: error.message }, { status: 500 });

    await logAudit("delete_order", "orders", order.group_id, {
      orderId,
      date: order.order_date,
      workerId: order.worker_id,
      deletedBy: ctx.profile.email,
    });

    return Response.json({ deleted: 1 });
  } catch (err) {
    console.error("Error in DELETE /api/orders/[id]:", err);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

/**
 * PATCH /api/orders/[id]  { comment: string | null }
 * Adds / edits the comment of an adicional (is_additional = true). The original
 * TXT text of a WhatsApp adicional is kept; only the comment changes.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthContext();
    if (!ctx || !canEdit(ctx.profile.role)) {
      return Response.json({ error: "No autorizado" }, { status: 403 });
    }

    const { id: orderId } = await params;
    const body = await request.json().catch(() => ({}));
    const comment = typeof body?.comment === "string" ? body.comment.slice(0, 300) : null;

    const supabase = createServiceRoleSupabaseClient();
    const { data: order } = await supabase
      .from("orders")
      .select("id, group_id, order_date, is_additional, source, notes")
      .eq("id", orderId)
      .maybeSingle();

    if (!order) return Response.json({ error: "Pedido no encontrado" }, { status: 404 });
    if (!order.is_additional) {
      return Response.json({ error: "Solo se puede comentar un adicional" }, { status: 400 });
    }
    if (ctx.profile.role !== "super_admin" && !ctx.authorizedGroupIds.includes(order.group_id)) {
      return Response.json({ error: "No autorizado" }, { status: 403 });
    }
    if (!adicionalesAbiertos(order.order_date)) {
      return Response.json(
        { error: "Ese mes ya está facturado: sus adicionales no se editan" },
        { status: 400 }
      );
    }

    const { txt } = splitAdicionalNotes(order.notes, order.source);
    const notes = composeAdicionalNotes(txt, comment);
    const { error } = await supabase.from("orders").update({ notes }).eq("id", orderId);
    if (error) return Response.json({ error: error.message }, { status: 500 });

    await logAudit("edit_adicional_comment", "orders", order.group_id, {
      orderId,
      date: order.order_date,
      before: order.notes,
      after: notes,
      editedBy: ctx.profile.email,
    });

    return Response.json({ notes });
  } catch (err) {
    console.error("Error in PATCH /api/orders/[id]:", err);
    return Response.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
