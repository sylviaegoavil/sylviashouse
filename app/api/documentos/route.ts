import { NextRequest } from "next/server";
import { cleanDocumento } from "@/lib/documentos";
import { requireDocumentosAdmin, dbError } from "@/lib/documentos-server";
import { logAudit } from "@/lib/audit";

const COLUMNS = "id, tipo_documento, asegurado, dni, compania_seguro, numero_poliza, inicio_vigencia, fin_vigencia, created_at, updated_at";

/** GET /api/documentos — every document (admin only). */
export async function GET() {
  const auth = await requireDocumentosAdmin();
  if (!auth.ok) return auth.response;
  const { data, error } = await auth.supabase
    .from("documentos")
    .select(COLUMNS)
    .order("fin_vigencia", { ascending: true })
    .limit(5000);
  if (error) return dbError(error);
  return Response.json(data ?? []);
}

/** POST /api/documentos — create one document. */
export async function POST(request: NextRequest) {
  const auth = await requireDocumentosAdmin();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  const clean = cleanDocumento(body ?? {});
  if (!clean.ok) return Response.json({ error: clean.error }, { status: 400 });
  const { data, error } = await auth.supabase.from("documentos").insert(clean.value).select(COLUMNS).single();
  if (error) return dbError(error);
  await logAudit("create_documento", "documentos", data.id, { tipo: data.tipo_documento, by: auth.ctx.profile.email });
  return Response.json(data, { status: 201 });
}
