"use client";

import React, { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { C } from "@/lib/design-tokens";
import { type Producto, CANASTA_DEFAULT, money, round2 } from "@/lib/grundfos/core";
import { api, btnGhost, inputCls, labelCls } from "@/components/grundfos/ui";

/**
 * CRUD of GRUNDFOS's manual products of a period (e.g. "Canasta de frutas", 4 × S/30),
 * on grundfos_productos. Used both in the grilla's summary and in the
 * "Productos manuales" screen, so both edit the same rows. Not shared with ILM.
 */
export function ProductosEditor({
  periodo, productos, onChanged,
}: {
  periodo: string;
  productos: Producto[];
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ nombre: CANASTA_DEFAULT.nombre, cantidad: "1", costo: String(CANASTA_DEFAULT.costo_unitario) });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const cantidad = Number(form.cantidad.replace(",", "."));
    const costo = Number(form.costo.replace(",", "."));
    if (!form.nombre.trim()) { toast.error("Escribe el nombre del producto"); return; }
    if (!Number.isFinite(cantidad) || cantidad <= 0) { toast.error("Cantidad inválida"); return; }
    if (!Number.isFinite(costo) || costo < 0) { toast.error("Costo inválido"); return; }
    setBusy(true);
    try {
      await api("/api/grundfos/productos", {
        method: "POST",
        body: JSON.stringify({ periodo, nombre: form.nombre.trim(), cantidad, costo_unitario: costo }),
      });
      setForm({ nombre: CANASTA_DEFAULT.nombre, cantidad: "1", costo: String(CANASTA_DEFAULT.costo_unitario) });
      onChanged();
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }

  async function update(p: Producto, patch: Partial<Producto>) {
    const next = { ...p, ...patch };
    if (next.nombre === p.nombre && Number(next.cantidad) === Number(p.cantidad) && Number(next.costo_unitario) === Number(p.costo_unitario)) return;
    if (!Number.isFinite(Number(next.cantidad)) || Number(next.cantidad) < 0 || !Number.isFinite(Number(next.costo_unitario)) || Number(next.costo_unitario) < 0) {
      toast.error("Valor inválido");
      onChanged();
      return;
    }
    try {
      await api(`/api/grundfos/productos/${p.id}`, { method: "PATCH", body: JSON.stringify({ nombre: next.nombre, cantidad: next.cantidad, costo_unitario: next.costo_unitario }) });
      onChanged();
    } catch (err) { toast.error((err as Error).message); }
  }

  async function remove(p: Producto) {
    if (!confirm(`¿Quitar "${p.nombre}" del periodo?`)) return;
    try { await api(`/api/grundfos/productos/${p.id}`, { method: "DELETE" }); onChanged(); }
    catch (err) { toast.error((err as Error).message); }
  }

  const num = (s: string) => Number(s.replace(",", "."));
  const cols = "grid grid-cols-[1fr_64px_86px_90px_32px] items-center gap-2";

  return (
    <div className="flex flex-col gap-2">
      {productos.length > 0 && (
        <>
          <div className={`${cols} text-[11px] font-semibold uppercase`} style={{ color: C.muted }}>
            <span>Producto</span><span className="text-right">Cant.</span><span className="text-right">Costo c/u</span><span className="text-right">Importe</span><span />
          </div>
          {productos.map((p) => (
            // key includes the values so the inputs reset after a reload
            <div key={`${p.id}:${p.nombre}:${p.cantidad}:${p.costo_unitario}`} className={cols}>
              <input className={inputCls} aria-label="Producto" defaultValue={p.nombre}
                onBlur={(e) => update(p, { nombre: e.target.value.trim() || p.nombre })} />
              <input className={`${inputCls} text-right`} aria-label="Cantidad" inputMode="decimal" defaultValue={String(p.cantidad)}
                onBlur={(e) => update(p, { cantidad: num(e.target.value) })} />
              <input className={`${inputCls} text-right`} aria-label="Costo unitario" inputMode="decimal" defaultValue={String(p.costo_unitario)}
                onBlur={(e) => update(p, { costo_unitario: num(e.target.value) })} />
              <span className="text-right text-[14px]" style={{ fontVariantNumeric: "tabular-nums" }}>{money(round2(Number(p.cantidad) * Number(p.costo_unitario)))}</span>
              <button type="button" onClick={() => remove(p)} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[#F4ECE4]" style={{ color: C.accent }} aria-label={`Quitar ${p.nombre}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </>
      )}

      <form onSubmit={add} className="mt-1 grid gap-2 rounded-xl p-3 sm:grid-cols-[1fr_80px_100px_auto] sm:items-end" style={{ background: C.headBg }}>
        <label className="flex flex-col gap-1"><span className={labelCls}>Producto</span>
          <input className={inputCls} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></label>
        <label className="flex flex-col gap-1"><span className={labelCls}>Cant.</span>
          <input className={`${inputCls} text-right`} inputMode="decimal" value={form.cantidad} onChange={(e) => setForm({ ...form, cantidad: e.target.value })} /></label>
        <label className="flex flex-col gap-1"><span className={labelCls}>Costo c/u</span>
          <input className={`${inputCls} text-right`} inputMode="decimal" value={form.costo} onChange={(e) => setForm({ ...form, costo: e.target.value })} /></label>
        <button type="submit" className={btnGhost} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Agregar
        </button>
      </form>
      <p className="m-0 text-[12px]" style={{ color: C.muted }}>
        Se suman al subtotal de la liquidación (antes del IGV). Precio sin IGV.
      </p>
    </div>
  );
}
