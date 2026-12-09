import { NextRequest } from "next/server";
import { requireGrundfosAdmin, dbError, cleanProducto } from "@/lib/grundfos/server";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const clean = cleanProducto((await request.json().catch(() => null)) ?? {});
  if (!clean.ok) return Response.json({ error: clean.error }, { status: 400 });
  const { data, error } = await auth.supabase
    .from("grundfos_productos")
    .update(clean.value)
    .eq("id", id)
    .select("id, periodo, nombre, cantidad, costo_unitario")
    .single();
  if (error) return dbError(error);
  return Response.json(data);
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const { error } = await auth.supabase.from("grundfos_productos").delete().eq("id", id);
  if (error) return dbError(error);
  return Response.json({ ok: true });
}
