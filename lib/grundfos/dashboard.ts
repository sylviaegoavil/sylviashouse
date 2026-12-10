/**
 * GRUNDFOS dashboard figures for a period. Pure: built from the same data as
 * the grilla and the Excel (loadGrillaData) and the same settlement helpers
 * (almuerzosCobrables + liquidacion), so every number matches both.
 */
import {
  type GrundfosConfig, type Grupo, type Persona, type Producto, type Racion,
  GRUPOS, almuerzosCobrables, isBusinessDay, liquidacion, periodDates, periodoOf, round2,
} from "./core";

export interface DashboardInput {
  periodo: string;
  config: GrundfosConfig;
  personas: Persona[];
  raciones: Pick<Racion, "persona_id" | "fecha" | "cantidad">[];
  productos: Pick<Producto, "nombre" | "cantidad" | "costo_unitario">[];
}

export interface GrupoStats {
  grupo: Grupo;
  label: string;
  raciones: number;
  comensales: number;
  /** Lunches × price (0 for Líderes, who are not charged). */
  monto: number;
  cobrable: boolean;
  /** Informative discount (GPE only), null for the rest. */
  descuento: number | null;
}

export interface DiaStats { fecha: string; gpe: number; externo: number; lider: number; total: number }

export function dashboardStats({ periodo, config, personas, raciones, productos }: DashboardInput) {
  const grupoOf = new Map(personas.map((p) => [p.id, p.grupo]));
  const porPersona = new Map<string, number>();
  const porDia = new Map<string, Record<Grupo, number>>();
  for (const r of raciones) {
    const g = grupoOf.get(r.persona_id);
    if (!g) continue;
    const n = Number(r.cantidad);
    porPersona.set(r.persona_id, (porPersona.get(r.persona_id) ?? 0) + n);
    const d = porDia.get(r.fecha) ?? { gpe: 0, externo: 0, lider: 0 };
    d[g] += n;
    porDia.set(r.fecha, d);
  }

  const grupos: GrupoStats[] = GRUPOS.map(({ value, label }) => {
    const ps = personas.filter((p) => p.grupo === value);
    const n = ps.reduce((a, p) => a + (porPersona.get(p.id) ?? 0), 0);
    const cobrable = value !== "lider";
    return {
      grupo: value,
      label,
      raciones: n,
      comensales: ps.filter((p) => (porPersona.get(p.id) ?? 0) > 0).length,
      monto: cobrable ? round2(n * config.precio_almuerzo) : 0,
      cobrable,
      descuento: value === "gpe" ? round2(n * config.valor_descuento) : null,
    };
  });

  const cobrables = almuerzosCobrables(personas, raciones);
  const liq = liquidacion(cobrables, productos, config);

  // Same columns as the grilla: business days plus any day with data.
  const dias: DiaStats[] = periodDates(periodo)
    .filter((d) => isBusinessDay(d) || porDia.has(d))
    .map((fecha) => {
      const v = porDia.get(fecha) ?? { gpe: 0, externo: 0, lider: 0 };
      return { fecha, ...v, total: v.gpe + v.externo + v.lider };
    });

  const ranking = personas
    .map((p) => ({ id: p.id, nombre: p.nombre, grupo: p.grupo, raciones: porPersona.get(p.id) ?? 0 }))
    .filter((p) => p.raciones > 0)
    .sort((a, b) => b.raciones - a.raciones || a.nombre.localeCompare(b.nombre, "es"));

  const productosLineas = productos.map((p) => ({
    nombre: p.nombre,
    cantidad: Number(p.cantidad),
    costo: Number(p.costo_unitario),
    monto: round2(Number(p.cantidad) * Number(p.costo_unitario)),
  }));

  return {
    totalRaciones: grupos.reduce((a, g) => a + g.raciones, 0),
    cobrables,
    comensales: ranking.length,
    diasServicio: dias.filter((d) => d.total > 0).length,
    diasHabiles: dias.filter((d) => isBusinessDay(d.fecha)).length,
    grupos,
    dias,
    ranking,
    productos: productosLineas,
    liq,
  };
}

export type DashboardStats = ReturnType<typeof dashboardStats>;

export interface FacturaPeriodo {
  periodo: string;
  almuerzos: number;
  porGrupo: Record<Grupo, number>;
  productos: number;
  liq: ReturnType<typeof liquidacion>;
}

/**
 * Settlement of several periods at once (Facturación's history), with the
 * same helpers as the grilla: rations are assigned to the period of their
 * date, products to their own periodo.
 */
export function facturacionPorPeriodo(
  periodos: string[],
  personas: Pick<Persona, "id" | "grupo">[],
  raciones: Pick<Racion, "persona_id" | "fecha" | "cantidad">[],
  productos: Pick<Producto, "periodo" | "cantidad" | "costo_unitario">[],
  config: GrundfosConfig,
): FacturaPeriodo[] {
  const grupoOf = new Map(personas.map((p) => [p.id, p.grupo]));
  return periodos.map((periodo) => {
    const rs = raciones.filter((r) => periodoOf(r.fecha) === periodo);
    const ps = productos.filter((p) => p.periodo === periodo);
    const porGrupo: Record<Grupo, number> = { gpe: 0, externo: 0, lider: 0 };
    for (const r of rs) {
      const g = grupoOf.get(r.persona_id);
      if (g) porGrupo[g] += Number(r.cantidad);
    }
    const almuerzos = almuerzosCobrables(personas, rs);
    const liq = liquidacion(almuerzos, ps, config);
    return { periodo, almuerzos, porGrupo, productos: ps.length, liq };
  });
}
