"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, Loader2 } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { C } from "@/lib/design-tokens";
import {
  type GrundfosConfig, type Grupo, type Persona, type Producto, type Racion,
  currentPeriodo, ddmm, isValidPeriodo, money, periodoLabel, periodoRangeLabel, weekday,
} from "@/lib/grundfos/core";
import { dashboardStats } from "@/lib/grundfos/dashboard";
import { PageShell, PageHeader, Card, BlockingError, api, btnGhost, serif, GRUPO_COLORS, useGrundfosCanEdit } from "@/components/grundfos/ui";
import { PeriodNav } from "@/components/grundfos/PeriodNav";

interface GrillaData {
  periodo: string;
  config: GrundfosConfig;
  personas: Persona[];
  raciones: Racion[];
  productos: Producto[];
}
type LoadError = { message: string; status?: number; missingTable?: boolean };

/** Series colors (fixed order GPE → Externo → Líderes; validated for CVD). */
const SERIE: Record<Grupo, string> = { gpe: "#C24E33", externo: "#C7922F", lider: "#9A4E8A" };
const DOW = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const TOP = 10;

const kpiLabel = "text-[13px] font-medium";
const kpiValue = "mt-1.5 text-[34px] leading-none tabular-nums";

/**
 * GRUNDFOS dashboard: same visual language as ILM's, built from the grilla's
 * data (/api/grundfos/grilla) and the same settlement helpers as the Excel.
 */
export default function GrundfosDashboardPage() {
  return (
    <Suspense fallback={null}>
      <Dashboard />
    </Suspense>
  );
}

