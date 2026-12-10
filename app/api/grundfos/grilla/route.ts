import { NextRequest } from "next/server";
import { requireGrundfosReader, dbError, loadGrillaData } from "@/lib/grundfos/server";
import { isValidPeriodo } from "@/lib/grundfos/core";

/** GET /api/grundfos/grilla?periodo=YYYY-MM — personas, raciones del periodo, productos y config. */
export async function GET(request: NextRequest) {
  const auth = await requireGrundfosReader();
  if (!auth.ok) return auth.response;
  const periodo = request.nextUrl.searchParams.get("periodo");
  if (!isValidPeriodo(periodo)) return Response.json({ error: "Periodo inválido" }, { status: 400 });
  const res = await loadGrillaData(auth.supabase, periodo);
  if ("error" in res) return dbError(res.error);
  return Response.json(res.data);
}
