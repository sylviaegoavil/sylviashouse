"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { C } from "@/lib/design-tokens";
import {
  type Grupo, type Persona, GRUPOS, GRUPO_LABEL, currentPeriodo, ddmm, isValidPeriodo,
  periodoLabel, periodoRangeLabel,
} from "@/lib/grundfos/core";
import type { NoReconocido, Asignacion } from "@/lib/grundfos/carga";
import { FileUploader } from "@/components/FileUploader";
import {
  PageShell, PageHeader, Card, StatCard, BlockingError, api, btnGhost, btnPrimary,
  inputCls, labelCls, mono, serif, GRUPO_COLORS, AdminOnly } from "@/components/grundfos/ui";
import { PeriodNav } from "@/components/grundfos/PeriodNav";

interface Preview {
  periodo: string;
  range: { start: string; end: string };
  formato: "DMY" | "MDY";
  stats: {
    mensajes: number; encabezados: number; pedidos: number; raciones: number; reconocidas: number;
    noReconocidas: number; ignorados: number; fueraDePeriodo: number; sinEncabezado: number;
    txtActuales: number; conflictosManual: number;
  };
  encabezadosCorregidos: { raw: string; msgDate: string; fecha: string }[];
  diasSinEncabezado: string[];
  porPersona: { persona_id: string; nombre: string; grupo: Grupo; dias: number; raciones: number }[];
  noReconocidos: NoReconocido[];
  ignoradosPorMotivo: Record<string, number>;
  ignoradosEjemplos: { sender: string; date: string; text: string; reason: string }[];
}
interface Result { filas: number; raciones: number; personasCreadas: number; identificadoresNuevos: number; respetadasManual: number }

/** UI state of the decision for one unknown sender. */
type Choice =
  | { kind: "pendiente" }
  | { kind: "persona"; persona_id: string }
  | { kind: "nueva"; nombre: string; grupo: Grupo; dni: string }
  | { kind: "omitir" };

function GrundfosCargarTxtPageContent() {
  return (
    <Suspense fallback={null}>
      <CargarTxt />
    </Suspense>
  );
}

