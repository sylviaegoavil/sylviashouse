"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { C } from "@/lib/design-tokens";
import { periodoRangeLabel, shiftPeriodo } from "@/lib/grundfos/core";
import { useAuth } from "@/components/AuthProvider";
import { Modal, api, btnGhost, inputCls } from "@/components/grundfos/ui";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const YEARS = Array.from({ length: 12 }, (_, i) => 2024 + i); // same range as ILM

type Counts = { txt: number; manual: number; productos: number };

/**
 * Settlement period navigator, like ILM's month pill: ‹ Noviembre 2026 ›,
 * refresh, and "Borrar mes" (super admin only) with a typed confirmation.
 * Period "2026-11" = 16/10 – 15/11.
 */
export function PeriodNav({
  periodo, onChange, onRefresh, onDeleted,
}: {
  periodo: string;
  onChange: (p: string) => void;
  /** Without it, only the ‹ month year › pill is shown (no refresh / Borrar mes). */
  onRefresh?: () => Promise<unknown> | void;
  onDeleted?: () => void;
}) {
  const { profile } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";
  const [refreshing, setRefreshing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  const [y, m] = periodo.split("-").map(Number);
  const years = YEARS.includes(y) ? YEARS : [...YEARS, y].sort();
  const control: React.CSSProperties = { border: `1px solid ${C.controlBorder}`, background: C.cardBg };
  const select: React.CSSProperties = { color: C.ink, background: "transparent" };
  const set = (yy: number, mm: number) => onChange(`${yy}-${String(mm).padStart(2, "0")}`);

  return (
    <>
      <div className="flex h-10 items-center rounded-xl" style={control} title={`Periodo ${periodoRangeLabel(periodo)}`}>
        <button type="button" onClick={() => onChange(shiftPeriodo(periodo, -1))} title="Periodo anterior" aria-label="Periodo anterior"
          className="flex h-[38px] w-[38px] items-center justify-center" style={{ color: C.mutedStrong }}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <select value={m} onChange={(e) => set(y, Number(e.target.value))} aria-label="Mes"
          className="cursor-pointer appearance-none text-right text-sm font-semibold outline-none" style={select}>
          {MESES.map((name, i) => <option key={i + 1} value={i + 1}>{name}</option>)}
        </select>
        <select value={y} onChange={(e) => set(Number(e.target.value), m)} aria-label="Año"
          className="ml-1.5 cursor-pointer appearance-none text-sm font-semibold outline-none" style={select}>
          {years.map((yy) => <option key={yy} value={yy}>{yy}</option>)}
        </select>
        <button type="button" onClick={() => onChange(shiftPeriodo(periodo, 1))} title="Periodo siguiente" aria-label="Periodo siguiente"
          className="flex h-[38px] w-[38px] items-center justify-center" style={{ color: C.mutedStrong }}>
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
      {onRefresh && (
      <button
        type="button"
        title="Actualizar datos"
        aria-label="Actualizar datos"
        disabled={refreshing}
        onClick={async () => { setRefreshing(true); try { await onRefresh(); } finally { setRefreshing(false); } }}
        className="flex h-10 w-10 items-center justify-center rounded-xl disabled:opacity-60"
        style={{ ...control, color: C.mutedStrong }}
      >
        <RefreshCw className={`h-[18px] w-[18px] ${refreshing ? "animate-spin" : ""}`} />
      </button>
      )}
      {onRefresh && isSuperAdmin && (
        <button
          type="button"
          onClick={() => setShowDelete(true)}
          disabled={deleting}
          className="flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-semibold hover:bg-[#FCE9DF]"
          style={{ ...control, color: C.orderFg }}
        >
          <Trash2 className="h-4 w-4" /> Borrar mes
        </button>
      )}
      {showDelete && (
        <DeletePeriodModal
          periodo={periodo}
          onClose={() => setShowDelete(false)}
          busy={deleting}
          setBusy={setDeleting}
          onDeleted={() => { setShowDelete(false); onDeleted?.(); }}
        />
      )}
    </>
  );
}

function DeletePeriodModal({
  periodo, onClose, busy, setBusy, onDeleted,
}: {
  periodo: string; onClose: () => void; busy: boolean; setBusy: (b: boolean) => void; onDeleted: () => void;
}) {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"txt" | "all">("txt");
  const [confirm, setConfirm] = useState("");
  const [y, m] = periodo.split("-").map(Number);
  const label = `${MESES[m - 1]} ${y}`;

  useEffect(() => {
    api<Counts>(`/api/grundfos/periodo?periodo=${periodo}`).then(setCounts).catch((e) => setError((e as Error).message));
  }, [periodo]);

  async function remove() {
    setBusy(true);
    try {
      const res = await api<{ raciones: number; productos: number }>("/api/grundfos/periodo", {
        method: "DELETE",
        body: JSON.stringify({ periodo, mode }),
      });
      toast.success(mode === "txt"
        ? `Se eliminaron ${res.raciones} raciones del TXT de ${label}`
        : `Se eliminaron ${res.raciones} raciones y ${res.productos} productos manuales de ${label}`);
      onDeleted();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  const option = (value: "txt" | "all", title: string, hint: string) => (
    <label className="flex cursor-pointer gap-2 rounded-xl p-3 text-[14px]"
      style={{ border: `1px solid ${mode === value ? "#F0B7A6" : C.inputBorder}`, background: mode === value ? "#FDF1EC" : "#FFFFFF" }}>
      <input type="radio" name="grundfos-delete-mode" checked={mode === value} onChange={() => setMode(value)} className="mt-1" />
      <span><strong>{title}</strong><span className="block text-[12px]" style={{ color: C.muted }}>{hint}</span></span>
    </label>
  );

  return (
    <Modal title="Borrar mes" onClose={busy ? () => {} : onClose} width={480}>
      <p className="m-0 text-[14px]">GRUNDFOS — <strong>{label}</strong> ({periodoRangeLabel(periodo)})</p>
      {error ? (
        <p className="m-0 text-[14px]" style={{ color: C.orderFg }}>{error}</p>
      ) : !counts ? (
        <p className="m-0 flex items-center gap-2 text-[14px]" style={{ color: C.muted }}><Loader2 className="h-4 w-4 animate-spin" /> Calculando registros…</p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            {option("txt", "Borrar solo lo del TXT (WhatsApp)", "Raciones que vinieron del TXT. Conserva lo editado a mano y los productos manuales.")}
            {option("all", "Borrar todo el mes", "Todas las raciones (TXT y manuales) y los productos manuales del periodo.")}
          </div>
          {mode === "txt" ? (
            <p className="m-0 text-[14px]" style={{ color: C.mutedStrong }}>
              Se borrarán <strong>{counts.txt} raciones del TXT</strong>. Se conservarán {counts.manual} raciones editadas a mano y {counts.productos} productos manuales.
            </p>
          ) : (
            <p className="m-0 text-[14px]" style={{ color: C.orderFg }}>
              Se borrarán <strong>{counts.txt + counts.manual} raciones</strong> ({counts.txt} del TXT + {counts.manual} manuales) y <strong>{counts.productos} productos manuales</strong>. No se conserva nada del periodo.
            </p>
          )}
          <p className="m-0 text-[12px]" style={{ color: C.muted }}>Esta acción no se puede deshacer. El padrón (personas) no se borra.</p>
        </>
      )}
      <label className="flex flex-col gap-1 text-[12px]" style={{ color: C.muted }}>
        <span>Escribe <strong className="font-mono" style={{ color: C.orderFg }}>BORRAR</strong> para confirmar</span>
        <input className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="BORRAR" autoFocus />
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={remove} disabled={confirm !== "BORRAR" || busy || !counts}
          className="inline-flex h-[38px] items-center justify-center gap-2 rounded-[10px] bg-[#B42318] px-4 text-[14px] font-semibold text-white hover:bg-[#912018] disabled:opacity-50">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy ? "Borrando…" : mode === "txt" ? "Borrar lo del TXT" : "Borrar todo el mes"}
        </button>
        <button type="button" className={btnGhost} onClick={onClose} disabled={busy}>Cancelar</button>
      </div>
    </Modal>
  );
}
