import { getAuthContext, canEdit, type AuthContext } from "@/lib/auth";
import { createServerSupabaseClientSSR } from "@/lib/supabase-server";
import {
  type Grupo, type IdTipo, type Identificador, type Persona, type GrundfosConfig, type Producto, type Racion,
  DEFAULT_CONFIG, normalizeIdentifier, periodRange,
} from "./core";

type Supa = Awaited<ReturnType<typeof createServerSupabaseClientSSR>>;

/**
 * Admin gate for the GRUNDFOS API. Uses the user's own session (not the service
 * role), so the tables' RLS (is_staff_admin) applies as well.
 */
export async function requireGrundfosAdmin(): Promise<
  | { ok: true; ctx: AuthContext; supabase: Supa }
  | { ok: false; response: Response }
> {
  const ctx = await getAuthContext();
  if (!ctx || !canEdit(ctx.profile.role)) {
    return { ok: false, response: Response.json({ error: "No autorizado" }, { status: 403 }) };
  }
  return { ok: true, ctx, supabase: await createServerSupabaseClientSSR() };
}

/**
 * Read gate for the GRUNDFOS API (Dashboard, Grilla, Personal, Excel): admins,
 * and "Solo lectura" users assigned to the GRUNDFOS client — like ILM, where
 * readonly users see their client's screens. Writes keep requireGrundfosAdmin.
 * RLS (supabase-grundfos.sql) lets any signed-in user SELECT and only
 * is_staff_admin() write.
 */
export async function requireGrundfosReader(): Promise<
  | { ok: true; ctx: AuthContext; supabase: Supa; isAdmin: boolean }
  | { ok: false; response: Response }
> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, response: Response.json({ error: "No autorizado" }, { status: 403 }) };
  const isAdmin = canEdit(ctx.profile.role);
  if (!isAdmin && !ctx.clients.some((c) => /GRUNDFOS/i.test(c.name))) {
    return { ok: false, response: Response.json({ error: "No tienes acceso a GRUNDFOS" }, { status: 403 }) };
  }
  return { ok: true, ctx, supabase: await createServerSupabaseClientSSR(), isAdmin };
}

/** Friendlier message when the SQL hasn't been run yet / unique violations. */
export function dbError(error: { message: string; code?: string }): Response {
  if (error.code === "PGRST204" || error.code === "42703") {
    return Response.json(
      { error: "Falta actualizar las tablas de GRUNDFOS en Supabase (vuelve a correr supabase-grundfos.sql)." },
      { status: 503 },
    );
  }
  const missing = error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message);
  if (missing) {
    return Response.json(
      { error: "Falta crear las tablas de GRUNDFOS en Supabase (corre supabase-grundfos.sql).", missingTable: true },
      { status: 503 },
    );
  }
  if (error.code === "23505") {
    const msg = /identificadores/.test(error.message)
      ? "Ese teléfono o handle ya pertenece a otra persona."
      : /dni/.test(error.message)
        ? "Ya existe una persona con ese DNI."
        : "Registro duplicado.";
    return Response.json({ error: msg }, { status: 409 });
  }
  return Response.json({ error: error.message }, { status: 500 });
}

export const PERSONA_SELECT = "id, nombre, dni, grupo, cargo, activo, grundfos_identificadores(id, tipo, valor)";

interface PersonaRow {
  id: string; nombre: string; dni: string | null; grupo: Grupo; cargo: string | null; activo: boolean;
  grundfos_identificadores: { id: string; tipo: IdTipo; valor: string }[] | null;
}

export function toPersona(r: PersonaRow): Persona {
  return {
    id: r.id, nombre: r.nombre, dni: r.dni, grupo: r.grupo, cargo: r.cargo, activo: r.activo,
    identificadores: (r.grundfos_identificadores ?? []).map((i) => ({ id: i.id, tipo: i.tipo, valor: i.valor })),
  };
}

/** Validate / clean a persona payload. */
export function cleanPersona(body: Record<string, unknown>):
  | { ok: true; value: { nombre: string; dni: string | null; grupo: Grupo; cargo: string | null; activo: boolean }; identificadores: Identificador[] | null }
  | { ok: false; error: string } {
  const nombre = String(body.nombre ?? "").trim().replace(/\s+/g, " ");
  if (!nombre) return { ok: false, error: "El nombre es obligatorio." };
  const grupo = String(body.grupo ?? "") as Grupo;
  if (!["gpe", "externo", "lider"].includes(grupo)) return { ok: false, error: "Grupo inválido." };
  const dniRaw = String(body.dni ?? "").replace(/\D/g, "");
  const dni = dniRaw ? dniRaw : null;
  if (dni && (dni.length < 7 || dni.length > 12)) return { ok: false, error: "DNI inválido." };
  const cargo = String(body.cargo ?? "").trim() || null;
  const activo = body.activo === undefined ? true : Boolean(body.activo);

  let identificadores: Identificador[] | null = null;
  if (Array.isArray(body.identificadores)) {
    const seen = new Set<string>();
    identificadores = [];
    for (const it of body.identificadores as { tipo?: string; valor?: string }[]) {
      const tipo = it?.tipo === "telefono" ? "telefono" : it?.tipo === "handle" ? "handle" : null;
      if (!tipo) continue;
      const valor = normalizeIdentifier(tipo, String(it.valor ?? ""));
      if (!valor) continue;
      if (tipo === "telefono" && valor.length < 7) return { ok: false, error: `Teléfono inválido: ${it.valor}` };
      const k = `${tipo}:${valor}`;
      if (seen.has(k)) continue;
      seen.add(k);
      identificadores.push({ tipo, valor });
    }
  }
  return { ok: true, value: { nombre, dni, grupo, cargo, activo }, identificadores };
}

