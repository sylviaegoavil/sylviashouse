import { NextRequest } from "next/server";
import {
  requireGrundfosAdmin, requireGrundfosReader, dbError, cleanPersona, replaceIdentificadores, toPersona, PERSONA_SELECT,
} from "@/lib/grundfos/server";
import { logAudit } from "@/lib/audit";

/**
 * GET /api/grundfos/personas — padrón completo. Los identificadores de
 * WhatsApp (teléfonos) solo van a administradores; solo lectura no los ve.
 */
export async function GET() {
  const auth = await requireGrundfosReader();
  if (!auth.ok) return auth.response;
  const { data, error } = await auth.supabase
    .from("grundfos_personas")
    .select(PERSONA_SELECT)
    .order("nombre")
    .limit(5000);
  if (error) return dbError(error);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const personas = (data ?? []).map((r: any) => toPersona(r));
  return Response.json(auth.isAdmin ? personas : personas.map((p) => ({ ...p, identificadores: [] })));
}

/** POST /api/grundfos/personas — crear persona (+ identificadores). */
export async function POST(request: NextRequest) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  const clean = cleanPersona(body ?? {});
  if (!clean.ok) return Response.json({ error: clean.error }, { status: 400 });

  const { data, error } = await auth.supabase.from("grundfos_personas").insert(clean.value).select("id").single();
  if (error) return dbError(error);
  if (clean.identificadores?.length) {
    const idErr = await replaceIdentificadores(auth.supabase, data.id, clean.identificadores);
    if (idErr) {
      await auth.supabase.from("grundfos_personas").delete().eq("id", data.id);
      return dbError(idErr);
    }
  }
  const { data: full, error: e2 } = await auth.supabase
    .from("grundfos_personas").select(PERSONA_SELECT).eq("id", data.id).single();
  if (e2) return dbError(e2);
  await logAudit("create_grundfos_persona", "grundfos_personas", data.id, { nombre: clean.value.nombre, by: auth.ctx.profile.email });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return Response.json(toPersona(full as any), { status: 201 });
}
