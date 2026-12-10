"use client";

import React, { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { C } from "@/lib/design-tokens";
import { GRUPOS, type Grupo, type IdTipo, type Persona } from "@/lib/grundfos/core";
import { Modal, api, btnGhost, btnPrimary, inputCls, labelCls } from "./ui";

interface Draft {
  nombre: string;
  dni: string;
  grupo: Grupo;
  cargo: string;
  activo: boolean;
  identificadores: { tipo: IdTipo; valor: string }[];
}

/** Create / edit a person of the GRUNDFOS roster, with their WhatsApp identifiers. */
export function PersonaDialog({
  persona,
  onClose,
  onSaved,
}: {
  persona: Persona | null; // null = new
  onClose: () => void;
  onSaved: (p: Persona) => void;
}) {
  const [d, setD] = useState<Draft>(() => ({
    nombre: persona?.nombre ?? "",
    dni: persona?.dni ?? "",
    grupo: persona?.grupo ?? "gpe",
    cargo: persona?.cargo ?? "",
    activo: persona?.activo ?? true,
    identificadores: persona?.identificadores.map((i) => ({ tipo: i.tipo, valor: i.valor })) ?? [{ tipo: "telefono", valor: "" }],
  }));
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  async function save() {
    if (!d.nombre.trim()) { toast.error("El nombre es obligatorio"); return; }
    setSaving(true);
    try {
      const body = JSON.stringify({ ...d, identificadores: d.identificadores.filter((i) => i.valor.trim()) });
      const saved = persona
        ? await api<Persona>(`/api/grundfos/personas/${persona.id}`, { method: "PATCH", body })
        : await api<Persona>("/api/grundfos/personas", { method: "POST", body });
      toast.success(persona ? "Persona actualizada" : "Persona creada");
      onSaved(saved);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={persona ? "Editar persona" : "Nueva persona"} onClose={onClose}>
      <label className="flex flex-col gap-1.5">
        <span className={labelCls}>Nombre</span>
        <input className={inputCls} value={d.nombre} onChange={(e) => set("nombre", e.target.value)} autoFocus />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className={labelCls}>Grupo</span>
        <div className="flex flex-wrap gap-2">
          {GRUPOS.map((g) => (
            <button
              key={g.value}
              type="button"
              onClick={() => set("grupo", g.value)}
              className="rounded-[10px] px-3 py-1.5 text-left text-[13px]"
              style={{
                border: `1.5px solid ${d.grupo === g.value ? C.accent : C.inputBorder}`,
                background: d.grupo === g.value ? C.selectedHead : "#FFFFFF",
              }}
            >
              <span className="block font-semibold">{g.label}</span>
              <span className="block text-[11px]" style={{ color: C.muted }}>{g.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>DNI {d.grupo === "gpe" ? "" : "(opcional)"}</span>
          <input className={inputCls} inputMode="numeric" value={d.dni} onChange={(e) => set("dni", e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>Cargo / info (opcional)</span>
          <input className={inputCls} value={d.cargo} onChange={(e) => set("cargo", e.target.value)} placeholder={d.grupo === "lider" ? "Ej. Jefe de planta" : ""} />
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={labelCls}>Identificadores de WhatsApp</span>
        <p className="m-0 text-[12px]" style={{ color: C.muted }}>
          El número o el nombre/handle con que la persona escribe en el chat. Puede tener varios.
        </p>
        {d.identificadores.map((it, i) => (
          <div key={i} className="flex gap-2">
            <select
              value={it.tipo}
              onChange={(e) => set("identificadores", d.identificadores.map((x, j) => (j === i ? { ...x, tipo: e.target.value as IdTipo } : x)))}
              className="h-[38px] rounded-[10px] border border-[#E2D3C5] bg-white px-2 text-[13px]"
            >
              <option value="telefono">Teléfono</option>
              <option value="handle">Nombre / handle</option>
            </select>
            <input
              className={inputCls}
              value={it.valor}
              placeholder={it.tipo === "telefono" ? "+51 987 654 321" : "~ Nombre en WhatsApp"}
              onChange={(e) => set("identificadores", d.identificadores.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))}
            />
            <button
              type="button"
              onClick={() => set("identificadores", d.identificadores.filter((_, j) => j !== i))}
              className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] hover:bg-[#F4ECE4]"
              style={{ color: C.muted }}
              aria-label="Quitar"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => set("identificadores", [...d.identificadores, { tipo: "telefono", valor: "" }])}
          className="inline-flex w-fit items-center gap-1.5 text-[13px] font-semibold"
          style={{ color: C.accent }}
        >
          <Plus className="h-4 w-4" /> Agregar identificador
        </button>
      </div>

      <label className="flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={d.activo} onChange={(e) => set("activo", e.target.checked)} />
        Activo
      </label>

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className={btnGhost} onClick={onClose}>Cancelar</button>
        <button type="button" className={btnPrimary} onClick={save} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Guardar
        </button>
      </div>
    </Modal>
  );
}
