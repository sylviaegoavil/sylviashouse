import { NextRequest } from "next/server";
import { requireGrundfosAdmin, dbError } from "@/lib/grundfos/server";
import { isValidPeriodo, periodRange } from "@/lib/grundfos/core";

/**
 * "Borrar mes" of GRUNDFOS (like ILM's): rations of a settlement period.
 *   GET    ?periodo=YYYY-MM → counts { txt, manual, productos } for the confirmation
 *   DELETE { periodo, mode: "txt" | "all" }
 *     txt → only the rations loaded from the TXT (manual edits are kept)
 *     all → every ration of the period + its manual products
 * Super admin only, as in ILM.
 */
async function gate() {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth;
  if (auth.ctx.profile.role !== "super_admin") {
    return { ok: false as const, response: Response.json({ error: "Solo el super administrador puede borrar un mes." }, { status: 403 }) };
  }
  return auth;
}

export async function GET(request: NextRequest) {
  const auth = await gate();
  if (!auth.ok) return auth.response;
  const periodo = request.nextUrl.searchParams.get("periodo");
  if (!isValidPeriodo(periodo)) return Response.json({ error: "Periodo inválido" }, { status: 400 });
  const { start, end } = periodRange(periodo);
  const count = (origen: "txt" | "manual") =>
    auth.supabase.from("grundfos_raciones").select("id", { count: "exact", head: true }).eq("origen", origen).gte("fecha", start).lte("fecha", end);
  const [txt, manual, productos] = await Promise.all([
    count("txt"),
    count("manual"),
    auth.supabase.from("grundfos_productos").select("id", { count: "exact", head: true }).eq("periodo", periodo),
  ]);
  const err = txt.error ?? manual.error ?? productos.error;
  if (err) return dbError(err);
  return Response.json({ txt: txt.count ?? 0, manual: manual.count ?? 0, productos: productos.count ?? 0 });
}

export async function DELETE(request: NextRequest) {
  const auth = await gate();
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  const periodo = body?.periodo;
  const mode = body?.mode === "all" ? "all" : body?.mode === "txt" ? "txt" : null;
  if (!isValidPeriodo(periodo)) return Response.json({ error: "Periodo inválido" }, { status: 400 });
  if (!mode) return Response.json({ error: "Modo inválido" }, { status: 400 });
  const { start, end } = periodRange(periodo);

  let q = auth.supabase.from("grundfos_raciones").delete({ count: "exact" }).gte("fecha", start).lte("fecha", end);
  if (mode === "txt") q = q.eq("origen", "txt");
  const rac = await q;
  if (rac.error) return dbError(rac.error);

  let productos = 0;
  if (mode === "all") {
    const prod = await auth.supabase.from("grundfos_productos").delete({ count: "exact" }).eq("periodo", periodo);
    if (prod.error) return dbError(prod.error);
    productos = prod.count ?? 0;
  }
  return Response.json({ raciones: rac.count ?? 0, productos });
}
