import { NextRequest } from "next/server";
import { cleanDocumento } from "@/lib/documentos";
import { requireDocumentosAdmin, dbError } from "@/lib/documentos-server";
import { logAudit } from "@/lib/audit";

const COLUMNS = "id, tipo_documento, asegurado, dni, compania_seguro, numero_poliza, inicio_vigencia, fin_vigencia, created_at, updated_at";

/** PATCH /api/documentos/[id] — edit (also used by "Registrar renovación"). */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireDocumentosAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const clean = cleanDocumento(body ?? {});
  if (!clean.ok) return Response.json({ error: clean.error }, { status: 400 });
  const { data, error } = await auth.supabase.from("documentos").update(clean.value).eq("id", id).select(COLUMNS).maybeSingle();
  if (error) return dbError(error);
  if (!data) return Response.json({ error: "Documento no encontrado" }, { status: 404 });
  await logAudit("update_documento", "documentos", id, { tipo: data.tipo_documento, fin: data.fin_vigencia, by: auth.ctx.profile.email });
  return Response.json(data);
}

/** DELETE /api/documentos/[id] */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireDocumentosAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const { data, error } = await auth.supabase.from("documentos").delete().eq("id", id).select("id, tipo_documento").maybeSingle();
  if (error) return dbError(error);
  if (!data) return Response.json({ error: "Documento no encontrado" }, { status: 404 });
  await logAudit("delete_documento", "documentos", id, { tipo: data.tipo_documento, by: auth.ctx.profile.email });
  return Response.json({ deleted: 1 });
}
