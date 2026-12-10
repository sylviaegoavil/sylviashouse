import { NextRequest } from "next/server";
import { requireGrundfosAdmin, dbError, cleanPersona } from "@/lib/grundfos/server";
import { isValidPeriodo, periodRange, type IdTipo } from "@/lib/grundfos/core";
import { parseGrundfosTxt } from "@/lib/grundfos/parser";
import { planCarga, identifierMap, type Asignacion } from "@/lib/grundfos/carga";
import { logAudit } from "@/lib/audit";

export const maxDuration = 60;

const MAX_TXT = 8 * 1024 * 1024;

/**
 * POST /api/grundfos/txt
 *   { action: "preview", periodo, content }            → qué se cargaría (no escribe)
 *   { action: "confirm", periodo, content, asignaciones } → escribe
 *
 * Confirmar REEMPLAZA las raciones de origen 'txt' del periodo; las 'manual'
 * no se tocan (si una persona/día ya tiene una ración manual, se respeta).
 */
export async function POST(request: NextRequest) {
  const auth = await requireGrundfosAdmin();
  if (!auth.ok) return auth.response;
  const { supabase } = auth;

  const body = await request.json().catch(() => null);
  const action = body?.action;
  const periodo = body?.periodo;
  const content = typeof body?.content === "string" ? body.content : "";
  if (!isValidPeriodo(periodo)) return Response.json({ error: "Periodo inválido" }, { status: 400 });
  if (!content.trim()) return Response.json({ error: "El archivo está vacío" }, { status: 400 });
  if (content.length > MAX_TXT) return Response.json({ error: "El archivo es demasiado grande" }, { status: 413 });
  const { start, end } = periodRange(periodo);

  const parsed = parseGrundfosTxt(content);
  if (parsed.messages === 0) {
    return Response.json({ error: "No se reconocieron mensajes de WhatsApp en el archivo." }, { status: 400 });
  }

  const loadIds = async () => {
    const { data, error } = await supabase.from("grundfos_identificadores").select("persona_id, tipo, valor").limit(20000);
    if (error) throw error;
    return identifierMap((data ?? []) as { persona_id: string; tipo: IdTipo; valor: string }[]);
  };

  let idMap;
  try { idMap = await loadIds(); } catch (e) { return dbError(e as { message: string; code?: string }); }

  // ── Preview ───────────────────────────────────────────────────────────────
  if (action === "preview") {
    const plan = planCarga(parsed, periodo, idMap);
    const [personasRes, existentesRes] = await Promise.all([
      supabase.from("grundfos_personas").select("id, nombre, grupo"),
      supabase.from("grundfos_raciones").select("persona_id, fecha, origen").gte("fecha", start).lte("fecha", end).limit(20000),
    ]);
    const err = personasRes.error ?? existentesRes.error;
    if (err) return dbError(err);
    const personas = new Map((personasRes.data ?? []).map((p) => [p.id, p]));
    const manual = new Set((existentesRes.data ?? []).filter((r) => r.origen === "manual").map((r) => `${r.persona_id}|${r.fecha}`));
    const txtActuales = (existentesRes.data ?? []).filter((r) => r.origen === "txt").length;

    let conflictosManual = 0;
    const porPersona = [...plan.raciones.entries()].map(([pid, byDay]) => {
      let raciones = 0;
      for (const [fecha, n] of byDay) {
        raciones += n;
        if (manual.has(`${pid}|${fecha}`)) conflictosManual++;
      }
      const p = personas.get(pid);
      return { persona_id: pid, nombre: p?.nombre ?? "—", grupo: p?.grupo ?? "gpe", dias: byDay.size, raciones };
    }).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

    const ignoradosPorMotivo: Record<string, number> = {};
    for (const i of parsed.ignored) ignoradosPorMotivo[i.reason] = (ignoradosPorMotivo[i.reason] ?? 0) + 1;

    return Response.json({
      periodo,
      range: { start, end },
      formato: parsed.dateOrder,
      stats: {
        mensajes: parsed.messages,
        encabezados: parsed.headers.filter((h) => h.fecha >= start && h.fecha <= end).length,
        pedidos: plan.pedidosEnPeriodo,
        raciones: plan.racionesEnPeriodo,
        reconocidas: porPersona.reduce((a, p) => a + p.raciones, 0),
        noReconocidas: plan.noReconocidos.reduce((a, u) => a + u.raciones, 0),
        ignorados: parsed.ignored.length,
        fueraDePeriodo: plan.fueraDePeriodo,
        sinEncabezado: plan.sinEncabezado,
        txtActuales,
        conflictosManual,
      },
      encabezadosCorregidos: parsed.headers
        .filter((h) => h.corrected && h.fecha >= start && h.fecha <= end)
        .map((h) => ({ raw: h.raw, msgDate: h.msgDate, fecha: h.fecha })),
      diasSinEncabezado: plan.diasSinEncabezado,
      porPersona,
      noReconocidos: plan.noReconocidos,
      ignoradosPorMotivo,
      ignoradosEjemplos: parsed.ignored.slice(0, 40),
    });
  }

  // ── Confirm ───────────────────────────────────────────────────────────────
  if (action !== "confirm") return Response.json({ error: "Acción inválida" }, { status: 400 });

  const asignaciones = (body?.asignaciones ?? {}) as Record<string, Asignacion>;
  const firstPlan = planCarga(parsed, periodo, idMap);
  const pendientes = firstPlan.noReconocidos.filter((u) => !asignaciones[u.key]);
  if (pendientes.length) {
    return Response.json(
      { error: `Faltan ${pendientes.length} remitente(s) por asignar, crear u omitir.` },
      { status: 400 },
    );
  }

  // 1) Assign unknown senders (existing person or new one) → save the identifier
  let personasCreadas = 0, identificadoresNuevos = 0;
  for (const u of firstPlan.noReconocidos) {
    const a = asignaciones[u.key];
    if ("omitir" in a) continue;
    let personaId: string;
    if ("nueva" in a) {
      const clean = cleanPersona({ ...a.nueva, activo: true });
      if (!clean.ok) return Response.json({ error: `${u.sender}: ${clean.error}` }, { status: 400 });
      const { data, error } = await supabase.from("grundfos_personas").insert(clean.value).select("id").single();
      if (error) return dbError(error);
      personaId = data.id;
      personasCreadas++;
    } else {
      personaId = a.persona_id;
    }
    const { error } = await supabase
      .from("grundfos_identificadores")
      .insert({ persona_id: personaId, tipo: u.tipo, valor: u.valor });
    if (error) return dbError(error);
    identificadoresNuevos++;
  }

  // 2) Rebuild the plan with the new identifiers
  try { idMap = await loadIds(); } catch (e) { return dbError(e as { message: string; code?: string }); }
  const plan = planCarga(parsed, periodo, idMap);

  // 3) Replace the period's 'txt' rations; keep 'manual' ones
  const del = await supabase.from("grundfos_raciones").delete().eq("origen", "txt").gte("fecha", start).lte("fecha", end);
  if (del.error) return dbError(del.error);
  const { data: manualRows, error: mErr } = await supabase
    .from("grundfos_raciones").select("persona_id, fecha").gte("fecha", start).lte("fecha", end).limit(20000);
  if (mErr) return dbError(mErr);
  const manual = new Set((manualRows ?? []).map((r) => `${r.persona_id}|${r.fecha}`));

  const rows: { persona_id: string; fecha: string; cantidad: number; origen: "txt" }[] = [];
  let respetadasManual = 0;
  for (const [persona_id, byDay] of plan.raciones) {
    for (const [fecha, cantidad] of byDay) {
      if (manual.has(`${persona_id}|${fecha}`)) { respetadasManual++; continue; }
      rows.push({ persona_id, fecha, cantidad, origen: "txt" });
    }
  }
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from("grundfos_raciones").insert(rows.slice(i, i + 500));
    if (error) return dbError(error);
  }

  const racionesCargadas = rows.reduce((a, r) => a + r.cantidad, 0);
  await logAudit("grundfos_txt_upload", "grundfos_raciones", periodo, {
    periodo, filas: rows.length, raciones: racionesCargadas, personasCreadas, identificadoresNuevos,
    omitidos: Object.values(asignaciones).filter((a) => "omitir" in a).length, by: auth.ctx.profile.email,
  });

  return Response.json({
    ok: true,
    filas: rows.length,
    raciones: racionesCargadas,
    personasCreadas,
    identificadoresNuevos,
    respetadasManual,
  });
}
