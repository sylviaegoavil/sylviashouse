import { NextRequest } from "next/server";
import { requireGrundfosAdmin, dbError, loadConfig } from "@/lib/grundfos/server";
import { isValidPeriodo, periodRange, shiftPeriodo } from "@/lib/grundfos/core";
import { facturacionPorPeriodo } from "@/lib/grundfos/dashboard";

const MESES = 12;
const PAGE = 1000;

/**
 * GET /api/grundfos/facturacion?periodo=YYYY-MM — settlement of that period
 * and the 11 before it (same rule as the grilla: GPE + Externo × precio,
 * + productos, + IGV).
 */
export async function GET(request: NextRequest) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const periodo = request.nextUrl.searchParams.get("periodo");
  if (!isValidPeriodo(periodo)) return Response.json({ error: "Periodo inválido" }, { status: 400 });

  const periodos = Array.from({ length: MESES }, (_, i) => shiftPeriodo(periodo, i - MESES + 1));
  const start = periodRange(periodos[0]).start;
  const end = periodRange(periodo).end;
  const supabase = auth.supabase;

  const [personas, productos] = await Promise.all([
    supabase.from("grundfos_personas").select("id, grupo").limit(5000),
    supabase.from("grundfos_productos").select("periodo, cantidad, costo_unitario").in("periodo", periodos),
  ]);
  const err = personas.error ?? productos.error;
  if (err) return dbError(err);

  // Rations of 12 periods can pass the API's row cap: read them in pages.
  const raciones: { persona_id: string; fecha: string; cantidad: number }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("grundfos_raciones")
      .select("persona_id, fecha, cantidad")
      .gte("fecha", start)
      .lte("fecha", end)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) return dbError(error);
    raciones.push(...(data ?? []).map((r) => ({ ...r, cantidad: Number(r.cantidad) })));
    if (!data || data.length < PAGE) break;
  }

  const config = await loadConfig(supabase);
  const filas = facturacionPorPeriodo(
    periodos,
    (personas.data ?? []) as { id: string; grupo: "gpe" | "externo" | "lider" }[],
    raciones,
    (productos.data ?? []).map((p) => ({ periodo: p.periodo, cantidad: Number(p.cantidad), costo_unitario: Number(p.costo_unitario) })),
    config,
  );
  return Response.json({ periodo, config, periodos: filas });
}