function Dashboard() {
  const router = useRouter();
  const params = useSearchParams();
  const qp = params.get("periodo");
  const periodo = isValidPeriodo(qp) ? qp : currentPeriodo();

  const [loaded, setData] = useState<GrillaData | null>(null);
  const data = loaded && loaded.periodo === periodo ? loaded : null;
  const [error, setError] = useState<LoadError | null>(null);
  const [showAll, setShowAll] = useState(false);
  const canEdit = useGrundfosCanEdit();

  const load = useCallback(
    () => api<GrillaData>(`/api/grundfos/grilla?periodo=${periodo}`)
      .then((d) => { setData(d); setError(null); })
      .catch((e) => setError(e)),
    [periodo],
  );
  useEffect(() => { load(); }, [load]);

  const s = useMemo(() => (data ? dashboardStats(data) : null), [data]);

  if (error) return <BlockingError error={error} />;

  return (
    <PageShell>
      <PageHeader
        title="Dashboard"
        subtitle={<>Periodo <strong>{periodoLabel(periodo)}</strong> ({periodoRangeLabel(periodo)}). Mismos datos que la grilla y el Excel.</>}
        actions={
          <>
            <PeriodNav periodo={periodo} onChange={(p) => router.replace(`/grundfos/dashboard?periodo=${p}`)} onRefresh={load} onDeleted={load} />
            <Link href={`/grundfos/grilla?periodo=${periodo}`} className={btnGhost}><LayoutGrid className="h-4 w-4" /> Grilla</Link>
          </>
        }
      />

      {!data || !s ? (
        <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" style={{ color: C.accent }} /></div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
            <div className="rounded-[18px] px-[22px] py-5" style={{ background: C.dark, color: C.cream }}>
              <div className={`${kpiLabel} opacity-85`}>Total de raciones</div>
              <div className={kpiValue} style={serif}>{s.totalRaciones.toLocaleString("es-PE")}</div>
              <div className="mt-2 text-[13px]" style={{ color: "#E9CBB9" }}>
                {s.cobrables} cobrables{s.totalRaciones !== s.cobrables ? ` · ${s.totalRaciones - s.cobrables} de líderes` : ""}
              </div>
            </div>
            <Kpi label="Total a facturar" value={money(s.liq.total)} color={C.accent} hint={`Incluye IGV ${data.config.igv_pct}%`} />
            <Kpi
              label="Comensales que pidieron"
              value={String(s.comensales)}
              hint={`de ${data.personas.filter((p) => p.activo).length} personas activas`}
            />
            <Kpi label="Días de servicio" value={String(s.diasServicio)} suffix={`/${s.diasHabiles}`} hint="Días hábiles con raciones" />
          </div>

          {/* Groups + settlement breakdown */}
          <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
            <Card className="p-5">
              <h2 className="m-0 mb-4 text-[20px] font-normal" style={serif}>Raciones por grupo</h2>
              {s.totalRaciones > 0 && (
                <div className="mb-5 flex h-3 w-full gap-[2px] overflow-hidden rounded-full" style={{ background: C.rowLine }} aria-hidden>
                  {s.grupos.filter((g) => g.raciones > 0).map((g) => (
                    <div key={g.grupo} style={{ width: `${(g.raciones / s.totalRaciones) * 100}%`, background: SERIE[g.grupo] }} />
                  ))}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-3">
                {s.grupos.map((g) => (
                  <div key={g.grupo} className="rounded-2xl px-4 py-3.5" style={{ background: C.headBg, border: `1px solid ${C.cardBorder}` }}>
                    <div className="flex items-center gap-2 text-[13px] font-bold">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: SERIE[g.grupo] }} />
                      {g.label}
                      <span className="ml-auto text-[12px] font-normal" style={{ color: C.muted }}>
                        {s.totalRaciones > 0 ? `${Math.round((g.raciones / s.totalRaciones) * 100)}%` : "—"}
                      </span>
                    </div>
                    <div className="mt-2 text-[30px] leading-none" style={{ ...serif, fontVariantNumeric: "tabular-nums" }}>{g.raciones}</div>
                    <div className="mt-1 text-[12px]" style={{ color: C.muted }}>
                      raciones · {g.comensales} {g.comensales === 1 ? "comensal" : "comensales"}
                    </div>
                    <div className="mt-3 pt-2.5 text-[13px]" style={{ borderTop: `1px solid ${C.line}` }}>
                      {g.cobrable ? (
                        <>
                          <div className="flex justify-between"><span style={{ color: C.mutedStrong }}>Subtotal</span><span className="tabular-nums font-semibold">{money(g.monto)}</span></div>
                          {g.descuento !== null && (
                            <div className="flex justify-between text-[12px]" style={{ color: C.muted }}><span>A descontar</span><span className="tabular-nums">{money(g.descuento)}</span></div>
                          )}
                        </>
                      ) : (
                        <div className="flex justify-between"><span style={{ color: C.mutedStrong }}>Subtotal</span><span style={{ color: C.muted }}>No se cobra</span></div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5 text-[14px]">
              <h2 className="m-0 mb-2 text-[20px] font-normal" style={serif}>Desglose del total a facturar</h2>
              <Line label={<>Almuerzos: {s.cobrables} × {money(data.config.precio_almuerzo)}</>} value={money(s.liq.almuerzosMonto)} />
              {s.productos.length === 0 ? (
                <Line label="Productos manuales" value={money(0)} />
              ) : (
                s.productos.map((p, i) => (
                  <Line key={i} label={<>{p.nombre}: {p.cantidad} × {money(p.costo)}</>} value={money(p.monto)} />
                ))
              )}
              <div style={{ borderTop: `1px solid ${C.line}` }} className="mt-1" />
              <Line label="Subtotal" value={money(s.liq.subtotal)} />
              <Line label={`IGV ${data.config.igv_pct}%`} value={money(s.liq.igv)} />
              <div className="mt-2 flex items-center justify-between rounded-xl px-4 py-3" style={{ background: C.dark, color: C.cream }}>
                <span className="font-bold">Total a facturar</span>
                <span className="text-[22px]" style={{ ...serif, fontVariantNumeric: "tabular-nums", color: "#F4B9A6" }}>{money(s.liq.total)}</span>
              </div>
              {canEdit && (
                <Link href={`/grundfos/productos?periodo=${periodo}`} className="mt-3 inline-block text-[13px] font-semibold" style={{ color: C.accent }}>
                  Editar productos manuales →
                </Link>
              )}
            </Card>
          </div>

          {/* Trend */}
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="m-0 text-[20px] font-normal" style={serif}>Raciones por día</h2>
              <span className="text-[13px]" style={{ color: C.muted }}>
                Máximo: {Math.max(0, ...s.dias.map((d) => d.total))} · Promedio por día de servicio: {s.diasServicio ? (s.totalRaciones / s.diasServicio).toFixed(1) : "0"}
              </span>
            </div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={s.dias.map((d) => ({ ...d, label: ddmm(d.fecha) }))}
                margin={{ top: 4, right: 8, left: -18, bottom: 0 }}
                barCategoryGap="22%"
              >
                <CartesianGrid vertical={false} stroke={C.rowLine} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: C.muted }} tickLine={false} axisLine={{ stroke: C.line }} interval="preserveStartEnd" minTickGap={6} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: C.muted }} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ fill: "#FBEDE4" }}
                  contentStyle={{ borderRadius: 10, border: `1px solid ${C.cardBorder}`, fontSize: 12, color: C.ink }}
                  labelFormatter={(_, payload) => {
                    const f = payload?.[0]?.payload?.fecha as string | undefined;
                    if (!f) return "";
                    const tot = payload?.[0]?.payload?.total ?? 0;
                    return `${DOW[weekday(f)]} ${ddmm(f)} — ${tot} ${tot === 1 ? "ración" : "raciones"}`;
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" />
                {s.grupos.map((g) => (
                  <Bar key={g.grupo} dataKey={g.grupo} name={g.label} stackId="a" fill={SERIE[g.grupo]} stroke={C.cardBg} strokeWidth={1} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </Card>

          {/* Ranking */}
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="m-0 text-[20px] font-normal" style={serif}>Ranking de comensales</h2>
              <span className="text-[13px]" style={{ color: C.muted }}>{s.ranking.length} personas con raciones</span>
            </div>
            {s.ranking.length === 0 ? (
              <p className="py-6 text-center text-[14px]" style={{ color: C.muted }}>Sin raciones en este periodo.</p>
            ) : (
              <>
                <ol className="m-0 list-none p-0">
                  {(showAll ? s.ranking : s.ranking.slice(0, TOP)).map((p, i) => {
                    const max = s.ranking[0].raciones;
                    const gc = GRUPO_COLORS[p.grupo];
                    return (
                      <li key={p.id} className="grid items-center gap-3 py-2 text-[14px]" style={{ gridTemplateColumns: "28px minmax(140px, 1.4fr) 80px minmax(80px, 2fr) 44px", borderBottom: `1px solid ${C.rowLine}` }}>
                        <span className="text-right tabular-nums" style={{ color: C.muted }}>{i + 1}</span>
                        <span className="truncate font-medium" title={p.nombre}>{p.nombre}</span>
                        <span className="justify-self-start rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: gc.bg, color: gc.fg }}>
                          {s.grupos.find((g) => g.grupo === p.grupo)?.label}
                        </span>
                        <span className="h-2 rounded-full" style={{ background: C.rowLine }}>
                          <span className="block h-2 rounded-full" style={{ width: `${(p.raciones / max) * 100}%`, background: SERIE[p.grupo] }} />
                        </span>
                        <span className="text-right font-bold tabular-nums">{p.raciones}</span>
                      </li>
                    );
                  })}
                </ol>
                {s.ranking.length > TOP && (
                  <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-3 text-[13px] font-semibold" style={{ color: C.accent }}>
                    {showAll ? "Ver solo el top 10" : `Ver los ${s.ranking.length}`}
                  </button>
                )}
              </>
            )}
          </Card>
        </>
      )}
    </PageShell>
  );
}

function Kpi({ label, value, hint, color = C.ink, suffix }: { label: string; value: string; hint?: string; color?: string; suffix?: string }) {
  return (
    <div className="rounded-[18px] px-[22px] py-5" style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}` }}>
      <div className={kpiLabel} style={{ color: C.muted }}>{label}</div>
      <div className={kpiValue} style={{ ...serif, color }}>
        {value}{suffix ? <span className="text-lg" style={{ color: C.muted }}>{suffix}</span> : null}
      </div>
      {hint ? <div className="mt-2 text-[13px]" style={{ color: C.muted }}>{hint}</div> : null}
    </div>
  );
}

function Line({ label, value }: { label: React.ReactNode; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span style={{ color: C.mutedStrong }}>{label}</span>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{value}</span>
    </div>
  );
}
