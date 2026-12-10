import { requireGrundfosReader, dbError } from "@/lib/grundfos/server";
import type { Grupo } from "@/lib/grundfos/core";

/** GET /api/grundfos/resumen — personas activas del padrón, por grupo (tarjeta del selector de cliente). */
export async function GET() {
  const auth = await requireGrundfosReader();
  if (!auth.ok) return auth.response;
  const { data, error } = await auth.supabase.from("grundfos_personas").select("grupo").eq("activo", true).limit(5000);
  if (error) return dbError(error);
  const porGrupo: Record<Grupo, number> = { gpe: 0, externo: 0, lider: 0 };
  for (const r of data ?? []) if (r.grupo in porGrupo) porGrupo[r.grupo as Grupo]++;
  return Response.json({ activos: (data ?? []).length, porGrupo });
}
