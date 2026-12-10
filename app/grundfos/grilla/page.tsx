"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Plus, Search, Settings2, Trash2, Upload, Users, X } from "lucide-react";
import { toast } from "sonner";
import { C } from "@/lib/design-tokens";
import {
  type GrundfosConfig, type Grupo, type Persona, type Producto, type Racion,
  CANASTA_DEFAULT, GRUPOS, currentPeriodo, isBusinessDay, isValidPeriodo, liquidacion, money,
  periodDates, periodoLabel, periodoRangeLabel, round2, weekday,
} from "@/lib/grundfos/core";
import {
  PageShell, PageHeader, Card, StatCard, PeriodSelect, BlockingError, api, btnGhost, btnPrimary,
  inputCls, labelCls, mono, serif, GRUPO_COLORS,
} from "@/components/grundfos/ui";
import { PersonaDialog } from "@/components/grundfos/PersonaDialog";

interface GrillaData {
  periodo: string;
  config: GrundfosConfig;
  personas: Persona[];
  raciones: Racion[];
  productos: Producto[];
}
type LoadError = { message: string; status?: number; missingTable?: boolean };

const DOW = ["D", "L", "M", "M", "J", "V", "S"];
const MON = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export default function GrundfosGrillaPage() {
  return (
    <Suspense fallback={null}>
      <Grilla />
    </Suspense>
  );
}

function Grilla() {
  const router = useRouter();
  const params = useSearchParams();
  const qp = params.get("periodo");
  const periodo = isValidPeriodo(qp) ? qp : currentPeriodo();

  const [loaded, setData] = useState<GrillaData | null>(null);
  // Data of a previous period is hidden while the new one loads.
  const data = loaded && loaded.periodo === periodo ? loaded : null;
  const [error, setError] = useState<LoadError | null>(null);
  const [search, setSearch] = useState("");
  const [editingPersona, setEditingPersona] = useState<Persona | "new" | null>(null);

  const load = useCallback(() => {
    api<GrillaData>(`/api/grundfos/grilla?periodo=${periodo}`)
      .then((d) => { setData(d); setError(null); })
      .catch((e) => setError(e));
  }, [periodo]);
  useEffect(() => { load(); }, [load]);

  const setPeriodo = (p: string) => router.replace(`/grundfos/grilla?periodo=${p}`);

  if (error) return <BlockingError error={error} />;

  return (
    <PageShell>
      <PageHeader
        title="Grilla de pedidos"
        subtitle={<>Liquidación <strong>{periodoLabel(periodo)}</strong> · del {periodoRangeLabel(periodo).replace(" – ", " al ")}</>}
        actions={
          <>
            <PeriodSelect value={periodo} onChange={setPeriodo} />
            <Link href={`/grundfos/cargar-txt?periodo=${periodo}`} className={btnGhost}><Upload className="h-4 w-4" /> Cargar TXT</Link>
            <Link href="/grundfos/padron" className={btnGhost}><Users className="h-4 w-4" /> Padrón</Link>
          </>
        }
      />
      {!data ? (
        <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" style={{ color: C.accent }} /></div>
      ) : (
        <GrillaBody
          data={data}
          setData={setData}
          search={search}
          setSearch={setSearch}
          onNewPersona={() => setEditingPersona("new")}
          onEditPersona={(p) => setEditingPersona(p)}
          reload={load}
        />
      )}
      {editingPersona && (
        <PersonaDialog
          persona={editingPersona === "new" ? null : editingPersona}
          onClose={() => setEditingPersona(null)}
          onSaved={() => { setEditingPersona(null); load(); }}
        />
      )}
    </PageShell>
  );
}

