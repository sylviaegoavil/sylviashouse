"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { C } from "@/lib/design-tokens";
import { GRUPOS, type Persona } from "@/lib/grundfos/core";
import { PageShell, PageHeader, Card, StatCard, BlockingError, api, mono, GRUPO_COLORS } from "@/components/grundfos/ui";

type LoadError = { message: string; status?: number; missingTable?: boolean };

/**
 * GRUNDFOS "Personal": read-only view of the padrón (active people by group),
 * the counterpart of ILM's Personal for "Solo lectura" users. Editing stays
 * in Padrón (admins).
 */
export default function GrundfosPersonalPage() {
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [error, setError] = useState<LoadError | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    api<Persona[]>("/api/grundfos/personas")
      .then((d) => setPersonas(d))
      .catch((e) => setError(e));
  }, []);

  const activos = useMemo(() => (personas ?? []).filter((p) => p.activo), [personas]);
  const q = search.trim().toLowerCase();
  const visibles = activos.filter((p) => !q || p.nombre.toLowerCase().includes(q) || (p.dni ?? "").includes(q) || (p.cargo ?? "").toLowerCase().includes(q));

  if (error) return <BlockingError error={error} />;

  return (
    <PageShell>
      <PageHeader title="Personal" subtitle="Personas activas del padrón de GRUNDFOS, por grupo." />
      {!personas ? (
        <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" style={{ color: C.accent }} /></div>
      ) : (
        <>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
            <StatCard label="Personas activas" value={String(activos.length)} />
            {GRUPOS.map((g) => (
              <StatCard key={g.value} label={g.label} value={String(activos.filter((p) => p.grupo === g.value).length)} hint={g.hint} color={GRUPO_COLORS[g.value].fg} />
            ))}
          </div>

          <Card>
            <div className="flex flex-wrap items-center gap-3 px-[18px] py-3.5" style={{ borderBottom: `1px solid ${C.cardBorder}` }}>
              <label className="flex h-9 w-[300px] max-w-full items-center gap-2 rounded-[10px] px-3" style={{ border: `1px solid ${C.inputBorder}`, background: "#FFFFFF" }}>
                <Search className="h-4 w-4 shrink-0" style={{ color: C.icon }} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre, DNI o cargo" className="min-w-0 flex-1 border-0 bg-transparent text-[13px] outline-none" />
                {search && <button onClick={() => setSearch("")} style={{ color: C.icon }} aria-label="Limpiar"><X className="h-3.5 w-3.5" /></button>}
              </label>
              <span className="ml-auto text-[13px]" style={{ color: C.muted }}>{visibles.length} de {activos.length}</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-[14px]">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase" style={{ background: C.headBg, color: C.muted, borderBottom: `1px solid ${C.line}` }}>
                    <th className="w-12 px-4 py-2.5 text-right font-semibold">N°</th>
                    <th className="px-4 py-2.5 font-semibold">Nombre</th>
                    <th className="px-4 py-2.5 font-semibold">DNI / Cargo</th>
                  </tr>
                </thead>
                <tbody>
                  {GRUPOS.map((g) => {
                    const rows = visibles.filter((p) => p.grupo === g.value).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
                    return (
                      <React.Fragment key={g.value}>
                        <tr>
                          <td colSpan={3} className="px-4 pt-3 pb-2 text-[11px] font-bold" style={{ background: C.headBg, color: GRUPO_COLORS[g.value].fg, letterSpacing: "0.08em", borderBottom: `1px solid ${C.line}` }}>
                            {g.label.toUpperCase()} · {g.hint.toUpperCase()} · {rows.length} {rows.length === 1 ? "PERSONA" : "PERSONAS"}
                          </td>
                        </tr>
                        {rows.length === 0 ? (
                          <tr><td colSpan={3} className="px-4 py-3 text-[13px]" style={{ color: C.faint, borderBottom: `1px solid ${C.rowLine}` }}>
                            {q ? "Nadie coincide en este grupo." : "Sin personas en este grupo."}
                          </td></tr>
                        ) : rows.map((p, i) => (
                          <tr key={p.id} style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                            <td className="px-4 py-2 text-right tabular-nums" style={{ color: C.muted }}>{i + 1}</td>
                            <td className="px-4 py-2 font-medium">{p.nombre}</td>
                            <td className="px-4 py-2 text-[13px]" style={{ ...(p.dni ? mono : {}), color: C.mutedStrong }}>{p.dni ?? p.cargo ?? "—"}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </PageShell>
  );
}
