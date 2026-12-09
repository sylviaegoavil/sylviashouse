import { NextRequest } from "next/server";
import { requireGrundfosAdmin, dbError, toPersona, PERSONA_SELECT, loadConfig } from "@/lib/grundfos/server";
import { isValidPeriodo, periodRange } from "@/lib/grundfos/core";

/** GET /api/grundfos/grilla?periodo=YYYY-MM — personas, raciones del periodo, productos y config. */
export async function GET(request: NextRequest) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const periodo = request.nextUrl.searchParams.get("periodo");
  if (!isValidPeriodo(periodo)) return Response.json({ error: "Periodo inválido" }, { status: 400 });
  const { start, end } = periodRange(periodo);

  const [personas, raciones, productos] = await Promise.all([
    auth.supabase.from("grundfos_personas").select(PERSONA_SELECT).order("nombre").limit(5000),
    auth.supabase
      .from("grundfos_raciones")
      .select("id, persona_id, fecha, cantidad, origen, nota")
      .gte("fecha", start)
      .lte("fecha", end)
      .limit(20000),
    auth.supabase
      .from("grundfos_productos")
      .select("id, periodo, nombre, cantidad, costo_unitario")
      .eq("periodo", periodo)
      .order("created_at"),
  ]);
  const err = personas.error ?? raciones.error ?? productos.error;
  if (err) return dbError(err);

  return Response.json({
    periodo,
    range: { start, end },
    config: await loadConfig(auth.supabase),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    personas: (personas.data ?? []).map((r: any) => toPersona(r)),
    raciones: (raciones.data ?? []).map((r) => ({ ...r, cantidad: Number(r.cantidad) })),
    productos: (productos.data ?? []).map((p) => ({ ...p, cantidad: Number(p.cantidad), costo_unitario: Number(p.costo_unitario) })),
  });
}
