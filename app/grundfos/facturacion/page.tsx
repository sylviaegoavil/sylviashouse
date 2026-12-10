"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, Loader2, RefreshCw } from "lucide-react";
import { C } from "@/lib/design-tokens";
import {
  type GrundfosConfig, type Persona, type Producto, type Racion,
  currentPeriodo, isValidPeriodo, money, periodoLabel, periodoRangeLabel,
} from "@/lib/grundfos/core";
import { type FacturaPeriodo, dashboardStats } from "@/lib/grundfos/dashboard";
import { PageShell, PageHeader, Card, BlockingError, api, btnGhost, serif, AdminOnly } from "@/components/grundfos/ui";
import { PeriodNav } from "@/components/grundfos/PeriodNav";

interface GrillaData {
  periodo: string;
  config: GrundfosConfig;
  personas: Persona[];
  raciones: Racion[];
  productos: Producto[];
}
interface Historial { periodo: string; config: GrundfosConfig; periodos: FacturaPeriodo[] }
type LoadError = { message: string; status?: number; missingTable?: boolean };

const th = "py-2.5 px-3 text-[11px] font-semibold uppercase";
const td = "py-2.5 px-3";

/**
 * GRUNDFOS "Facturación": what is billed for a period, broken down by concept
 * (lunches × price, products × cost), subtotal, IGV and total — the same
 * settlement as the grilla and the Excel — plus the last 12 periods.
 */
function GrundfosFacturacionPageContent() {
  return (
    <Suspense fallback={null}>
      <Facturacion />
    </Suspense>
  );
}

