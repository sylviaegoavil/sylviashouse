import { NextRequest } from "next/server";
import { requireGrundfosAdmin, dbError, loadGrillaData } from "@/lib/grundfos/server";
import { isValidPeriodo } from "@/lib/grundfos/core";
import { generateGrundfosExcel, grundfosExcelFileName } from "@/lib/grundfos/excel";

/** GET /api/grundfos/excel?periodo=YYYY-MM — settlement Excel with the grilla's data. */
export async function GET(request: NextRequest) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const periodo = request.nextUrl.searchParams.get("periodo");
  if (!isValidPeriodo(periodo)) return Response.json({ error: "Periodo inválido" }, { status: 400 });

  const res = await loadGrillaData(auth.supabase, periodo);
  if ("error" in res) return dbError(res.error);

  // Client name / RUC for the header (falls back to "GRUNDFOS").
  const { data: clientRow } = await auth.supabase
    .from("clients")
    .select("name, ruc")
    .ilike("name", "%GRUNDFOS%")
    .limit(1)
    .maybeSingle();

  const buffer = await generateGrundfosExcel({
    ...res.data,
    client: clientRow ? { name: clientRow.name, ruc: clientRow.ruc ?? null } : null,
    issuedOn: new Date().toLocaleDateString("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric" }),
  });
  const name = grundfosExcelFileName(periodo);
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
