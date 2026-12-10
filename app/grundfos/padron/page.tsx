"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { C } from "@/lib/design-tokens";
import { GRUPOS, type Persona } from "@/lib/grundfos/core";
import {
  PageShell, PageHeader, Card, StatCard, BlockingError, api, btnPrimary, btnGhost, mono, GRUPO_COLORS, AdminOnly } from "@/components/grundfos/ui";
import { PersonaDialog } from "@/components/grundfos/PersonaDialog";

type LoadError = { message: string; status?: number; missingTable?: boolean };

function GrundfosPadronPageContent() {
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [error, setError] = useState<LoadError | null>(null);
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Persona | "new" | null>(null);

  const load = useCallback(() => {
    api<Persona[]>("/api/grundfos/personas")
      .then((d) => { setPersonas(d); setError(null); })
      .catch((e) => setError(e));
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (personas ?? []).filter((p) =>
      (showInactive || p.activo) &&
      (!q || p.nombre.toLowerCase().includes(q) || (p.dni ?? "").includes(q) ||
        p.identificadores.some((i) => i.valor.includes(q.replace(/\D/g, "") || q))),
    );
  }, [personas, search, showInactive]);

  async function remove(p: Persona) {
    if (!confirm(`¿Eliminar a ${p.nombre}? También se borran sus raciones registradas. Si solo dejó de pedir, mejor desactívala.`)) return;
    try {
      await api(`/api/grundfos/personas/${p.id}`, { method: "DELETE" });
      toast.success("Persona eliminada");
      load();
    } catch (e) { toast.error((e as Error).message); }
  }

  if (error) return <BlockingError error={error} />;
  if (!personas) {
    return <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" style={{ color: C.accent }} /></div>;
  }

  const count = (g: string) => personas.filter((p) => p.activo && p.grupo === g).length;

  return (
    <PageShell>
      <PageHeader
        title="Padrón de personas"
        subtitle="Quiénes piden almuerzo y con qué número o nombre escriben en el chat."
        actions={
          <>
            <Link href="/grundfos/grilla" className={btnGhost}>Ir a la grilla</Link>
            <button type="button" className={btnPrimary} onClick={() => setEditing("new")}><Plus className="h-4 w-4" /> Nueva persona</button>
          </>
        }
      />

      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        {GRUPOS.map((g) => <StatCard key={g.value} label={`${g.label} (${g.hint.toLowerCase()})`} value={String(count(g.value))} />)}
        <StatCard label="Inactivos" value={String(personas.filter((p) => !p.activo).length)} color={C.muted} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 px-[18px] py-3.5" style={{ borderBottom: `1px solid ${C.cardBorder}` }}>
          <label className="flex h-9 w-[300px] max-w-full items-center gap-2 rounded-[10px] px-3" style={{ border: `1px solid ${C.inputBorder}`, background: "#FFFFFF" }}>
            <Search className="h-4 w-4 shrink-0" style={{ color: C.icon }} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar nombre, DNI o teléfono" className="min-w-0 flex-1 border-0 bg-transparent text-[13px] outline-none" />
            {search && <button onClick={() => setSearch("")} style={{ color: C.icon }} aria-label="Limpiar"><X className="h-3.5 w-3.5" /></button>}
          </label>
          <label className="flex items-center gap-2 text-[13px]" style={{ color: C.mutedStrong }}>
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Mostrar inactivos
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[13px]" style={{ borderCollapse: "separate", borderSpacing: 0 }}>
            <thead>
              <tr style={{ background: C.headBg }}>
                {["Nombre", "Grupo", "DNI", "Cargo / info", "Identificadores", ""].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase" style={{ color: C.muted, letterSpacing: "0.04em", borderBottom: `1px solid ${C.line}` }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-[#FDF7F1]" style={{ opacity: p.activo ? 1 : 0.55 }}>
                  <td className="px-4 py-2.5 font-semibold" style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                    {p.nombre}{!p.activo && <span className="ml-2 text-[11px] font-normal" style={{ color: C.muted }}>(inactivo)</span>}
                  </td>
                  <td className="px-4 py-2.5" style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                    <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: GRUPO_COLORS[p.grupo].bg, color: GRUPO_COLORS[p.grupo].fg }}>
                      {GRUPOS.find((g) => g.value === p.grupo)?.label}
                    </span>
                  </td>
                  <td className="px-4 py-2.5" style={{ ...mono, borderBottom: `1px solid ${C.rowLine}`, color: C.inkSoft }}>{p.dni ?? "—"}</td>
                  <td className="px-4 py-2.5" style={{ borderBottom: `1px solid ${C.rowLine}`, color: C.mutedStrong }}>{p.cargo ?? "—"}</td>
                  <td className="px-4 py-2.5" style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                    <div className="flex flex-wrap gap-1">
                      {p.identificadores.length === 0 && <span style={{ color: C.faint }}>—</span>}
                      {p.identificadores.map((i) => (
                        <span key={i.id ?? i.valor} className="rounded-md px-1.5 py-0.5 text-[11px]" style={{ ...mono, background: C.headBg, color: C.inkSoft }}>
                          {i.tipo === "telefono" ? "☎ " : "@ "}{i.valor}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap" style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                    <button onClick={() => setEditing(p)} className="rounded-lg p-1.5 hover:bg-[#F4ECE4]" style={{ color: C.mutedStrong }} aria-label="Editar"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => remove(p)} className="rounded-lg p-1.5 hover:bg-[#F4ECE4]" style={{ color: C.accent }} aria-label="Eliminar"><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center" style={{ color: C.muted }}>
                  {personas.length === 0 ? "Aún no hay personas. Agrégalas aquí o desde la carga del TXT." : "Nadie coincide con la búsqueda."}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {editing && (
        <PersonaDialog
          persona={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </PageShell>
  );
}

/** Admin only: "Solo lectura" sees a notice instead (the API refuses too). */
export default function GrundfosPadronPage() {
  return (
    <AdminOnly>
      <GrundfosPadronPageContent />
    </AdminOnly>
  );
}
