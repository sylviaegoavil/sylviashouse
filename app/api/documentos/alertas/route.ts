import { NextRequest } from "next/server";
import { cleanAlertas, DEFAULT_ALERTAS } from "@/lib/documentos";
import { requireDocumentosAdmin, dbError } from "@/lib/documentos-server";

const COLUMNS = "destinatarios, dias_aviso, recordatorio_vencido, resumen_semanal";

/** GET /api/documentos/alertas — saved configuration (defaults if none). No emails are sent here. */
export async function GET() {
  const auth = await requireDocumentosAdmin();
  if (!auth.ok) return auth.response;
  const { data, error } = await auth.supabase.from("documentos_alertas_config").select(COLUMNS).eq("id", 1).maybeSingle();
  if (error) return dbError(error);
  return Response.json(data ? cleanAlertas(data) : DEFAULT_ALERTAS);
}

/** PUT /api/documentos/alertas — save configuration only (sending is Paso B). */
export async function PUT(request: NextRequest) {
  const auth = await requireDocumentosAdmin();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  const cfg = cleanAlertas(body ?? {});
  const { data, error } = await auth.supabase
    .from("documentos_alertas_config")
    .upsert({ id: 1, ...cfg, updated_at: new Date().toISOString() })
    .select(COLUMNS)
    .single();
  if (error) return dbError(error);
  return Response.json(cleanAlertas(data));
}
