import { NextRequest } from "next/server";
import { requireGrundfosAdmin, dbError, cleanProducto } from "@/lib/grundfos/server";
import { isValidPeriodo } from "@/lib/grundfos/core";

/** POST /api/grundfos/productos — producto manual del periodo (ej. canasta de frutas). */
export async function POST(request: NextRequest) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  if (!isValidPeriodo(body?.periodo)) return Response.json({ error: "Periodo inválido" }, { status: 400 });
  const clean = cleanProducto(body ?? {});
  if (!clean.ok) return Response.json({ error: clean.error }, { status: 400 });
  const { data, error } = await auth.supabase
    .from("grundfos_productos")
    .insert({ periodo: body.periodo, ...clean.value })
    .select("id, periodo, nombre, cantidad, costo_unitario")
    .single();
  if (error) return dbError(error);
  return Response.json(data, { status: 201 });
}