function GrillaBody({
  data, setData, search, setSearch, onNewPersona, onEditPersona, reload,
}: {
  data: GrillaData;
  setData: React.Dispatch<React.SetStateAction<GrillaData | null>>;
  search: string;
  setSearch: (s: string) => void;
  onNewPersona: () => void;
  onEditPersona: (p: Persona) => void;
  reload: () => void;
}) {
  const { periodo, config, personas, raciones, productos } = data;

  // persona → fecha → ración
  const byPersona = useMemo(() => {
    const m = new Map<string, Map<string, Racion>>();
    for (const r of raciones) {
      const row = m.get(r.persona_id) ?? new Map<string, Racion>();
      row.set(r.fecha, r);
      m.set(r.persona_id, row);
    }
    return m;
  }, [raciones]);

  // Columns: business days (Mon–Fri) of the period + any other day with data.
  const days = useMemo(() => {
    const withData = new Set(raciones.map((r) => r.fecha));
    return periodDates(periodo).filter((d) => isBusinessDay(d) || withData.has(d));
  }, [periodo, raciones]);

  const q = search.trim().toLowerCase();
  const visible = personas
    .filter((p) => p.activo || byPersona.has(p.id))
    .filter((p) => !q || p.nombre.toLowerCase().includes(q) || (p.dni ?? "").includes(q));

  const rowTotal = (pid: string) => {
    let t = 0;
    byPersona.get(pid)?.forEach((r) => { t += r.cantidad; });
    return t;
  };
  const groupRows = (g: Grupo) => visible.filter((p) => p.grupo === g).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const totalFor = (ps: Persona[], day?: string) =>
    ps.reduce((a, p) => a + (day ? byPersona.get(p.id)?.get(day)?.cantidad ?? 0 : rowTotal(p.id)), 0);

  // Totals use every person (not only the search result).
  const all = (g: Grupo) => personas.filter((p) => p.grupo === g);
  const almGpe = totalFor(all("gpe"));
  const almExt = totalFor(all("externo"));
  const almLid = totalFor(all("lider"));
  const cobrables = almGpe + almExt;
  const liq = liquidacion(cobrables, productos, config);
  const descuento = (n: number) => round2(n * config.valor_descuento);

  async function setCell(persona: Persona, fecha: string, cantidad: number) {
    const prev = byPersona.get(persona.id)?.get(fecha);
    if ((prev?.cantidad ?? 0) === cantidad) return;
    try {
      const res = await api<Racion & { deleted?: boolean }>("/api/grundfos/raciones", {
        method: "PUT",
        body: JSON.stringify({ persona_id: persona.id, fecha, cantidad }),
      });
      setData((d) => {
        if (!d) return d;
        const rest = d.raciones.filter((r) => !(r.persona_id === persona.id && r.fecha === fecha));
        return { ...d, raciones: cantidad === 0 ? rest : [...rest, { ...res, cantidad: Number(res.cantidad) }] };
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const head: React.CSSProperties = { background: C.headBg, color: C.muted, borderBottom: `1px solid ${C.line}` };
  const cellB: React.CSSProperties = { borderBottom: `1px solid ${C.rowLine}` };
  const totB: React.CSSProperties = { borderBottom: `1px solid ${C.rowLine}`, borderLeft: `1px solid ${C.line}`, fontVariantNumeric: "tabular-nums" };
  const nameCell: React.CSSProperties = { background: C.cardBg, borderBottom: `1px solid ${C.rowLine}`, borderRight: `1px solid ${C.line}` };

  return (
    <>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
        <StatCard label="Almuerzos cobrables" value={String(cobrables)} hint={`GPE ${almGpe} · Externo ${almExt}`} />
        <StatCard label="Líderes (no se cobran)" value={String(almLid)} color={C.plum} />
        <StatCard label="Personas con pedidos" value={String(personas.filter((p) => rowTotal(p.id) > 0).length)} />
        <StatCard label="Total a facturar" value={money(liq.total)} color={C.accent} hint="Incluye IGV" />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 px-[18px] py-3.5" style={{ borderBottom: `1px solid ${C.cardBorder}` }}>
          <label className="flex h-9 w-[280px] max-w-full items-center gap-2 rounded-[10px] px-3" style={{ border: `1px solid ${C.inputBorder}`, background: "#FFFFFF" }}>
            <Search className="h-4 w-4 shrink-0" style={{ color: C.icon }} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar persona o DNI" className="min-w-0 flex-1 border-0 bg-transparent text-[13px] outline-none" />
            {search && <button onClick={() => setSearch("")} style={{ color: C.icon }} aria-label="Limpiar"><X className="h-3.5 w-3.5" /></button>}
          </label>
          <button type="button" className={btnGhost} onClick={onNewPersona}><Plus className="h-4 w-4" /> Persona</button>
          <div className="ml-auto flex flex-wrap items-center gap-4 text-xs" style={{ color: C.mutedStrong }}>
            <span className="flex items-center gap-1.5"><span className="inline-block h-4 w-4 rounded" style={{ background: C.orderBg }} /> Del TXT</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-4 w-4 rounded" style={{ background: "#FFFFFF", boxShadow: `inset 0 0 0 1.5px ${C.accent}` }} /> Editado a mano</span>
            <span>Clic en una celda para editar</span>
          </div>
        </div>

        <div className="max-h-[72vh] overflow-auto rounded-b-[20px]">
          <table className="text-xs" style={{ tableLayout: "fixed", borderCollapse: "separate", borderSpacing: 0, minWidth: 230 + days.length * 36 + 160 }}>
            <colgroup>
              <col style={{ width: 230 }} />
              {days.map((d) => <col key={d} style={{ width: 36 }} />)}
              <col style={{ width: 66 }} />
              <col style={{ width: 96 }} />
            </colgroup>
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-30 px-3.5 py-2 text-left text-[11px] font-semibold uppercase" style={{ ...head, borderRight: `1px solid ${C.line}`, letterSpacing: "0.04em" }}>Persona</th>
                {days.map((d) => {
                  const off = !isBusinessDay(d);
                  return (
                    <th key={d} className="sticky top-0 z-20 py-1.5 text-center" style={{ ...head, background: off ? C.sundayHead : C.headBg }}>
                      <div className="text-[9px] font-semibold" style={{ color: off ? C.sundayText : C.muted }}>{DOW[weekday(d)]}</div>
                      <div className="text-xs font-bold" style={{ color: C.ink, fontVariantNumeric: "tabular-nums" }}>{Number(d.slice(8, 10))}</div>
                      <div className="text-[8px]" style={{ color: C.faint }}>{MON[Number(d.slice(5, 7)) - 1]}</div>
                    </th>
                  );
                })}
                <th className="sticky top-0 z-20 px-2 py-2 text-right text-[11px] font-semibold uppercase" style={{ ...head, borderLeft: `1px solid ${C.line}` }}>Subt.</th>
                <th className="sticky top-0 z-20 px-2 py-2 text-right text-[10px] font-semibold uppercase leading-tight" style={head}>Valor a<br />descontar</th>
              </tr>
            </thead>
            <tbody>
              {GRUPOS.map((g) => {
                const rows = groupRows(g.value);
                const groupAll = all(g.value);
                const gTotal = totalFor(groupAll);
                const isLider = g.value === "lider";
                return (
                  <React.Fragment key={g.value}>
                    <tr>
                      <td colSpan={days.length + 3} className="px-3.5 pt-2.5 pb-2 text-[11px] font-bold" style={{ background: C.headBg, color: GRUPO_COLORS[g.value].fg, letterSpacing: "0.08em", borderBottom: `1px solid ${C.line}` }}>
                        <span className="sticky left-3.5">{g.label.toUpperCase()} · {g.hint.toUpperCase()} · {groupAll.filter((p) => p.activo).length} PERSONAS</span>
                      </td>
                    </tr>
                    {rows.map((p) => {
                      const t = rowTotal(p.id);
                      return (
                        <tr key={p.id} className="group/row">
                          <td className="sticky left-0 z-10 h-10 overflow-hidden px-3.5 group-hover/row:!bg-[#FDF7F1]" style={nameCell}>
                            <button type="button" onClick={() => onEditPersona(p)} className="block w-full text-left" title="Editar persona">
                              <span className="block truncate font-semibold leading-tight">{p.nombre}{!p.activo && <span className="font-normal" style={{ color: C.faint }}> (inactivo)</span>}</span>
                              <span className="block truncate text-[10px] leading-tight" style={{ ...mono, color: C.faint }}>{p.dni ?? p.cargo ?? "—"}</span>
                            </button>
                          </td>
                          {days.map((d) => (
                            <EditableCell
                              key={d}
                              racion={byPersona.get(p.id)?.get(d)}
                              offDay={!isBusinessDay(d)}
                              onSave={(n) => setCell(p, d, n)}
                            />
                          ))}
                          <td className="px-2 text-right text-[13px] font-bold group-hover/row:!bg-[#FDF7F1]" style={{ ...totB, color: t ? undefined : C.faint }}>{t}</td>
                          <td className="px-2 text-right group-hover/row:!bg-[#FDF7F1]" style={{ ...cellB, fontVariantNumeric: "tabular-nums", color: t ? C.mutedStrong : C.faint }}>
                            {isLider ? "—" : money(descuento(t))}
                          </td>
                        </tr>
                      );
                    })}
                    {rows.length === 0 && (
                      <tr><td colSpan={days.length + 3} className="px-3.5 py-3 text-[12px]" style={{ ...cellB, color: C.faint }}>
                        {q ? "Nadie coincide en este grupo." : "Sin personas en este grupo."}
                      </td></tr>
                    )}
                    <tr>
                      <td className="sticky left-0 z-10 h-9 px-3.5 font-bold" style={{ ...nameCell, background: C.headBg }}>Total {g.label}{isLider ? " (no se cobra)" : ""}</td>
                      {days.map((d) => {
                        const n = totalFor(groupAll, d);
                        return <td key={d} className="text-center text-[11px] font-bold" style={{ ...cellB, background: C.headBg, color: C.mutedStrong }}>{n || ""}</td>;
                      })}
                      <td className="px-2 text-right font-bold" style={{ ...totB, background: C.headBg }}>{gTotal}</td>
                      <td className="px-2 text-right font-semibold" style={{ ...cellB, background: C.headBg, fontVariantNumeric: "tabular-nums" }}>{isLider ? "—" : money(descuento(gTotal))}</td>
                    </tr>
                  </React.Fragment>
                );
              })}
              <tr>
                <td className="sticky bottom-0 left-0 z-30 h-10 rounded-bl-[19px] px-3.5 font-bold" style={{ background: C.dark, color: C.cream }}>Total general (cobrable)</td>
                {days.map((d) => {
                  const n = totalFor(all("gpe"), d) + totalFor(all("externo"), d);
                  return <td key={d} className="sticky bottom-0 z-20 text-center text-[11px] font-bold" style={{ background: C.dark, color: C.cream }}>{n || ""}</td>;
                })}
                <td className="sticky bottom-0 z-20 px-2 text-right font-bold" style={{ background: C.dark, color: C.cream }}>{cobrables}</td>
                <td className="sticky bottom-0 z-20 rounded-br-[19px] px-2 text-right font-bold" style={{ background: C.dark, color: C.cream, fontVariantNumeric: "tabular-nums" }}>{money(descuento(cobrables))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Resumen cobrables={cobrables} lideres={almLid} productos={productos} config={config} liq={liq}
          onConfigSaved={(c) => setData((d) => (d ? { ...d, config: c } : d))} />
        <Productos periodo={periodo} productos={productos} reload={reload} />
      </div>
    </>
  );
}

// ─── Editable cell ───────────────────────────────────────────────────────────

function EditableCell({ racion, offDay, onSave }: { racion?: Racion; offDay: boolean; onSave: (n: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState("");
  const n = racion?.cantidad ?? 0;

  const commit = () => {
    setEditing(false);
    const v = val.trim() === "" ? 0 : Number(val);
    if (!Number.isInteger(v) || v < 0 || v > 50) { toast.error("Cantidad inválida"); return; }
    onSave(v);
  };

  return (
    <td
      className="cursor-pointer p-0 text-center group-hover/row:!bg-[#FDF7F1]"
      style={{ borderBottom: `1px solid ${C.rowLine}`, background: offDay ? C.sundayCol : undefined }}
      onClick={() => { if (!editing) { setVal(n ? String(n) : ""); setEditing(true); } }}
      title={racion ? (racion.origen === "manual" ? "Editado a mano" : "Del TXT") : "Agregar"}
    >
      {editing ? (
        <input
          autoFocus
          inputMode="numeric"
          value={val}
          onChange={(e) => setVal(e.target.value.replace(/\D/g, "").slice(0, 2))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setEditing(false);
          }}
          className="h-7 w-8 rounded-md border text-center text-xs font-bold outline-none"
          style={{ borderColor: C.accent }}
        />
      ) : n > 0 ? (
        <span
          className="inline-flex h-5 w-5 items-center justify-center rounded-[5px] text-[11px] font-bold"
          style={racion?.origen === "manual"
            ? { background: "#FFFFFF", color: C.accent, boxShadow: `inset 0 0 0 1.5px ${C.accent}` }
            : n > 1 ? { background: C.doubleBg, color: "#FFFFFF" } : { background: C.orderBg, color: C.orderFg }}
        >
          {n}
        </span>
      ) : null}
    </td>
  );
}

// ─── Settlement summary + config ────────────────────────────────────────────

function Resumen({
  cobrables, lideres, productos, config, liq, onConfigSaved,
}: {
  cobrables: number; lideres: number; productos: Producto[]; config: GrundfosConfig;
  liq: ReturnType<typeof liquidacion>; onConfigSaved: (c: GrundfosConfig) => void;
}) {
  const [editCfg, setEditCfg] = useState(false);
  const [cfg, setCfg] = useState({ precio: String(config.precio_almuerzo), desc: String(config.valor_descuento), igv: String(config.igv_pct) });
  const [saving, setSaving] = useState(false);

  async function saveCfg() {
    setSaving(true);
    try {
      const c = await api<GrundfosConfig>("/api/grundfos/config", {
        method: "PUT",
        body: JSON.stringify({ precio_almuerzo: Number(cfg.precio), valor_descuento: Number(cfg.desc), igv_pct: Number(cfg.igv) }),
      });
      onConfigSaved(c);
      setEditCfg(false);
      toast.success("Configuración guardada");
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  }

  const line = (label: React.ReactNode, value: string, strong = false) => (
    <div className="flex items-baseline justify-between gap-3 py-1.5" style={{ fontWeight: strong ? 700 : 400 }}>
      <span style={{ color: strong ? C.ink : C.mutedStrong }}>{label}</span>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{value}</span>
    </div>
  );

  return (
    <Card className="p-5">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="m-0 text-[20px] font-normal" style={serif}>Resumen de liquidación</h2>
        <button type="button" onClick={() => setEditCfg((v) => !v)} className="inline-flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: C.mutedStrong }}>
          <Settings2 className="h-4 w-4" /> Configuración
        </button>
      </div>

      {editCfg && (
        <div className="mb-3 grid gap-2 rounded-xl p-3 sm:grid-cols-3" style={{ background: C.headBg }}>
          <label className="flex flex-col gap-1"><span className={labelCls}>Precio almuerzo (sin IGV)</span>
            <input className={inputCls} inputMode="decimal" value={cfg.precio} onChange={(e) => setCfg({ ...cfg, precio: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className={labelCls}>Valor a descontar</span>
            <input className={inputCls} inputMode="decimal" value={cfg.desc} onChange={(e) => setCfg({ ...cfg, desc: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className={labelCls}>IGV %</span>
            <input className={inputCls} inputMode="decimal" value={cfg.igv} onChange={(e) => setCfg({ ...cfg, igv: e.target.value })} /></label>
          <div className="flex justify-end gap-2 sm:col-span-3">
            <button type="button" className={btnGhost} onClick={() => setEditCfg(false)}>Cancelar</button>
            <button type="button" className={btnPrimary} onClick={saveCfg} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
          </div>
        </div>
      )}

      <div className="text-[14px]">
        {line(<>Almuerzos (GPE + Externo): {cobrables} × {money(config.precio_almuerzo)}</>, money(liq.almuerzosMonto))}
        {productos.map((p) => (
          <React.Fragment key={p.id}>
            {line(<>{p.nombre}: {Number(p.cantidad)} × {money(Number(p.costo_unitario))}</>, money(round2(Number(p.cantidad) * Number(p.costo_unitario))))}
          </React.Fragment>
        ))}
        <div style={{ borderTop: `1px solid ${C.line}` }} className="mt-1" />
        {line("Subtotal", money(liq.subtotal))}
        {line(`IGV ${config.igv_pct}%`, money(liq.igv))}
        <div className="mt-2 flex items-center justify-between rounded-xl px-4 py-3 text-white" style={{ background: C.accent }}>
          <span className="font-bold">Total</span>
          <span className="text-[22px]" style={{ ...serif, fontVariantNumeric: "tabular-nums" }}>{money(liq.total)}</span>
        </div>
        <p className="mt-2 text-[12px]" style={{ color: C.muted }}>
          Precio sin IGV. Líderes: {lideres} {lideres === 1 ? "almuerzo" : "almuerzos"} (van en 0). “Valor a descontar” ({money(config.valor_descuento)} por ración, incl. IGV) es informativo.
        </p>
      </div>
    </Card>
  );
}

// ─── Manual products (fruit basket) ─────────────────────────────────────────

function Productos({ periodo, productos, reload }: { periodo: string; productos: Producto[]; reload: () => void }) {
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    try {
      await api("/api/grundfos/productos", {
        method: "POST",
        body: JSON.stringify({ periodo, nombre: CANASTA_DEFAULT.nombre, cantidad: 1, costo_unitario: CANASTA_DEFAULT.costo_unitario }),
      });
      reload();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function update(p: Producto, patch: Partial<Producto>) {
    const next = { ...p, ...patch };
    if (next.nombre === p.nombre && Number(next.cantidad) === Number(p.cantidad) && Number(next.costo_unitario) === Number(p.costo_unitario)) return;
    try {
      await api(`/api/grundfos/productos/${p.id}`, { method: "PATCH", body: JSON.stringify(next) });
      reload();
    } catch (e) { toast.error((e as Error).message); }
  }
  async function remove(p: Producto) {
    if (!confirm(`¿Quitar "${p.nombre}" del periodo?`)) return;
    try { await api(`/api/grundfos/productos/${p.id}`, { method: "DELETE" }); reload(); }
    catch (e) { toast.error((e as Error).message); }
  }

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="m-0 text-[20px] font-normal" style={serif}>Productos manuales</h2>
        <button type="button" className={btnGhost} onClick={add} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Canasta de frutas
        </button>
      </div>
      {productos.length === 0 ? (
        <p className="m-0 text-[14px]" style={{ color: C.muted }}>Sin productos en este periodo. La canasta de frutas va a {money(CANASTA_DEFAULT.costo_unitario)} c/u.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-[1fr_70px_90px_90px_32px] gap-2 text-[11px] font-semibold uppercase" style={{ color: C.muted }}>
            <span>Producto</span><span className="text-right">Cant.</span><span className="text-right">Costo c/u</span><span className="text-right">Importe</span><span />
          </div>
          {productos.map((p) => (
            <div key={p.id} className="grid grid-cols-[1fr_70px_90px_90px_32px] items-center gap-2">
              <input className={inputCls} defaultValue={p.nombre} onBlur={(e) => update(p, { nombre: e.target.value.trim() || p.nombre })} />
              <input className={`${inputCls} text-right`} inputMode="decimal" defaultValue={String(p.cantidad)} onBlur={(e) => update(p, { cantidad: Number(e.target.value) || 0 })} />
              <input className={`${inputCls} text-right`} inputMode="decimal" defaultValue={String(p.costo_unitario)} onBlur={(e) => update(p, { costo_unitario: Number(e.target.value) || 0 })} />
              <span className="text-right text-[14px]" style={{ fontVariantNumeric: "tabular-nums" }}>{money(round2(Number(p.cantidad) * Number(p.costo_unitario)))}</span>
              <button type="button" onClick={() => remove(p)} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[#F4ECE4]" style={{ color: C.accent }} aria-label="Quitar"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
