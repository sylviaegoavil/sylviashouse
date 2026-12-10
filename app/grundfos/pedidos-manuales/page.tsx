"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { C } from "@/lib/design-tokens";
import {
  type GrundfosConfig, type Persona, type Producto, type Racion,
  GRUPOS, GRUPO_LABEL, almuerzosCobrables, currentPeriodo, ddmm, isValidPeriodo, liquidacion, money,
  periodRange, periodoLabel, periodoRangeLabel, round2, toISO, weekday,
} from "@/lib/grundfos/core";
import {
  PageShell, PageHeader, Card, StatCard, BlockingError, api, btnGhost, btnPrimary, inputCls, labelCls, serif, GRUPO_COLORS, AdminOnly } from "@/components/grundfos/ui";
import { PeriodNav } from "@/components/grundfos/PeriodNav";

interface GrillaData {
  periodo: string;
  config: GrundfosConfig;
  personas: Persona[];
  raciones: Racion[];
  productos: Producto[];
}
type LoadError = { message: string; status?: number; missingTable?: boolean };
type Tipo = "racion" | "concepto";

const DOW = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const fechaLabel = (f: string) => `${DOW[weekday(f)]} ${ddmm(f)}`;

/** Today (Lima) clamped to the period, as the form's default day. */
function defaultFecha(periodo: string): string {
  const { start, end } = periodRange(periodo);
  const today = toISO(new Date(Date.now() - 5 * 3600 * 1000));
  return today < start ? start : today > end ? end : today;
}

/**
 * GRUNDFOS "Pedidos manuales": loose rations of a padrón person (stored in
 * grundfos_raciones with origen 'manual', so a TXT reload doesn't overwrite
 * them; they are the same cells as the grilla) and free-concept extras
 * (grundfos_productos of the period, with optional day and note). Both feed
 * the same settlement as the grilla and the Excel.
 */
function GrundfosPedidosManualesPageContent() {
  return (
    <Suspense fallback={null}>
      <PedidosManuales />
    </Suspense>
  );
}

function PedidosManuales() {
  const router = useRouter();
  const params = useSearchParams();
  const qp = params.get("periodo");
  const periodo = isValidPeriodo(qp) ? qp : currentPeriodo();

  const [loaded, setData] = useState<GrillaData | null>(null);
  const data = loaded && loaded.periodo === periodo ? loaded : null;
  const [error, setError] = useState<LoadError | null>(null);

  const load = useCallback(
    () => api<GrillaData>(`/api/grundfos/grilla?periodo=${periodo}`)
      .then((d) => { setData(d); setError(null); })
      .catch((e) => setError(e)),
    [periodo],
  );
  useEffect(() => { load(); }, [load]);

  if (error) return <BlockingError error={error} />;

  return (
    <PageShell>
      <PageHeader
        title="Pedidos manuales"
        subtitle={<>Raciones y adicionales sueltos de <strong>{periodoLabel(periodo)}</strong> ({periodoRangeLabel(periodo)}). Recargar el TXT no los pisa.</>}
        actions={
          <>
            <PeriodNav periodo={periodo} onChange={(p) => router.replace(`/grundfos/pedidos-manuales?periodo=${p}`)} onRefresh={load} onDeleted={load} />
            <Link href={`/grundfos/grilla?periodo=${periodo}`} className={btnGhost}><LayoutGrid className="h-4 w-4" /> Grilla</Link>
          </>
        }
      />
      {!data ? (
        <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" style={{ color: C.accent }} /></div>
      ) : (
        <Contenido key={periodo} data={data} onChanged={load} />
      )}
    </PageShell>
  );
}

