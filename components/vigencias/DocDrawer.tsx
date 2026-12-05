"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, CalendarClock, CalendarX2, Loader2, Pencil, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  BUCKETS, COMPANIA_SUGERENCIAS, TIPO_SUGERENCIAS, addDays, diffDays, fmtLong, fmtShort, isoDate, parseDate,
  type AlertasConfig, type DocView, type Documento,
} from "@/lib/documentos";
import { DocIcon, inputCls, mono, sectionLabelCls, serif } from "./shared";

export type DrawerState =
  | { kind: "detail"; id: string }
  | { kind: "new" }
  | { kind: "edit"; id: string }
  | null;

async function apiError(res: Response): Promise<string> {
  const body = await res.json().catch(() => null);
  return body?.error ?? `Error ${res.status}`;
}

/** Right-side drawer (design): document detail, or the new / edit form. */
export function DocDrawer({
  state,
  doc,
  cfg,
  today,
  onClose,
  onEdit,
  onSaved,
  onDeleted,
}: {
  state: DrawerState;
  doc: DocView | null;
  cfg: AlertasConfig;
  today: Date;
  onClose: () => void;
  onEdit: (id: string) => void;
  onSaved: (d: Documento) => void;
  onDeleted: (id: string) => void;
}) {
  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, onClose]);

  if (!state) return null;
  return (
    <div onClick={onClose} className="fixed inset-0 z-50 flex justify-end bg-[rgba(43,26,20,0.32)]">
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        className="flex h-full w-full max-w-[480px] flex-col overflow-y-auto bg-[#FFFDFB] shadow-[-20px_0_60px_-20px_rgba(43,26,20,0.4)]"
      >
        {state.kind === "detail" && doc && (
          <Detail doc={doc} cfg={cfg} today={today} onClose={onClose} onEdit={() => onEdit(doc.id)} onSaved={onSaved} onDeleted={onDeleted} />
        )}
        {state.kind === "new" && <DocForm cfg={cfg} today={today} onClose={onClose} onSaved={onSaved} />}
        {state.kind === "edit" && doc && <DocForm doc={doc} cfg={cfg} today={today} onClose={onClose} onSaved={onSaved} />}
      </div>
    </div>
  );
}