function Facturacion() {
  const router = useRouter();
  const params = useSearchParams();
  const qp = params.get("periodo");
  const periodo = isValidPeriodo(qp) ? qp : currentPeriodo();
  const go = (p: string) => router.replace(`/grundfos/facturacion?periodo=${p}`);

  const [loaded, setData] = useState<{ grilla: GrillaData; hist: Historial } | null>(null);
  const data = loaded && loaded.grilla.periodo === periodo ? loaded : null;
  const [error, setError] = useState<LoadError | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () => Promise.all([
      api<GrillaData>(`/api/grundfos/grilla?periodo=${periodo}`),
      api<Historial>(`/api/grundfos/facturacion?periodo=${periodo}`),
    ])
      .then(([grilla, hist]) => { setData({ grilla, hist }); setError(null); })
      .catch((e) => setError(e)),
    [periodo],
  );
  useEffect(() => { load(); }, [load]);

  const s = useMemo(() => (data ? dashboardStats(data.grilla) : null), [data]);

  if (error) return <BlockingError error={error} />;

  return (
    <PageShell>
      <PageHeader
        title="Facturación"
        subtitle={<>Liquidación de GRUNDFOS del periodo <strong>{periodoLabel(periodo)}</strong> ({periodoRangeLabel(periodo)}).</>}
        actions={
          <>
            <PeriodNav periodo={periodo} onChange={go} />
            <button
              type="button"
              className={btnGhost}
              disabled={refreshing}
              onClick={async () => { setRefreshing(true); await load(); setRefreshing(false); }}
              aria-label="Refrescar"
              title="Refrescar"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>
            <Link href={`/grundfos/grilla?periodo=${periodo}`} className={btnGhost}><LayoutGrid className="h-4 w-4" /> Grilla</Link>
          </>
        }
      />

      {!data || !s ? (
        <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" style={{ color: C.accent }} /></div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
            <div className="rounded-[18px] px-[22px] py-5" style={{ background: C.dark, color: C.cream }}>
              <div className="text-[13px] font-medium opacity-85">Total facturado</div>
              <div className="mt-1.5 text-[34px] leading-none tabular-nums" style={serif}>{money(s.liq.total)}</div>
              <div className="mt-2 text-[13px]" style={{ color: "#E9CBB9" }}>Incluye IGV {data.grilla.config.igv_pct}%</div>
            </div>
            <Kpi label="Subtotal (sin IGV)" value={money(s.liq.subtotal)} />
            <Kpi label={`IGV ${data.grilla.config.igv_pct}%`} value={money(s.liq.igv)} />
            <Kpi label="Almuerzos cobrados" value={String(s.cobrables)} hint={`× ${money(data.grilla.config.precio_almuerzo)} · GPE y Externo`} />
          </div>

          {/* Breakdown */}
          <Card className="overflow-hidden">
            <div className="px-5 pt-5 pb-3">
              <h2 className="m-0 text-[20px] font-normal" style={serif}>Detalle por concepto</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-[14px]">
                <thead>
                  <tr style={{ background: C.headBg, color: C.muted, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }}>
                    <th className={`${th} text-left`}>Concepto</th>
                    <th className={`${th} text-right`}>Cantidad</th>
                    <th className={`${th} text-right`}>P. unit.</th>
                    <th className={`${th} text-right`}>Importe</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                    <td className={td}>
                      <div className="font-semibold">Almuerzos</div>
                      <div className="text-[12px]" style={{ color: C.muted }}>
                        {s.grupos.map((g) => `${g.label} ${g.raciones}${g.cobrable ? "" : " (no se cobra)"}`).join(" · ")}
                      </div>
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{s.cobrables}</td>
                    <td className={`${td} text-right tabular-nums`}>{money(data.grilla.config.precio_almuerzo)}</td>
                    <td className={`${td} text-right tabular-nums font-semibold`}>{money(s.liq.almuerzosMonto)}</td>
                  </tr>
                  {s.productos.map((p, i) => (
                    <tr key={i} style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                      <td className={`${td} font-semibold`}>{p.nombre}</td>
                      <td className={`${td} text-right tabular-nums`}>{p.cantidad}</td>
                      <td className={`${td} text-right tabular-nums`}>{money(p.costo)}</td>
                      <td className={`${td} text-right tabular-nums font-semibold`}>{money(p.monto)}</td>
                    </tr>
                  ))}
                  {s.productos.length === 0 && (
                    <tr style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                      <td className={td} colSpan={3} style={{ color: C.muted }}>Sin productos ni adicionales en el periodo</td>
                      <td className={`${td} text-right tabular-nums`}>{money(0)}</td>
                    </tr>
                  )}
                  <tr>
                    <td className={`${td} text-right`} colSpan={3} style={{ color: C.mutedStrong }}>Subtotal</td>
                    <td className={`${td} text-right tabular-nums font-semibold`}>{money(s.liq.subtotal)}</td>
                  </tr>
                  <tr style={{ borderBottom: `1px solid ${C.line}` }}>
                    <td className={`${td} text-right`} colSpan={3} style={{ color: C.mutedStrong }}>IGV {data.grilla.config.igv_pct}%</td>
                    <td className={`${td} text-right tabular-nums`}>{money(s.liq.igv)}</td>
                  </tr>
                  <tr style={{ background: C.dark, color: C.cream }}>
                    <td className={`${td} text-right font-bold`} colSpan={3}>Total a facturar</td>
                    <td className={`${td} text-right text-[18px] tabular-nums`} style={{ ...serif, color: "#F4B9A6" }}>{money(s.liq.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>

          {/* History */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 pb-3">
              <h2 className="m-0 text-[20px] font-normal" style={serif}>Últimos 12 periodos</h2>
              <span className="text-[13px]" style={{ color: C.muted }}>
                Facturado en el año: <strong style={{ color: C.ink }}>{money(data.hist.periodos.reduce((a, p) => a + p.liq.total, 0))}</strong>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-[14px]">
                <thead>
                  <tr style={{ background: C.headBg, color: C.muted, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }}>
                    <th className={`${th} text-left`}>Periodo</th>
                    <th className={`${th} text-right`}>Almuerzos</th>
                    <th className={`${th} text-right`}>Almuerzos S/</th>
                    <th className={`${th} text-right`}>Productos S/</th>
                    <th className={`${th} text-right`}>Subtotal</th>
                    <th className={`${th} text-right`}>IGV</th>
                    <th className={`${th} text-right`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.hist.periodos].reverse().map((p) => {
                    const sel = p.periodo === periodo;
                    const vacio = p.liq.total === 0;
                    return (
                      <tr
                        key={p.periodo}
                        onClick={() => go(p.periodo)}
                        className="cursor-pointer hover:bg-[#FDF7F1]"
                        style={{ borderBottom: `1px solid ${C.rowLine}`, background: sel ? C.selectedCol : undefined, color: vacio ? C.faint : undefined }}
                      >
                        <td className={td}>
                          <span className="font-semibold">{periodoLabel(p.periodo)}</span>
                          <span className="ml-2 text-[12px]" style={{ color: C.muted }}>{periodoRangeLabel(p.periodo)}</span>
                        </td>
                        <td className={`${td} text-right tabular-nums`}>{p.almuerzos}</td>
                        <td className={`${td} text-right tabular-nums`}>{money(p.liq.almuerzosMonto)}</td>
                        <td className={`${td} text-right tabular-nums`}>{money(p.liq.productosMonto)}</td>
                        <td className={`${td} text-right tabular-nums`}>{money(p.liq.subtotal)}</td>
                        <td className={`${td} text-right tabular-nums`}>{money(p.liq.igv)}</td>
                        <td className={`${td} text-right tabular-nums font-bold`} style={{ color: vacio ? undefined : C.accent }}>{money(p.liq.total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="m-0 px-5 py-3 text-[12px]" style={{ color: C.muted }}>
              Clic en un periodo para ver su detalle. Se calcula con el precio y el IGV actuales de la configuración.
            </p>
          </Card>
        </>
      )}
    </PageShell>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[18px] px-[22px] py-5" style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}` }}>
      <div className="text-[13px] font-medium" style={{ color: C.muted }}>{label}</div>
      <div className="mt-1.5 text-[30px] leading-none tabular-nums" style={serif}>{value}</div>
      {hint ? <div className="mt-2 text-[13px]" style={{ color: C.muted }}>{hint}</div> : null}
    </div>
  );
}

/** Admin only: "Solo lectura" sees a notice instead (the API refuses too). */
export default function GrundfosFacturacionPage() {
  return (
    <AdminOnly>
      <GrundfosFacturacionPageContent />
    </AdminOnly>
  );
}