/** Replace all identifiers of a persona. */
export async function replaceIdentificadores(supabase: Supa, personaId: string, ids: Identificador[]) {
  const del = await supabase.from("grundfos_identificadores").delete().eq("persona_id", personaId);
  if (del.error) return del.error;
  if (ids.length === 0) return null;
  const ins = await supabase
    .from("grundfos_identificadores")
    .insert(ids.map((i) => ({ persona_id: personaId, tipo: i.tipo, valor: i.valor })));
  return ins.error ?? null;
}

export async function loadConfig(supabase: Supa): Promise<GrundfosConfig> {
  const { data } = await supabase
    .from("grundfos_config")
    .select("precio_almuerzo, valor_descuento, igv_pct")
    .eq("id", 1)
    .maybeSingle();
  if (!data) return DEFAULT_CONFIG;
  return {
    precio_almuerzo: Number(data.precio_almuerzo),
    valor_descuento: Number(data.valor_descuento),
    igv_pct: Number(data.igv_pct),
  };
}

/** Validate / clean a manual product payload. */
export function cleanProducto(body: Record<string, unknown>) {
  const nombre = String(body.nombre ?? "").trim();
  const cantidad = Number(body.cantidad);
  const costo = Number(body.costo_unitario);
  if (!nombre) return { ok: false as const, error: "El nombre es obligatorio." };
  if (!Number.isFinite(cantidad) || cantidad < 0) return { ok: false as const, error: "Cantidad inválida." };
  if (!Number.isFinite(costo) || costo < 0) return { ok: false as const, error: "Costo inválido." };
  const value: { nombre: string; cantidad: number; costo_unitario: number; fecha?: string | null; nota?: string | null } =
    { nombre, cantidad, costo_unitario: costo };
  // fecha / nota only when sent (older rows and the products editor don't use them)
  if ("fecha" in body) {
    const f = body.fecha ? String(body.fecha) : null;
    if (f && !/^\d{4}-\d{2}-\d{2}$/.test(f)) return { ok: false as const, error: "Fecha inválida." };
    value.fecha = f;
  }
  if ("nota" in body) value.nota = String(body.nota ?? "").trim() || null;
  return { ok: true as const, value };
}

export interface GrillaData {
  periodo: string;
  range: { start: string; end: string };
  config: GrundfosConfig;
  personas: Persona[];
  raciones: Racion[];
  productos: Producto[];
}

/** Everything the grilla shows for a period (also the source of the Excel export). */
export async function loadGrillaData(
  supabase: Supa,
  periodo: string,
): Promise<{ data: GrillaData } | { error: { message: string; code?: string } }> {
  const { start, end } = periodRange(periodo);
  const [personas, raciones, productos] = await Promise.all([
    supabase.from("grundfos_personas").select(PERSONA_SELECT).order("nombre").limit(5000),
    supabase
      .from("grundfos_raciones")
      .select("id, persona_id, fecha, cantidad, origen, nota")
      .gte("fecha", start)
      .lte("fecha", end)
      .limit(20000),
    supabase
      .from("grundfos_productos")
      // "*": fecha / nota exist only after supabase-grundfos.sql's step 7
      .select("*")
      .eq("periodo", periodo)
      .order("created_at"),
  ]);
  const err = personas.error ?? raciones.error ?? productos.error;
  if (err) return { error: err };
  return {
    data: {
      periodo,
      range: { start, end },
      config: await loadConfig(supabase),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      personas: (personas.data ?? []).map((r: any) => toPersona(r)),
      raciones: (raciones.data ?? []).map((r) => ({ ...r, cantidad: Number(r.cantidad) })) as Racion[],
      productos: (productos.data ?? []).map((p) => ({
        id: p.id, periodo: p.periodo, nombre: p.nombre,
        cantidad: Number(p.cantidad), costo_unitario: Number(p.costo_unitario),
        fecha: p.fecha ?? null, nota: p.nota ?? null,
      })) as Producto[],
    },
  };
}
