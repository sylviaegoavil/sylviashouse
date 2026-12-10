/**
 * GRUNDFOS — turns a parsed chat into rations for one period, matching senders
 * to people through their identifiers. Pure (no I/O).
 */

import { type Identificador, type IdTipo, idKey, inPeriod } from "./core";
import type { ParseOutput } from "./parser";

export interface NoReconocido {
  key: string;            // "telefono:987654321"
  tipo: IdTipo;
  valor: string;          // normalized
  sender: string;         // as written in the chat
  pedidos: number;
  raciones: number;
  ejemplos: { fecha: string; text: string }[];
}

export interface CargaPlan {
  /** persona_id → fecha → cantidad */
  raciones: Map<string, Map<string, number>>;
  noReconocidos: NoReconocido[];
  pedidosEnPeriodo: number;
  racionesEnPeriodo: number;
  fueraDePeriodo: number;
  sinEncabezado: number;
  diasSinEncabezado: string[];
}

export function planCarga(parsed: ParseOutput, periodo: string, idToPersona: Map<string, string>): CargaPlan {
  const raciones = new Map<string, Map<string, number>>();
  const unknown = new Map<string, NoReconocido>();
  let pedidosEnPeriodo = 0, racionesEnPeriodo = 0, fueraDePeriodo = 0, sinEncabezado = 0;
  const diasSin = new Set<string>();

  // 1 ration per sender and day (2 with "invitado"): follow-up messages of the
  // same sender that day ("elvin", a poll answer, a correction) add nothing.
  // Two identifiers of the same person (e.g. two phones) still add up.
  const perSenderDay = new Map<string, number>(); // `${idKey}|${fecha}` → cantidad
  for (const p of parsed.pedidos) {
    if (!inPeriod(p.fecha, periodo)) { fueraDePeriodo++; continue; }
    pedidosEnPeriodo++;
    if (p.sinEncabezado) { sinEncabezado++; diasSin.add(p.fecha); }

    const key = idKey(p.id);
    const sdKey = `${key}|${p.fecha}`;
    const before = perSenderDay.get(sdKey) ?? 0;
    const add = Math.max(0, p.cantidad - before); // only what raises the day's max
    perSenderDay.set(sdKey, before + add);
    racionesEnPeriodo += add;

    const personaId = idToPersona.get(key);
    if (personaId) {
      const byDay = raciones.get(personaId) ?? new Map<string, number>();
      byDay.set(p.fecha, (byDay.get(p.fecha) ?? 0) + add);
      raciones.set(personaId, byDay);
    } else {
      const u = unknown.get(key) ?? {
        key, tipo: p.id.tipo, valor: p.id.valor, sender: p.sender, pedidos: 0, raciones: 0, ejemplos: [],
      };
      u.pedidos++;
      u.raciones += add;
      if (u.ejemplos.length < 4) u.ejemplos.push({ fecha: p.fecha, text: p.text });
      unknown.set(key, u);
    }
  }

  return {
    raciones,
    noReconocidos: [...unknown.values()].sort((a, b) => b.raciones - a.raciones),
    pedidosEnPeriodo,
    racionesEnPeriodo,
    fueraDePeriodo,
    sinEncabezado,
    diasSinEncabezado: [...diasSin].sort(),
  };
}

export function identifierMap(rows: { persona_id: string; tipo: IdTipo; valor: string }[]): Map<string, string> {
  return new Map(rows.map((r) => [idKey({ tipo: r.tipo, valor: r.valor } as Identificador), r.persona_id]));
}

/** Decision for an unknown sender at confirmation time. */
export type Asignacion =
  | { persona_id: string }
  | { nueva: { nombre: string; grupo: "gpe" | "externo" | "lider"; dni?: string | null } }
  | { omitir: true };