function Contenido({ data, onChanged }: { data: GrillaData; onChanged: () => Promise<void> | void }) {
  const { periodo, config, personas, raciones, productos } = data;
  const personaById = useMemo(() => new Map(personas.map((p) => [p.id, p])), [personas]);
  const manuales = useMemo(
    () => raciones
      .filter((r) => r.origen === "manual")
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || (personaById.get(a.persona_id)?.nombre ?? "").localeCompare(personaById.get(b.persona_id)?.nombre ?? "", "es")),
    [raciones, personaById],
  );
  const adicionales = useMemo(
    () => [...productos].sort((a, b) => (a.fecha ?? "9999").localeCompare(b.fecha ?? "9999")),
    [productos],
  );

  const cobrables = almuerzosCobrables(personas, raciones);
  const liq = liquidacion(cobrables, productos, config);
  const racionesManuales = manuales.reduce((a, r) => a + r.cantidad, 0);

  return (
    <>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
        <StatCard label="Raciones manuales" value={String(racionesManuales)} hint={`${manuales.length} registros`} />
        <StatCard label="Adicionales" value={money(liq.productosMonto)} hint={`${productos.length} conceptos`} />
        <StatCard label="Almuerzos cobrables" value={String(cobrables)} hint="TXT + manuales (GPE y Externo)" />
        <StatCard label="Total a facturar" value={money(liq.total)} color={C.accent} hint={`Incluye IGV ${config.igv_pct}%`} />
      </div>

      <NuevoPedido data={data} onSaved={onChanged} />

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="m-0 text-[20px] font-normal" style={serif}>Raciones manuales</h2>
          <span className="text-[13px]" style={{ color: C.muted }}>Las mismas celdas de la grilla (marcadas como editadas a mano)</span>
        </div>
        {manuales.length === 0 ? (
          <Empty>Sin raciones manuales en este periodo.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-[14px]">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase" style={{ color: C.muted }}>
                  <th className="py-2 pr-3 font-semibold">Fecha</th>
                  <th className="py-2 pr-3 font-semibold">Comensal</th>
                  <th className="py-2 pr-3 font-semibold">Grupo</th>
                  <th className="w-[90px] py-2 pr-3 text-right font-semibold">Cantidad</th>
                  <th className="py-2 pr-3 font-semibold">Nota</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {manuales.map((r) => (
                  <RacionRow key={`${r.id}:${r.cantidad}:${r.nota ?? ""}`} racion={r} persona={personaById.get(r.persona_id)} onChanged={onChanged} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="m-0 text-[20px] font-normal" style={serif}>Adicionales del periodo</h2>
          <Link href={`/grundfos/productos?periodo=${periodo}`} className="text-[13px] font-semibold" style={{ color: C.accent }}>
            Incluye los productos manuales (ej. canasta) →
          </Link>
        </div>
        {adicionales.length === 0 ? (
          <Empty>Sin adicionales en este periodo.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-[14px]">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase" style={{ color: C.muted }}>
                  <th className="py-2 pr-3 font-semibold">Fecha</th>
                  <th className="py-2 pr-3 font-semibold">Concepto</th>
                  <th className="w-[84px] py-2 pr-3 text-right font-semibold">Cant.</th>
                  <th className="w-[100px] py-2 pr-3 text-right font-semibold">Costo c/u</th>
                  <th className="w-[100px] py-2 pr-3 text-right font-semibold">Importe</th>
                  <th className="py-2 pr-3 font-semibold">Nota</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {adicionales.map((p) => (
                  <AdicionalRow key={`${p.id}:${p.nombre}:${p.cantidad}:${p.costo_unitario}:${p.fecha ?? ""}:${p.nota ?? ""}`} producto={p} periodo={periodo} onChanged={onChanged} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex flex-col gap-1.5 rounded-xl px-4 py-3 text-[14px]" style={{ background: C.headBg }}>
          <Line label={<>Almuerzos: {cobrables} × {money(config.precio_almuerzo)}</>} value={money(liq.almuerzosMonto)} />
          <Line label="Adicionales y productos" value={money(liq.productosMonto)} />
          <Line label="Subtotal" value={money(liq.subtotal)} />
          <Line label={`IGV ${config.igv_pct}%`} value={money(liq.igv)} />
          <Line label={<strong>Total a facturar</strong>} value={money(liq.total)} strong />
        </div>
      </Card>
    </>
  );
}

// ─── New manual order ─────────────────────────────────────────────────────────

function NuevoPedido({ data, onSaved }: { data: GrillaData; onSaved: () => Promise<void> | void }) {
  const { periodo, config, personas, raciones } = data;
  const { start, end } = periodRange(periodo);
  const [tipo, setTipo] = useState<Tipo>("racion");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    persona: "", fecha: defaultFecha(periodo), cantidad: "1", nota: "",
    concepto: "Almuerzo adicional", costo: String(config.precio_almuerzo), conFecha: true,
  });
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  const activos = personas.filter((p) => p.activo);
  const existente = tipo === "racion" && f.persona
    ? raciones.find((r) => r.persona_id === f.persona && r.fecha === f.fecha)
    : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cantidad = Number(f.cantidad.replace(",", "."));
    if (tipo === "racion" || f.conFecha) {
      if (!f.fecha || f.fecha < start || f.fecha > end) { toast.error(`La fecha debe estar entre ${ddmm(start)} y ${ddmm(end)}`); return; }
    }
    setBusy(true);
    try {
      if (tipo === "racion") {
        if (!f.persona) { toast.error("Elige un comensal del padrón"); return; }
        if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) { toast.error("Cantidad inválida (1 a 50)"); return; }
        await api("/api/grundfos/raciones", {
          method: "PUT",
          body: JSON.stringify({ persona_id: f.persona, fecha: f.fecha, cantidad, nota: f.nota }),
        });
        toast.success(existente ? "Ración actualizada" : "Ración agregada");
        set({ cantidad: "1", nota: "" });
      } else {
        const costo = Number(f.costo.replace(",", "."));
        if (!f.concepto.trim()) { toast.error("Escribe el concepto"); return; }
        if (!Number.isFinite(cantidad) || cantidad <= 0) { toast.error("Cantidad inválida"); return; }
        if (!Number.isFinite(costo) || costo < 0) { toast.error("Costo inválido"); return; }
        const body: Record<string, unknown> = { periodo, nombre: f.concepto.trim(), cantidad, costo_unitario: costo };
        if (f.conFecha) body.fecha = f.fecha;
        if (f.nota.trim()) body.nota = f.nota.trim();
        await api("/api/grundfos/productos", { method: "POST", body: JSON.stringify(body) });
        toast.success("Adicional agregado");
        set({ cantidad: "1", nota: "" });
      }
      await onSaved();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const tab = (t: Tipo, label: string) => (
    <button
      type="button"
      onClick={() => setTipo(t)}
      className="h-9 rounded-[10px] px-4 text-[14px] font-semibold"
      style={tipo === t ? { background: C.dark, color: C.cream } : { color: C.mutedStrong }}
    >
      {label}
    </button>
  );

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-[20px] font-normal" style={serif}>Nuevo pedido manual</h2>
        <div className="flex gap-1 rounded-xl p-1" style={{ background: C.headBg, border: `1px solid ${C.cardBorder}` }}>
          {tab("racion", "Comensal del padrón")}
          {tab("concepto", "Concepto libre")}
        </div>
      </div>

      <form onSubmit={submit} className="grid gap-3 md:grid-cols-[2fr_150px_90px_2fr_auto] md:items-end">
        {tipo === "racion" ? (
          <label className="flex flex-col gap-1"><span className={labelCls}>Comensal</span>
            <select className={inputCls} value={f.persona} onChange={(e) => set({ persona: e.target.value })}>
              <option value="">Elegir del padrón…</option>
              {GRUPOS.map((g) => (
                <optgroup key={g.value} label={g.label}>
                  {activos.filter((p) => p.grupo === g.value).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        ) : (
          <div className="grid grid-cols-[1fr_100px] gap-2">
            <label className="flex flex-col gap-1"><span className={labelCls}>Concepto</span>
              <input className={inputCls} value={f.concepto} onChange={(e) => set({ concepto: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className={labelCls}>Costo c/u</span>
              <input className={`${inputCls} text-right`} inputMode="decimal" value={f.costo} onChange={(e) => set({ costo: e.target.value })} /></label>
          </div>
        )}
        <label className="flex flex-col gap-1">
          <span className={`${labelCls} flex items-center gap-1.5`}>
            Fecha
            {tipo === "concepto" && (
              <input type="checkbox" checked={f.conFecha} onChange={(e) => set({ conFecha: e.target.checked })} aria-label="Con fecha" />
            )}
          </span>
          <input type="date" className={inputCls} min={start} max={end} value={f.fecha} disabled={tipo === "concepto" && !f.conFecha}
            onChange={(e) => set({ fecha: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1"><span className={labelCls}>Cantidad</span>
          <input className={`${inputCls} text-right`} inputMode="numeric" value={f.cantidad} onChange={(e) => set({ cantidad: e.target.value })} /></label>
        <label className="flex flex-col gap-1"><span className={labelCls}>Nota</span>
          <input className={inputCls} value={f.nota} maxLength={300} placeholder="Opcional (ej. invitado, reunión)" onChange={(e) => set({ nota: e.target.value })} /></label>
        <button type="submit" className={btnPrimary} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} {existente ? "Actualizar" : "Agregar"}
        </button>
      </form>
      <p className="m-0 mt-2.5 text-[12px]" style={{ color: C.muted }}>
        {tipo === "racion" ? (
          existente
            ? <>Ese día ya tiene <strong>{existente.cantidad}</strong> {existente.origen === "txt" ? "del TXT" : "manual"}: se reemplaza por la cantidad que pongas y queda como manual.</>
            : <>Se guarda como ración manual del comensal (se ve en la grilla). Líderes no se cobran.</>
        ) : (
          <>Se suma a la liquidación como adicional (precio sin IGV). Periodo {ddmm(start)} – {ddmm(end)}.</>
        )}
      </p>
    </Card>
  );
}

// ─── Rows ─────────────────────────────────────────────────────────────────────

function RacionRow({ racion, persona, onChanged }: { racion: Racion; persona?: Persona; onChanged: () => Promise<void> | void }) {
  async function save(cantidad: number, nota: string | null) {
    if (cantidad === racion.cantidad && (nota ?? "") === (racion.nota ?? "")) return;
    if (!Number.isInteger(cantidad) || cantidad < 0 || cantidad > 50) { toast.error("Cantidad inválida (0 a 50)"); onChanged(); return; }
    try {
      await api("/api/grundfos/raciones", {
        method: "PUT",
        body: JSON.stringify({ persona_id: racion.persona_id, fecha: racion.fecha, cantidad, nota }),
      });
      await onChanged();
    } catch (err) { toast.error((err as Error).message); }
  }
  async function remove() {
    if (!confirm(`¿Quitar la ración de ${persona?.nombre ?? "este comensal"} del ${fechaLabel(racion.fecha)}?`)) return;
    await save(0, null);
  }
  const gc = persona ? GRUPO_COLORS[persona.grupo] : null;
  const cell = { borderTop: `1px solid ${C.rowLine}` };
  return (
    <tr>
      <td className="py-1.5 pr-3 whitespace-nowrap tabular-nums" style={cell}>{fechaLabel(racion.fecha)}</td>
      <td className="py-1.5 pr-3 font-medium" style={cell}>{persona?.nombre ?? "—"}</td>
      <td className="py-1.5 pr-3" style={cell}>
        {persona && gc ? <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: gc.bg, color: gc.fg }}>{GRUPO_LABEL[persona.grupo]}</span> : null}
      </td>
      <td className="py-1.5 pr-3" style={cell}>
        <input className={`${inputCls} text-right`} inputMode="numeric" aria-label="Cantidad" defaultValue={String(racion.cantidad)}
          onBlur={(e) => save(Number(e.target.value), racion.nota)} />
      </td>
      <td className="py-1.5 pr-3" style={cell}>
        <input className={inputCls} aria-label="Nota" maxLength={300} defaultValue={racion.nota ?? ""} placeholder="—"
          onBlur={(e) => save(racion.cantidad, e.target.value.trim() || null)} />
      </td>
      <td className="py-1.5" style={cell}><DeleteBtn label="Quitar ración" onClick={remove} /></td>
    </tr>
  );
}

function AdicionalRow({ producto: p, periodo, onChanged }: { producto: Producto; periodo: string; onChanged: () => Promise<void> | void }) {
  const { start, end } = periodRange(periodo);
  async function save(patch: Record<string, unknown>) {
    const next = { nombre: p.nombre, cantidad: p.cantidad, costo_unitario: p.costo_unitario, ...patch };
    const changed = Object.keys(patch).some((k) => (patch[k] ?? null) !== ((p as unknown as Record<string, unknown>)[k] ?? null));
    if (!changed) return;
    if (!String(next.nombre).trim() || !Number.isFinite(Number(next.cantidad)) || Number(next.cantidad) < 0 || !Number.isFinite(Number(next.costo_unitario)) || Number(next.costo_unitario) < 0) {
      toast.error("Valor inválido"); onChanged(); return;
    }
    if (typeof patch.fecha === "string" && (patch.fecha < start || patch.fecha > end)) {
      toast.error(`La fecha debe estar entre ${ddmm(start)} y ${ddmm(end)}`); onChanged(); return;
    }
    try {
      await api(`/api/grundfos/productos/${p.id}`, { method: "PATCH", body: JSON.stringify(next) });
      await onChanged();
    } catch (err) { toast.error((err as Error).message); onChanged(); }
  }
  async function remove() {
    if (!confirm(`¿Quitar "${p.nombre}" del periodo?`)) return;
    try { await api(`/api/grundfos/productos/${p.id}`, { method: "DELETE" }); await onChanged(); }
    catch (err) { toast.error((err as Error).message); }
  }
  const num = (s: string) => Number(s.replace(",", "."));
  const cell = { borderTop: `1px solid ${C.rowLine}` };
  return (
    <tr>
      <td className="py-1.5 pr-3" style={cell}>
        <input type="date" className={`${inputCls} w-[150px]`} min={start} max={end} aria-label="Fecha" defaultValue={p.fecha ?? ""}
          onBlur={(e) => save({ fecha: e.target.value || null })} />
      </td>
      <td className="py-1.5 pr-3" style={cell}>
        <input className={inputCls} aria-label="Concepto" defaultValue={p.nombre} onBlur={(e) => save({ nombre: e.target.value.trim() || p.nombre })} />
      </td>
      <td className="py-1.5 pr-3" style={cell}>
        <input className={`${inputCls} text-right`} inputMode="decimal" aria-label="Cantidad" defaultValue={String(p.cantidad)}
          onBlur={(e) => save({ cantidad: num(e.target.value) })} />
      </td>
      <td className="py-1.5 pr-3" style={cell}>
        <input className={`${inputCls} text-right`} inputMode="decimal" aria-label="Costo unitario" defaultValue={String(p.costo_unitario)}
          onBlur={(e) => save({ costo_unitario: num(e.target.value) })} />
      </td>
      <td className="py-1.5 pr-3 text-right tabular-nums" style={cell}>{money(round2(p.cantidad * p.costo_unitario))}</td>
      <td className="py-1.5 pr-3" style={cell}>
        <input className={inputCls} aria-label="Nota" maxLength={300} defaultValue={p.nota ?? ""} placeholder="—"
          onBlur={(e) => save({ nota: e.target.value.trim() || null })} />
      </td>
      <td className="py-1.5" style={cell}><DeleteBtn label={`Quitar ${p.nombre}`} onClick={remove} /></td>
    </tr>
  );
}

function DeleteBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[#F4ECE4]" style={{ color: C.accent }} aria-label={label}>
      <Trash2 className="h-4 w-4" />
    </button>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="m-0 py-6 text-center text-[14px]" style={{ color: C.muted }}>{children}</p>;
}

function Line({ label, value, strong = false }: { label: React.ReactNode; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span style={{ color: strong ? C.ink : C.mutedStrong }}>{label}</span>
      <span className={strong ? "text-[17px] font-bold" : ""} style={{ fontVariantNumeric: "tabular-nums", color: strong ? C.accent : undefined }}>{value}</span>
    </div>
  );
}

/** Admin only: "Solo lectura" sees a notice instead (the API refuses too). */
export default function GrundfosPedidosManualesPage() {
  return (
    <AdminOnly>
      <GrundfosPedidosManualesPageContent />
    </AdminOnly>
  );
}
