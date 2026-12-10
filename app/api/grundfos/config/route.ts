import { NextRequest } from "next/server";
import { requireGrundfosAdmin, requireGrundfosReader, dbError, loadConfig } from "@/lib/grundfos/server";
import { logAudit } from "@/lib/audit";

export async function GET() {
  const auth = await requireGrundfosReader();
  if (!auth.ok) return auth.response;
  return Response.json(await loadConfig(auth.supabase));
}

/** PUT /api/grundfos/config — precio por almuerzo (sin IGV), valor a descontar, IGV %. */
export async function PUT(request: NextRequest) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  const precio = Number(body?.precio_almuerzo);
  const descuento = Number(body?.valor_descuento);
  const igv = Number(body?.igv_pct);
  if (![precio, descuento, igv].every((n) => Number.isFinite(n) && n >= 0) || igv > 100) {
    return Response.json({ error: "Valores inválidos" }, { status: 400 });
  }
  const value = { id: 1, precio_almuerzo: precio, valor_descuento: descuento, igv_pct: igv };
  const { error } = await auth.supabase.from("grundfos_config").upsert(value, { onConflict: "id" });
  if (error) return dbError(error);
  await logAudit("update_grundfos_config", "grundfos_config", "1", { ...value, by: auth.ctx.profile.email });
  return Response.json(await loadConfig(auth.supabase));
}
