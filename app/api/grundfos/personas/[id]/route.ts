import { NextRequest } from "next/server";
import {
  requireGrundfosAdmin, dbError, cleanPersona, replaceIdentificadores, toPersona, PERSONA_SELECT,
} from "@/lib/grundfos/server";
import { logAudit } from "@/lib/audit";

/** PATCH /api/grundfos/personas/:id — editar persona; si llegan identificadores, se reemplazan. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const clean = cleanPersona(body ?? {});
  if (!clean.ok) return Response.json({ error: clean.error }, { status: 400 });

  const { error } = await auth.supabase.from("grundfos_personas").update(clean.value).eq("id", id);
  if (error) return dbError(error);
  if (clean.identificadores) {
    const idErr = await replaceIdentificadores(auth.supabase, id, clean.identificadores);
    if (idErr) return dbError(idErr);
  }
  const { data, error: e2 } = await auth.supabase.from("grundfos_personas").select(PERSONA_SELECT).eq("id", id).single();
  if (e2) return dbError(e2);
  await logAudit("update_grundfos_persona", "grundfos_personas", id, { nombre: clean.value.nombre, by: auth.ctx.profile.email });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return Response.json(toPersona(data as any));
}

/** DELETE /api/grundfos/personas/:id — borra la persona y sus raciones/identificadores. */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const { error } = await auth.supabase.from("grundfos_personas").delete().eq("id", id);
  if (error) return dbError(error);
  await logAudit("delete_grundfos_persona", "grundfos_personas", id, { by: auth.ctx.profile.email });
  return Response.json({ ok: true });
}