function CargarTxt() {
  const router = useRouter();
  const params = useSearchParams();
  const qp = params.get("periodo");
  const periodo = isValidPeriodo(qp) ? qp : currentPeriodo();

  const [file, setFile] = useState<File | null>(null);
  const [content, setContent] = useState<string>("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [blocking, setBlocking] = useState<{ message: string; status?: number; missingTable?: boolean } | null>(null);

  useEffect(() => {
    api<Persona[]>("/api/grundfos/personas")
      .then(setPersonas)
      .catch((e) => { if (e.status === 403 || e.missingTable) setBlocking(e); });
  }, []);

  const setPeriodo = (p: string) => {
    setPreview(null); setResult(null);
    router.replace(`/grundfos/cargar-txt?periodo=${p}`);
  };

  async function analizar(f: File | null = file) {
    if (!f) return;
    setLoading(true); setPreview(null); setResult(null);
    try {
      const text = await f.text();
      setContent(text);
      const p = await api<Preview>("/api/grundfos/txt", { method: "POST", body: JSON.stringify({ action: "preview", periodo, content: text }) });
      setPreview(p);
      setChoices(Object.fromEntries(p.noReconocidos.map((u) => [u.key, { kind: "pendiente" } as Choice])));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  // Re-analyze when the period changes with a file already chosen.
  useEffect(() => {
    if (file) analizar(file);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo]);

  const pendientes = preview ? preview.noReconocidos.filter((u) => {
    const c = choices[u.key];
    return !c || c.kind === "pendiente" || (c.kind === "nueva" && !c.nombre.trim());
  }).length : 0;

  async function confirmar() {
    if (!preview) return;
    const asignaciones: Record<string, Asignacion> = {};
    for (const u of preview.noReconocidos) {
      const c = choices[u.key];
      if (c.kind === "persona") asignaciones[u.key] = { persona_id: c.persona_id };
      else if (c.kind === "nueva") asignaciones[u.key] = { nueva: { nombre: c.nombre, grupo: c.grupo, dni: c.dni || null } };
      else if (c.kind === "omitir") asignaciones[u.key] = { omitir: true };
    }
    const msg = preview.stats.txtActuales > 0
      ? `Se reemplazarán las ${preview.stats.txtActuales} filas cargadas antes desde TXT en ${periodoLabel(periodo)}. Las ediciones a mano se mantienen. ¿Continuar?`
      : `¿Cargar las raciones de ${periodoLabel(periodo)}?`;
    if (!confirm(msg)) return;
    setSaving(true);
    try {
      const r = await api<Result>("/api/grundfos/txt", { method: "POST", body: JSON.stringify({ action: "confirm", periodo, content, asignaciones }) });
      setResult(r);
      setPreview(null);
      toast.success("Carga completada");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (blocking) return <BlockingError error={blocking} />;

  return (
    <PageShell>
      <PageHeader
        title="Cargar TXT"
        subtitle={<>Chat de WhatsApp del periodo <strong>{periodoLabel(periodo)}</strong> ({periodoRangeLabel(periodo)}).</>}
        actions={
          <>
            <PeriodNav periodo={periodo} onChange={setPeriodo} />
            <Link href={`/grundfos/grilla?periodo=${periodo}`} className={btnGhost}>Ver grilla</Link>
          </>
        }
      />

      <Card className="p-5">
        <FileUploader
          accept=".txt"
          label="Exportación del chat (.txt)"
          hint="En WhatsApp: chat del grupo → Más → Exportar chat → Sin archivos."
          selectedFile={file}
          onFileSelect={(f) => { setFile(f); analizar(f); }}
          onClear={() => { setFile(null); setPreview(null); setResult(null); }}
        />
        <p className="mb-0 mt-3 text-[13px]" style={{ color: C.muted }}>
          Volver a cargar el mismo periodo <strong>reemplaza</strong> lo cargado antes desde TXT (no suma). Lo editado a mano en la grilla no se toca.
        </p>
        {loading && <div className="mt-4 flex items-center gap-2 text-[14px]" style={{ color: C.mutedStrong }}><Loader2 className="h-4 w-4 animate-spin" /> Analizando el chat…</div>}
      </Card>

      {result && (
        <Card className="flex flex-col items-center gap-2 p-8 text-center">
          <CheckCircle2 className="h-10 w-10" style={{ color: C.ok }} />
          <div className="text-[18px]" style={serif}>{result.raciones} raciones cargadas en {result.filas} celdas</div>
          <div className="text-[14px]" style={{ color: C.mutedStrong }}>
            {result.personasCreadas > 0 && <>{result.personasCreadas} persona(s) nueva(s) · </>}
            {result.identificadoresNuevos > 0 && <>{result.identificadoresNuevos} identificador(es) guardado(s) · </>}
            {result.respetadasManual > 0 ? <>{result.respetadasManual} celda(s) editadas a mano se mantuvieron</> : <>sin conflictos con ediciones a mano</>}
          </div>
          <Link href={`/grundfos/grilla?periodo=${periodo}`} className={`${btnPrimary} mt-2`}>Ver la grilla</Link>
        </Card>
      )}

      {preview && (
        <>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
            <StatCard label="Raciones en el periodo" value={String(preview.stats.raciones)} hint={`${preview.stats.pedidos} pedidos`} />
            <StatCard label="Reconocidas" value={String(preview.stats.reconocidas)} color={C.ok} />
            <StatCard label="Por asignar" value={String(preview.stats.noReconocidas)} color={preview.stats.noReconocidas ? C.warn : C.ink} hint={`${preview.noReconocidos.length} remitente(s)`} />
            <StatCard label="Días de servicio" value={String(preview.stats.encabezados)} hint="Encabezados ALMUERZO" />
            <StatCard label="Ignorados" value={String(preview.stats.ignorados)} color={C.muted} hint={preview.stats.fueraDePeriodo ? `${preview.stats.fueraDePeriodo} pedidos fuera del periodo` : undefined} />
          </div>

          {(preview.encabezadosCorregidos.length > 0 || preview.diasSinEncabezado.length > 0 || preview.stats.conflictosManual > 0) && (
            <Card className="flex flex-col gap-2 p-5 text-[14px]">
              <div className="flex items-center gap-2 font-semibold" style={{ color: C.warn }}><AlertTriangle className="h-4 w-4" /> Para revisar</div>
              {preview.encabezadosCorregidos.map((h, i) => (
                <div key={i} style={{ color: C.mutedStrong }}>
                  Encabezado <span style={mono}>“{h.raw}”</span> (enviado el {ddmm(h.msgDate)}) → se tomó como día <strong>{ddmm(h.fecha)}</strong>.
                </div>
              ))}
              {preview.diasSinEncabezado.length > 0 && (
                <div style={{ color: C.mutedStrong }}>
                  Días sin encabezado (menú borrado o no enviado); los pedidos se asignaron al día del mensaje: <strong>{preview.diasSinEncabezado.map(ddmm).join(", ")}</strong>.
                </div>
              )}
              {preview.stats.conflictosManual > 0 && (
                <div style={{ color: C.mutedStrong }}>
                  {preview.stats.conflictosManual} celda(s) ya fueron editadas a mano en la grilla: se mantiene el valor manual.
                </div>
              )}
            </Card>
          )}

          {preview.noReconocidos.length > 0 && (
            <Card className="p-5">
              <h2 className="m-0 text-[20px] font-normal" style={serif}>Remitentes no reconocidos</h2>
              <p className="mb-3 mt-1 text-[14px]" style={{ color: C.mutedStrong }}>
                Asígnalos a una persona del padrón o crea una nueva. Se guarda su número/handle para que la próxima vez se reconozcan solos.
              </p>
              <div className="flex flex-col gap-3">
                {preview.noReconocidos.map((u) => (
                  <UnknownRow
                    key={u.key}
                    u={u}
                    personas={personas}
                    choice={choices[u.key] ?? { kind: "pendiente" }}
                    onChange={(c) => setChoices((prev) => ({ ...prev, [u.key]: c }))}
                  />
                ))}
              </div>
            </Card>
          )}

          <Card>
            <div className="px-5 pt-4 pb-2">
              <h2 className="m-0 text-[20px] font-normal" style={serif}>Raciones reconocidas por persona</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-[13px]">
                <thead>
                  <tr style={{ background: C.headBg }}>
                    {["Persona", "Grupo", "Días", "Raciones"].map((h, i) => (
                      <th key={h} className={`px-5 py-2 text-[11px] font-semibold uppercase ${i >= 2 ? "text-right" : "text-left"}`} style={{ color: C.muted, borderBottom: `1px solid ${C.line}` }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.porPersona.map((p) => (
                    <tr key={p.persona_id}>
                      <td className="px-5 py-2 font-semibold" style={{ borderBottom: `1px solid ${C.rowLine}` }}>{p.nombre}</td>
                      <td className="px-5 py-2" style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                        <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: GRUPO_COLORS[p.grupo].bg, color: GRUPO_COLORS[p.grupo].fg }}>{GRUPO_LABEL[p.grupo]}</span>
                      </td>
                      <td className="px-5 py-2 text-right" style={{ borderBottom: `1px solid ${C.rowLine}` }}>{p.dias}</td>
                      <td className="px-5 py-2 text-right font-bold" style={{ borderBottom: `1px solid ${C.rowLine}` }}>{p.raciones}</td>
                    </tr>
                  ))}
                  {preview.porPersona.length === 0 && (
                    <tr><td colSpan={4} className="px-5 py-6 text-center" style={{ color: C.muted }}>Nadie reconocido todavía: asigna los remitentes de arriba.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {preview.stats.ignorados > 0 && (
            <Card className="p-5">
              <details>
                <summary className="cursor-pointer text-[14px] font-semibold">
                  Mensajes ignorados ({preview.stats.ignorados}):{" "}
                  <span className="font-normal" style={{ color: C.mutedStrong }}>
                    {Object.entries(preview.ignoradosPorMotivo).map(([k, v]) => `${k} ${v}`).join(" · ")}
                  </span>
                </summary>
                <div className="mt-3 flex flex-col gap-1 text-[13px]">
                  {preview.ignoradosEjemplos.map((i, k) => (
                    <div key={k} style={{ color: C.mutedStrong }}>
                      <span style={mono}>{ddmm(i.date)}</span> · <strong>{i.sender}</strong>: “{i.text}” <span style={{ color: C.faint }}>({i.reason})</span>
                    </div>
                  ))}
                </div>
              </details>
            </Card>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3">
            {pendientes > 0 && <span className="text-[14px]" style={{ color: C.warn }}>Faltan {pendientes} remitente(s) por decidir.</span>}
            <button type="button" className={btnPrimary} onClick={confirmar} disabled={saving || pendientes > 0}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar carga de {periodoLabel(periodo)}
            </button>
          </div>
        </>
      )}
    </PageShell>
  );
}

function UnknownRow({
  u, personas, choice, onChange,
}: {
  u: NoReconocido; personas: Persona[]; choice: Choice; onChange: (c: Choice) => void;
}) {
  const sorted = useMemo(() => [...personas].filter((p) => p.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")), [personas]);
  const value = choice.kind === "persona" ? choice.persona_id : choice.kind;
  const guessName = u.tipo === "handle" ? u.sender.replace(/^[~@\s]+/, "") : "";

  return (
    <div className="rounded-xl p-3.5" style={{ border: `1px solid ${choice.kind === "pendiente" ? C.warn : C.cardBorder}`, background: "#FFFFFF" }}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold" style={mono}>{u.sender}</div>
          <div className="text-[12px]" style={{ color: C.muted }}>{u.raciones} ración(es) en {u.pedidos} pedido(s)</div>
          <ul className="m-0 mt-1 list-none p-0 text-[12px]" style={{ color: C.mutedStrong }}>
            {u.ejemplos.map((e, i) => <li key={i}><span style={mono}>{ddmm(e.fecha)}</span> “{e.text}”</li>)}
          </ul>
        </div>
        <select
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "pendiente" || v === "omitir") onChange({ kind: v });
            else if (v === "nueva") onChange({ kind: "nueva", nombre: guessName, grupo: "externo", dni: "" });
            else onChange({ kind: "persona", persona_id: v });
          }}
          className="h-[38px] min-w-[240px] rounded-[10px] border bg-white px-2 text-[13px]"
          style={{ borderColor: C.inputBorder }}
        >
          <option value="pendiente">— Elegir —</option>
          <option value="nueva">+ Crear persona nueva</option>
          <option value="omitir">No asignar (omitir)</option>
          <optgroup label="Asignar a…">
            {sorted.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {GRUPO_LABEL[p.grupo]}</option>)}
          </optgroup>
        </select>
      </div>
      {choice.kind === "nueva" && (
        <div className="mt-3 grid gap-2 rounded-lg p-3 sm:grid-cols-[1fr_160px_140px]" style={{ background: C.headBg }}>
          <label className="flex flex-col gap-1"><span className={labelCls}><UserPlus className="mr-1 inline h-3 w-3" />Nombre</span>
            <input className={inputCls} value={choice.nombre} onChange={(e) => onChange({ ...choice, nombre: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className={labelCls}>Grupo</span>
            <select className={inputCls} value={choice.grupo} onChange={(e) => onChange({ ...choice, grupo: e.target.value as Grupo })}>
              {GRUPOS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select></label>
          <label className="flex flex-col gap-1"><span className={labelCls}>DNI (opcional)</span>
            <input className={inputCls} inputMode="numeric" value={choice.dni} onChange={(e) => onChange({ ...choice, dni: e.target.value })} /></label>
        </div>
      )}
    </div>
  );
}

/** Admin only: "Solo lectura" sees a notice instead (the API refuses too). */
export default function GrundfosCargarTxtPage() {
  return (
    <AdminOnly>
      <GrundfosCargarTxtPageContent />
    </AdminOnly>
  );
}