function CloseBtn({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" onClick={onClose} title="Cerrar" className="flex h-9 w-9 items-center justify-center rounded-[10px] text-[#6E5A50] hover:bg-[#F4ECE4]">
      <X className="h-[22px] w-[22px]" />
    </button>
  );
}

// ─── Detail ──────────────────────────────────────────────────────────────────

function Detail({
  doc: d, cfg, today, onClose, onEdit, onSaved, onDeleted,
}: {
  doc: DocView;
  cfg: AlertasConfig;
  today: Date;
  onClose: () => void;
  onEdit: () => void;
  onSaved: (d: Documento) => void;
  onDeleted: (id: string) => void;
}) {
  const k = BUCKETS[d.bucket];
  const [renew, setRenew] = useState(isoDate(addDays(d.fin, 365)));
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Alert schedule computed from the thresholds. Nothing is sent yet (Paso B).
  const thresholds = [...cfg.dias_aviso].sort((a, b) => b - a);
  const timeline = thresholds.map((n) => {
    const date = addDays(d.fin, -n);
    return { label: n === 1 ? "1 día antes" : `${n} días antes`, date, when: diffDays(date, today), Icon: CalendarClock };
  });
  timeline.push({ label: "Día de vencimiento", date: d.fin, when: d.days, Icon: CalendarX2 });

  const saveRenewal = async () => {
    if (!renew || parseDate(renew) <= d.fin) {
      toast.error(`La nueva fecha debe ser posterior al ${d.finS}`);
      return;
    }
    setSaving(true);
    const res = await fetch(`/api/documentos/${d.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tipo_documento: d.tipo_documento, asegurado: d.asegurado, dni: d.dni,
        compania_seguro: d.compania_seguro, numero_poliza: d.numero_poliza,
        inicio_vigencia: d.fin_vigencia, fin_vigencia: renew,
      }),
    });
    setSaving(false);
    if (!res.ok) { toast.error(await apiError(res)); return; }
    onSaved(await res.json());
    toast.success(`Renovado hasta el ${fmtLong(parseDate(renew))}`);
  };

  const remove = async () => {
    setDeleting(true);
    const res = await fetch(`/api/documentos/${d.id}`, { method: "DELETE" });
    setDeleting(false);
    if (!res.ok) { toast.error(await apiError(res)); return; }
    onDeleted(d.id);
    toast.success("Documento eliminado");
  };

  return (
    <div className="flex flex-col gap-[22px] px-[26px] pt-[22px] pb-8">
      <div className="flex items-center justify-between">
        <span className="inline-flex h-7 items-center rounded-full px-3 text-[12px] font-bold" style={{ background: k.bg, color: k.fg }}>{k.pill}</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={onEdit} title="Editar" className="flex h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-semibold text-[#4A342B] hover:bg-[#F4ECE4]">
            <Pencil className="h-4 w-4" /> Editar
          </button>
          <CloseBtn onClose={onClose} />
        </div>
      </div>

      <div className="flex items-start gap-3.5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px]" style={{ background: k.bg, color: k.fg }}>
          <DocIcon icon={d.icon} className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <h2 className="m-0 text-[26px] leading-[1.15] font-normal" style={serif}>{d.label}</h2>
          <div className="mt-1 text-[14px] text-[#4A342B]">{d.asegurado}</div>
          <div className="mt-0.5 text-[12px] text-[#8A7366]" style={mono}>DNI {d.dni}</div>
          {d.label !== d.tipo_documento && <div className="mt-0.5 text-[11px] text-[#A8958A]">{d.tipo_documento}</div>}
        </div>
      </div>

      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-[14px] border border-[#EEE3D8] px-4 py-3 text-[13px]">
        <dt className="text-[#8A7366]">Compañía de seguros</dt>
        <dd className="m-0 font-semibold text-[#34201A]">{d.compania_seguro ?? "—"}</dd>
        <dt className="text-[#8A7366]">N° póliza / contrato</dt>
        <dd className="m-0 font-semibold [overflow-wrap:anywhere] text-[#34201A]" style={mono}>{d.numero_poliza ?? "—"}</dd>
      </dl>

      <div className="flex items-center gap-4 rounded-2xl bg-[#FBF6F0] p-[18px]">
        <div className="flex min-w-[96px] flex-col">
          <span className="text-[48px] leading-none" style={{ ...serif, color: d.bucket === "ok" ? "#34201A" : k.fg }}>{d.daysN}</span>
          <span className="mt-1 text-[12px] text-[#8A7366]">{d.daysL}</span>
        </div>
        <div className="flex flex-1 flex-col gap-2 text-[13px]">
          <div className="flex justify-between"><span className="text-[#8A7366]">Inicio</span><strong className="tabular-nums">{d.iniS}</strong></div>
          <div className="flex justify-between"><span className="text-[#8A7366]">Fin</span><strong className="tabular-nums">{d.finS}</strong></div>
          <div className="h-[5px] overflow-hidden rounded-full bg-[#EADDD1]">
            <div className="h-full" style={{ width: `${(d.elapsed * 100).toFixed(1)}%`, background: k.bar }} />
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-2.5">
          <span className={sectionLabelCls}>Avisos por correo</span>
          <Link href="/vigencias/alertas" className="text-[12px] font-semibold">Configurar</Link>
        </div>
        <div className="overflow-hidden rounded-[14px] border border-[#EEE3D8]">
          {timeline.map((t) => (
            <div key={t.label} className="flex items-center gap-3 border-b border-[#F3EAE1] px-3.5 py-2.5 last:border-b-0">
              <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#F4ECE4] text-[#8A7366]">
                <t.Icon className="h-[17px] w-[17px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold">{t.label}</div>
                <div className="text-[12px] text-[#8A7366]">{fmtShort(t.date, today)}</div>
              </div>
              <span className="text-[12px] font-bold text-[#8A7366]">{t.when < 0 ? "Ya pasó" : t.when === 0 ? "Hoy" : "Programado"}</span>
            </div>
          ))}
          {d.days < 0 && cfg.recordatorio_vencido !== "no" && (
            <div className="flex items-center gap-3 px-3.5 py-2.5">
              <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#FCE4DE] text-[#B3261E]">
                <BellRing className="h-[17px] w-[17px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold">Recordatorio {cfg.recordatorio_vencido}</div>
                <div className="text-[12px] text-[#8A7366]">Hasta que se renueve</div>
              </div>
              <span className="text-[12px] font-bold text-[#B3261E]">Activo</span>
            </div>
          )}
        </div>
        <div className="text-[12px] [overflow-wrap:anywhere] text-[#8A7366]">
          {cfg.destinatarios.length ? `Se enviarán a ${cfg.destinatarios.join(", ")}` : "Aún no hay destinatarios configurados"}
          {" · "}el envío automático se activa en la siguiente fase.
        </div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-2xl border border-[#EEE3D8] p-[18px]">
        <div className="text-[15px] font-bold">Registrar renovación</div>
        <label className="flex flex-col gap-1.5 text-[13px] text-[#6E5A50]">
          Nueva fecha de fin
          <input type="date" value={renew} onChange={(e) => setRenew(e.target.value)} className={inputCls} />
        </label>
        <button
          type="button"
          onClick={saveRenewal}
          disabled={saving}
          className="flex h-[42px] items-center justify-center gap-2 rounded-xl bg-[#C24E33] text-[14px] font-semibold text-white hover:bg-[#A9412A] disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <RefreshCw className="h-[18px] w-[18px]" />}
          Guardar renovación
        </button>
        <div className="text-[12px] text-[#8A7366]">El inicio pasa a ser {d.finS} y los avisos se recalculan solos.</div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-[#F3EAE1] pt-4">
        {confirmDelete ? (
          <>
            <span className="text-[13px] text-[#6E5A50]">¿Eliminar este documento?</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmDelete(false)} className="h-9 rounded-[10px] border border-[#E2D3C5] bg-[#FFFDFB] px-3 text-[13px] font-semibold">Cancelar</button>
              <button type="button" onClick={remove} disabled={deleting} className="flex h-9 items-center gap-1.5 rounded-[10px] bg-[#B3261E] px-3 text-[13px] font-semibold text-white disabled:opacity-60">
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />} Eliminar
              </button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} className="flex items-center gap-1.5 text-[13px] font-semibold text-[#B3261E] hover:underline">
            <Trash2 className="h-4 w-4" /> Eliminar documento
          </button>
        )}
      </div>
    </div>
  );
}

// ─── New / edit form ─────────────────────────────────────────────────────────

function DocForm({
  doc, cfg, today, onClose, onSaved,
}: {
  doc?: DocView;
  cfg: AlertasConfig;
  today: Date;
  onClose: () => void;
  onSaved: (d: Documento) => void;
}) {
  const [f, setF] = useState({
    tipo_documento: doc?.tipo_documento ?? "",
    asegurado: doc?.asegurado ?? "",
    dni: doc?.dni ?? "",
    compania_seguro: doc?.compania_seguro ?? "",
    numero_poliza: doc?.numero_poliza ?? "",
    inicio_vigencia: doc?.inicio_vigencia ?? isoDate(today),
    fin_vigencia: doc?.fin_vigencia ?? isoDate(addDays(today, 365)),
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const summary = (() => {
    if (!f.fin_vigencia) return "";
    const fin = parseDate(f.fin_vigencia);
    if (isNaN(fin.getTime())) return "";
    const days = diffDays(fin, today);
    if (days < 0) return "Esta fecha ya pasó: quedará como vencido.";
    if (days === 0) return "Vence hoy.";
    const first = [...cfg.dias_aviso].sort((a, b) => b - a).find((n) => addDays(fin, -n) > today);
    return `Vence en ${days} ${days === 1 ? "día" : "días"} · primer aviso el ${fmtShort(first !== undefined ? addDays(fin, -first) : fin, today)}`;
  })();

  const save = async () => {
    setSaving(true);
    const res = await fetch(doc ? `/api/documentos/${doc.id}` : "/api/documentos", {
      method: doc ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(f),
    });
    setSaving(false);
    if (!res.ok) { toast.error(await apiError(res)); return; }
    onSaved(await res.json());
    toast.success(doc ? "Documento actualizado" : "Documento registrado");
  };

  const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-[#4A342B]";
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); save(); }}
      className="flex flex-col gap-[18px] px-[26px] pt-[22px] pb-8"
    >
      <div className="flex items-center justify-between">
        <h2 className="m-0 text-[26px] font-normal" style={serif}>{doc ? "Editar documento" : "Nuevo documento"}</h2>
        <CloseBtn onClose={onClose} />
      </div>
      <label className={label}>
        Tipo de documento
        <input list="doc-tipos" value={f.tipo_documento} onChange={set("tipo_documento")} placeholder="SCTR SALUD" required className={inputCls} />
        <datalist id="doc-tipos">{TIPO_SUGERENCIAS.map((t) => <option key={t} value={t} />)}</datalist>
      </label>
      <label className={label}>
        Titular
        <input value={f.asegurado} onChange={set("asegurado")} placeholder="Nombre completo" required className={inputCls} />
      </label>
      <label className={label}>
        DNI / C.E.
        <input value={f.dni} onChange={set("dni")} placeholder="06251489" required className={inputCls} style={mono} />
      </label>
      <label className={label}>
        <span>Compañía de seguros <span className="font-normal text-[#8A7366]">(opcional)</span></span>
        <input list="doc-companias" value={f.compania_seguro} onChange={set("compania_seguro")} placeholder="LA POSITIVA" className={inputCls} />
        <datalist id="doc-companias">{COMPANIA_SUGERENCIAS.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      <label className={label}>
        <span>N° póliza / N° contrato <span className="font-normal text-[#8A7366]">(opcional; también placa)</span></span>
        <input value={f.numero_poliza} onChange={set("numero_poliza")} placeholder="9314816 / 9326019" className={inputCls} style={mono} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          Inicio de vigencia
          <input type="date" value={f.inicio_vigencia} onChange={set("inicio_vigencia")} className={`${inputCls} min-w-0 px-2.5`} />
        </label>
        <label className={label}>
          Fin de vigencia
          <input type="date" value={f.fin_vigencia} onChange={set("fin_vigencia")} required className={`${inputCls} min-w-0 px-2.5`} />
        </label>
      </div>
      {summary && <div className="rounded-xl bg-[#FBF6F0] px-3.5 py-3 text-[13px] text-[#6E5A50]">{summary}</div>}
      <div className="flex justify-end gap-2.5">
        <button type="button" onClick={onClose} className="h-[42px] rounded-xl border border-[#E2D3C5] bg-[#FFFDFB] px-[18px] text-[14px] font-semibold text-[#34201A]">Cancelar</button>
        <button type="submit" disabled={saving} className="flex h-[42px] items-center gap-2 rounded-xl bg-[#C24E33] px-[18px] text-[14px] font-semibold text-white hover:bg-[#A9412A] disabled:opacity-60">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {doc ? "Guardar cambios" : "Guardar documento"}
        </button>
      </div>
    </form>
  );
}
