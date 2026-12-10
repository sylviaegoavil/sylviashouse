import { NextRequest } from "next/server";
import { requireGrundfosAdmin, dbError } from "@/lib/grundfos/server";

/**
 * PUT /api/grundfos/raciones — fija la cantidad de una persona en un día.
 * Una edición a mano queda con origen 'manual' (recargar el TXT no la pisa).
 * cantidad 0 → se borra la fila. `nota` es opcional (Pedidos manuales); si no
 * se envía, se conserva la que tenía.
 */
export async function PUT(request: NextRequest) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  const personaId = String(body?.persona_id ?? "");
  const fecha = String(body?.fecha ?? "");
  const cantidad = Number(body?.cantidad);
  if (!personaId || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !Number.isInteger(cantidad) || cantidad < 0 || cantidad > 50) {
    return Response.json({ error: "Datos inválidos" }, { status: 400 });
  }

  if (cantidad === 0) {
    const { error } = await auth.supabase.from("grundfos_raciones").delete().eq("persona_id", personaId).eq("fecha", fecha);
    if (error) return dbError(error);
    return Response.json({ ok: true, deleted: true });
  }

  const row: { persona_id: string; fecha: string; cantidad: number; origen: "manual"; nota?: string | null } =
    { persona_id: personaId, fecha, cantidad, origen: "manual" };
  if (body && "nota" in body) row.nota = String(body.nota ?? "").trim().slice(0, 300) || null;
  const { data, error } = await auth.supabase
    .from("grundfos_raciones")
    .upsert(row, { onConflict: "persona_id,fecha" })
    .select("id, persona_id, fecha, cantidad, origen, nota")
    .single();
  if (error) return dbError(error);
  return Response.json(data);
}
