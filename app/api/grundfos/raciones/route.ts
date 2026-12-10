import { NextRequest } from "next/server";
import { requireGrundfosAdmin, dbError } from "@/lib/grundfos/server";

/**
 * PUT /api/grundfos/raciones — fija la cantidad de una persona en un día.
 * Una edición a mano queda con origen 'manual' (recargar el TXT no la pisa).
 * cantidad 0 → se borra la fila.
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

  const { data, error } = await auth.supabase
    .from("grundfos_raciones")
    .upsert({ persona_id: personaId, fecha, cantidad, origen: "manual" }, { onConflict: "persona_id,fecha" })
    .select("id, persona_id, fecha, cantidad, origen, nota")
    .single();
  if (error) return dbError(error);
  return Response.json(data);
}
