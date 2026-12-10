"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, Loader2 } from "lucide-react";
import { C } from "@/lib/design-tokens";
import {
  type GrundfosConfig, type Persona, type Producto, type Racion,
  almuerzosCobrables, currentPeriodo, isValidPeriodo, liquidacion, money, periodoLabel, periodoRangeLabel,
} from "@/lib/grundfos/core";
import { PageShell, PageHeader, Card, BlockingError, api, btnGhost, serif, AdminOnly } from "@/components/grundfos/ui";
import { ProductosEditor } from "@/components/grundfos/ProductosEditor";
import { PeriodNav } from "@/components/grundfos/PeriodNav";

interface GrillaData {
  periodo: string;
  config: GrundfosConfig;
  personas: Persona[];
  raciones: Racion[];
  productos: Producto[];
}
type LoadError = { message: string; status?: number; missingTable?: boolean };

/**
 * GRUNDFOS "Productos manuales": the period's manual products (e.g. fruit
 * basket). Same rows (grundfos_productos) as the grilla's summary panel.
 */
function GrundfosProductosPageContent() {
  return (
    <Suspense fallback={null}>
      <Productos />
    </Suspense>
  );
}

function Productos() {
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

  const cobrables = data ? almuerzosCobrables(data.personas, data.raciones) : 0;
  const liq = data ? liquidacion(cobrables, data.productos, data.config) : null;
  const line = (label: React.ReactNode, value: string) => (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span style={{ color: C.mutedStrong }}>{label}</span>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{value}</span>
    </div>
  );

  return (
    <PageShell>
      <PageHeader
        title="Productos manuales"
        subtitle={<>Productos del periodo <strong>{periodoLabel(periodo)}</strong> ({periodoRangeLabel(periodo)}), ej. canasta de frutas. Se suman a la liquidación.</>}
        actions={
          <>
            <PeriodNav periodo={periodo} onChange={(p) => router.replace(`/grundfos/productos?periodo=${p}`)} onRefresh={load} onDeleted={load} />
            <Link href={`/grundfos/grilla?periodo=${periodo}`} className={btnGhost}><LayoutGrid className="h-4 w-4" /> Grilla</Link>
          </>
        }
      />
      {!data || !liq ? (
        <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" style={{ color: C.accent }} /></div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
          <Card className="p-5">
            <h2 className="m-0 mb-3 text-[20px] font-normal" style={serif}>Productos de {periodoLabel(periodo)}</h2>
            <ProductosEditor periodo={periodo} productos={data.productos} onChanged={load} />
          </Card>
          <Card className="p-5 text-[14px]">
            <h2 className="m-0 mb-2 text-[20px] font-normal" style={serif}>Liquidación</h2>
            {line(<>Almuerzos: {cobrables} × {money(data.config.precio_almuerzo)}</>, money(liq.almuerzosMonto))}
            {line("Productos manuales", money(liq.productosMonto))}
            <div style={{ borderTop: `1px solid ${C.line}` }} className="mt-1" />
            {line("Subtotal", money(liq.subtotal))}
            {line(`IGV ${data.config.igv_pct}%`, money(liq.igv))}
            <div className="mt-2 flex items-center justify-between rounded-xl px-4 py-3 text-white" style={{ background: C.accent }}>
              <span className="font-bold">Total</span>
              <span className="text-[22px]" style={{ ...serif, fontVariantNumeric: "tabular-nums" }}>{money(liq.total)}</span>
            </div>
          </Card>
        </div>
      )}
    </PageShell>
  );
}

/** Admin only: "Solo lectura" sees a notice instead (the API refuses too). */
export default function GrundfosProductosPage() {
  return (
    <AdminOnly>
      <GrundfosProductosPageContent />
    </AdminOnly>
  );
}
