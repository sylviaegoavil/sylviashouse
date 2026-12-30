"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Check, Pencil, Search, Trash2, X } from "lucide-react";
import { adicionalesAbiertos, splitAdicionalNotes } from "@/lib/adicional-notes";
import type { Worker, Order, Group } from "@/lib/types";
import { C, FONT } from "@/lib/design-tokens";
import { buildAdicionalTooltipText, buildOrderTooltipText, isSpecialOrder } from "@/lib/order-tooltip";

export interface ManualProductRow {
  productName: string;
  dailyEntries: Record<string, Array<{ qty: number; notes: string | null }>>; // day -> list of records
}

interface AttendanceGridProps {
  group: Group;
  workers: Worker[];
  orders: Order[];
  adicionales: Record<string, number>;
  manualProducts?: ManualProductRow[];
  month: string; // "YYYY-MM"
  noOrderDays?: Set<number>;       // day numbers (1-31) marked as no-order
  canMarkNoOrder?: boolean;        // show toggle buttons (admin only)
  onToggleNoOrderDay?: (day: number) => void;
  isSuperAdmin?: boolean;
  onDeleteDay?: (day: number, count: number, dateStr: string) => void;
  onDeleteOrder?: (orderId: string, workerName: string, dateStr: string) => void;
  /** Adds / edits the comment of an adicional (admins). Resolves to false on error. */
  onSaveAdicionalComment?: (orderId: string, comment: string) => Promise<boolean>;
}

const DAY_NAMES_SHORT = ["D", "L", "M", "Mi", "J", "V", "S"];

// ─── Cell tooltip ────────────────────────────────────────────────────────────

// Tooltip text lives in lib/order-tooltip.ts (shared with the Excel cell notes).
const isSpecial = (o: Order) => isSpecialOrder(o);
const buildTooltipText = (cellOrders: Order[]) => buildOrderTooltipText(cellOrders);

function CellTooltip({
  content,
  children,
}: {
  content: string;
  children: React.ReactNode;
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  return (
    <span
      onMouseEnter={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setPos({ top: r.top, left: r.left + r.width / 2 });
      }}
      onMouseLeave={() => setPos(null)}
      className="cursor-default"
    >
      {children}
      {pos && (
        <div
          style={{
            position: "fixed",
            top: pos.top - 8,
            left: pos.left,
            transform: "translateX(-50%) translateY(-100%)",
            background: C.dark,
            color: C.cream,
          }}
          className="z-50 rounded-lg px-2.5 py-1.5 text-xs font-medium shadow-lg pointer-events-none whitespace-pre-line max-w-[240px] leading-relaxed text-left"
        >
          {content}
        </div>
      )}
    </span>
  );
}

// ─── Adicional comment (day detail panel) ────────────────────────────────────

function AdicionalComment({
  order,
  onSave,
}: {
  order: Order;
  onSave?: (orderId: string, comment: string) => Promise<boolean>;
}) {
  const { txt, comment } = splitAdicionalNotes(order.notes, order.source);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!onSave) return;
    setSaving(true);
    const ok = await onSave(order.id, draft.trim());
    setSaving(false);
    if (ok) setEditing(false);
  }

  return (
    <div className="flex flex-col gap-1">
      {txt && <span>{txt}</span>}
      {editing ? (
        <div className="flex items-center gap-1.5">
          <input
            autoFocus
            value={draft}
            maxLength={300}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") { setDraft(comment); setEditing(false); }
            }}
            placeholder="Comentario del adicional"
            aria-label="Comentario del adicional"
            className="h-8 min-w-[220px] flex-1 rounded-md px-2 text-sm outline-none"
            style={{ border: `1px solid ${C.inputBorder}`, color: C.ink, background: "#FFFFFF" }}
          />
          <button
            onClick={save}
            disabled={saving}
            title="Guardar comentario"
            className="flex h-8 w-8 items-center justify-center rounded-md"
            style={{ color: C.ok }}
          >
            <Check className="h-4 w-4" />
          </button>
          <button
            onClick={() => { setDraft(comment); setEditing(false); }}
            disabled={saving}
            title="Cancelar"
            className="flex h-8 w-8 items-center justify-center rounded-md"
            style={{ color: C.muted }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <span className="flex items-center gap-1.5">
          {comment ? (
            <span style={{ color: C.plum }}>Comentario: {comment}</span>
          ) : null}
          {onSave && (
            <button
              onClick={() => { setDraft(comment); setEditing(true); }}
              className="flex items-center gap-1 text-xs font-semibold"
              style={{ color: C.accent }}
            >
              <Pencil className="h-3 w-3" />
              {comment ? "Editar" : "Agregar comentario"}
            </button>
          )}
        </span>
      )}
    </div>
  );
}

// ─── Visual helpers ──────────────────────────────────────────────────────────

/** Badge style for a worker cell: pedido / doble / especial (design legend). */
function cellBadgeStyle(count: number, hasSpecial: boolean): React.CSSProperties {
  const base: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 20,
    height: 20,
    maxWidth: "calc(100% - 2px)",
    borderRadius: 5,
    fontSize: 11,
    fontWeight: 700,
    fontVariantNumeric: "tabular-nums",
    verticalAlign: "middle",
  };
  if (hasSpecial) {
    return { ...base, background: "#FFFFFF", color: C.special, boxShadow: `inset 0 0 0 1.5px ${C.special}` };
  }
  if (count >= 2) return { ...base, background: C.doubleBg, color: "#FFFFFF" };
  return { ...base, background: C.orderBg, color: C.orderFg };
}

function LegendItem({ swatch, label }: { swatch: React.CSSProperties; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        style={{
          width: 20,
          height: 20,
          borderRadius: 6,
          fontSize: 11,
          fontWeight: 700,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          ...swatch,
        }}
      >
        {swatch.color ? (label === "Doble" ? "2" : "1") : ""}
      </span>
      {label}
    </span>
  );
}

function StatCard({ label, value, color, hint }: { label: string; value: string; color: string; hint?: string }) {
  return (
    <div
      className="rounded-2xl px-[18px] py-3.5"
      style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}` }}
    >
      <div className="text-xs" style={{ color: C.muted }}>{label}</div>
      <div
        className="mt-1 text-2xl font-bold"
        style={{ color, fontVariantNumeric: "tabular-nums" }}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 text-[11px]" style={{ color: C.muted }}>{hint}</div>}
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────

export function AttendanceGrid({
  group,
  workers,
  orders,
  adicionales,
  manualProducts = [],
  month,
  noOrderDays,
  canMarkNoOrder = false,
  onToggleNoOrderDay,
  isSuperAdmin = false,
  onDeleteDay,
  onDeleteOrder,
  onSaveAdicionalComment,
}: AttendanceGridProps) {
  const [year, monthNum] = month.split("-").map(Number);
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  // Adicional comments are editable from ADICIONALES_DESDE on (billed months stay as they are).
  const monthOpen = adicionalesAbiertos(`${month}-01`);
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const [search, setSearch] = useState("");
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  // Reset day if month changes and day is out of range
  useEffect(() => {
    if (selectedDay && selectedDay > daysInMonth) setSelectedDay(null);
  }, [daysInMonth, selectedDay]);

  // Workers with at least 1 order this month
  const workersWithOrders = useMemo(
    () => workers.filter((w) => orders.some((o) => o.worker_id === w.id && !o.is_additional)),
    [workers, orders]
  );

  // Filter by search query
  const activeWorkers = useMemo(() => {
    // Comma-separated terms are OR-ed; empty terms ("CAMAYO,") are ignored
    const terms = search
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (terms.length === 0) return workersWithOrders;
    return workersWithOrders.filter((w) => {
      const name = w.full_name.toLowerCase();
      return terms.some((q) => name.includes(q) || w.doc_number.includes(q));
    });
  }, [workersWithOrders, search]);

  // Orders for selected day (for detail panel)
  const dayDetailOrders = useMemo(() => {
    if (!selectedDay) return [];
    const dayStr = `${year}-${String(monthNum).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`;
    return orders
      .filter((o) => o.order_date === dayStr)
      .map((o) => {
        const w = o.worker_id ? workers.find((wk) => wk.id === o.worker_id) : null;
        return { ...o, workerName: w?.full_name ?? "ADICIONAL", docNumber: w?.doc_number ?? "—" };
      });
  }, [orders, selectedDay, year, monthNum, workers]);

  // Build lookup: workerId -> { dateKey -> Order[] }
  // Orders with is_additional=true (or null worker_id) are excluded — they go into adicPerDay.
  const orderMap = useMemo(() => {
    const map = new Map<string, Map<string, Order[]>>();
    for (const order of orders) {
      if (order.is_additional || !order.worker_id) continue;
      if (!map.has(order.worker_id)) {
        map.set(order.worker_id, new Map());
      }
      const dayMap = map.get(order.worker_id)!;
      const day = parseInt(order.order_date.split("-")[2], 10);
      const dateKey = String(day);
      const existing = dayMap.get(dateKey) ?? [];
      existing.push(order);
      dayMap.set(dateKey, existing);
    }
    return map;
  }, [orders]);

  // Day-of-week for each day
  const dayOfWeek = useMemo(
    () =>
      days.map((d) => {
        const date = new Date(year, monthNum - 1, d);
        return date.getDay(); // 0=Sun, 6=Sat
      }),
    [days, year, monthNum]
  );

  // Total per day (column totals)
  const dayTotals = useMemo(() => {
    const totals: number[] = new Array(daysInMonth).fill(0);
    for (const [, dayMap] of orderMap) {
      for (const [dayStr, dayOrders] of dayMap) {
        const idx = parseInt(dayStr, 10) - 1;
        if (idx >= 0 && idx < daysInMonth) {
          totals[idx] += dayOrders.length;
        }
      }
    }
    return totals;
  }, [orderMap, daysInMonth]);

  // Adicionales per day: WhatsApp-parsed counts + manual is_additional orders
  const { adicPerDay, adicWaPerDay, adicManualByDay } = useMemo(() => {
    const totals: number[] = new Array(daysInMonth).fill(0);
    const waTotals: number[] = new Array(daysInMonth).fill(0);
    const manualByDay: Map<number, Order[]> = new Map();

    for (const [dateStr, count] of Object.entries(adicionales)) {
      const parts = dateStr.split("-");
      if (parseInt(parts[0], 10) === year && parseInt(parts[1], 10) === monthNum) {
        const day = parseInt(parts[2], 10);
        if (day >= 1 && day <= daysInMonth) {
          totals[day - 1] += count;
          waTotals[day - 1] += count;
        }
      }
    }
    for (const order of orders) {
      if (!order.is_additional) continue;
      const parts = order.order_date.split("-");
      if (parseInt(parts[0], 10) === year && parseInt(parts[1], 10) === monthNum) {
        const day = parseInt(parts[2], 10);
        if (day >= 1 && day <= daysInMonth) {
          totals[day - 1] += 1;
          const existing = manualByDay.get(day) ?? [];
          existing.push(order);
          manualByDay.set(day, existing);
        }
      }
    }
    return { adicPerDay: totals, adicWaPerDay: waTotals, adicManualByDay: manualByDay };
  }, [adicionales, orders, year, monthNum, daysInMonth]);

  const showNNRow =
    group.name.includes("APT") ||
    group.name.includes("PRODUCCION") ||
    group.name.includes("PRODUCCIÓN");

  // ── Summary cards (read-only derivations of the data above) ──
  const grandTotal =
    dayTotals.reduce((a, b) => a + b, 0) + adicPerDay.reduce((a, b) => a + b, 0);
  // A day is RESOLVED when it has at least one order (adicionales included) or is
  // marked "sin pedidos" (Sundays / non-working days count once they are marked).
  const loadedDays = days.filter(
    (d, i) => dayTotals[i] + (adicPerDay[i] || 0) > 0 || (noOrderDays?.has(d) ?? false)
  ).length;
  const pendingDays = daysInMonth - loadedDays;
  const specialCount = orders.filter((o) => !o.is_additional && o.worker_id && isSpecial(o)).length;

  // ── Shared cell styles ──
  const colBg = (d: number, i: number) =>
    selectedDay === d ? C.selectedCol : dayOfWeek[i] === 0 ? C.sundayCol : undefined;
  const nameCellStyle: React.CSSProperties = {
    background: C.cardBg,
    borderBottom: `1px solid ${C.rowLine}`,
    borderRight: `1px solid ${C.line}`,
  };
  const bodyCellBorder: React.CSSProperties = { borderBottom: `1px solid ${C.rowLine}` };
  const totalCellStyle: React.CSSProperties = {
    borderBottom: `1px solid ${C.rowLine}`,
    borderLeft: `1px solid ${C.line}`,
    fontVariantNumeric: "tabular-nums",
  };
  const extrasLabel = "sticky left-0 z-10 px-3.5 h-10 font-semibold whitespace-nowrap overflow-hidden text-ellipsis";

  return (
    <div className="flex flex-col gap-5" style={{ fontFamily: FONT.sans, color: C.ink }}>
      {/* Summary cards */}
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        <StatCard label="Pedidos del mes" value={grandTotal.toLocaleString("es-PE")} color={C.ink} />
        <StatCard label="Trabajadores" value={String(workersWithOrders.length)} color={C.ink} />
        <StatCard
          label="Días resueltos"
          value={`${loadedDays}/${daysInMonth}`}
          color={loadedDays === daysInMonth ? C.ok : C.warn}
          hint={pendingDays > 0 ? `${pendingDays} pendiente${pendingDays === 1 ? "" : "s"}` : "Mes completo"}
        />
        <StatCard label="Pedidos especiales" value={String(specialCount)} color={specialCount ? C.special : C.ink} />
      </div>

      {/* Grid card */}
      <div
        className="rounded-[20px]"
        style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}` }}
      >
        {/* Toolbar: search + day filter + legend */}
        <div
          className="flex flex-wrap items-center gap-3 px-[18px] py-3.5"
          style={{ borderBottom: `1px solid ${C.cardBorder}` }}
        >
          <label
            className="flex h-9 w-[280px] items-center gap-2 rounded-[10px] px-3"
            style={{ border: `1px solid ${C.inputBorder}`, background: "#FFFFFF" }}
          >
            <Search className="h-4 w-4 shrink-0" style={{ color: C.icon }} />
            <input
              type="text"
              placeholder="Buscar trabajador o DNI"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 min-w-0 border-0 bg-transparent text-[13px] outline-none"
              style={{ color: C.ink }}
            />
            {search && (
              <button onClick={() => setSearch("")} title="Limpiar búsqueda" style={{ color: C.icon }}>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
          <select
            value={selectedDay ?? ""}
            onChange={(e) => setSelectedDay(e.target.value ? Number(e.target.value) : null)}
            className="h-9 rounded-[10px] px-2.5 text-[13px] font-medium outline-none"
            style={{ border: `1px solid ${C.inputBorder}`, background: "#FFFFFF", color: C.ink }}
          >
            <option value="">Todos los días</option>
            {days.map((d) => <option key={d} value={d}>Día {d}</option>)}
          </select>
          <div className="ml-auto flex flex-wrap items-center gap-4 text-xs" style={{ color: C.mutedStrong }}>
            <LegendItem label="Pedido" swatch={{ background: C.orderBg, color: C.orderFg }} />
            <LegendItem label="Doble" swatch={{ background: C.doubleBg, color: "#FFFFFF" }} />
            <LegendItem
              label="Especial"
              swatch={{ background: "#FFFFFF", color: C.special, boxShadow: `inset 0 0 0 1.5px ${C.special}` }}
            />
            <LegendItem label="Domingo" swatch={{ background: C.sundayHead }} />
          </div>
        </div>

        {/* Table — scrolls inside the card so header and totals stay visible */}
        <div className="overflow-auto max-h-[72vh] rounded-b-[20px]">
          <table
            className="w-full min-w-[1100px] text-xs"
            style={{ tableLayout: "fixed", borderCollapse: "separate", borderSpacing: 0 }}
          >
            <thead>
              <tr>
                <th
                  className="sticky left-0 top-0 z-30 w-[220px] px-3.5 py-2 text-left text-[11px] font-semibold uppercase"
                  style={{
                    background: C.headBg,
                    color: C.muted,
                    letterSpacing: "0.04em",
                    borderBottom: `1px solid ${C.line}`,
                    borderRight: `1px solid ${C.line}`,
                  }}
                >
                  Trabajador
                </th>
                {days.map((d, i) => {
                  const isSunday = dayOfWeek[i] === 0;
                  const dayTotal = dayTotals[i] + (adicPerDay[i] || 0);
                  const isMarked = noOrderDays?.has(d) ?? false;
                  const showToggle = canMarkNoOrder && dayTotal === 0;
                  const dateStr = `${year}-${String(monthNum).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                  return (
                    <th
                      key={d}
                      className="group/daycol sticky top-0 z-20 py-1.5 text-center align-top"
                      style={{
                        background: selectedDay === d ? C.selectedHead : isSunday ? C.sundayHead : C.headBg,
                        borderBottom: `1px solid ${C.line}`,
                        opacity: isMarked && selectedDay !== d ? 0.6 : 1,
                      }}
                    >
                      <div
                        className="text-[9px] font-semibold"
                        style={{ color: isSunday ? C.sundayText : C.muted }}
                      >
                        {DAY_NAMES_SHORT[dayOfWeek[i]]}
                      </div>
                      <div
                        className="text-xs font-bold"
                        style={{ color: C.ink, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.02em" }}
                      >
                        {d}
                      </div>
                      {isSuperAdmin && dayTotal > 0 && (
                        <button
                          onClick={() => onDeleteDay?.(d, dayTotal, dateStr)}
                          title={`Borrar todos los pedidos del día ${d} (${dayTotal})`}
                          className="opacity-0 group-hover/daycol:opacity-100 transition-opacity mt-0.5 block mx-auto"
                          style={{ color: C.accent }}
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      )}
                      {showToggle && (
                        <button
                          onClick={() => onToggleNoOrderDay?.(d)}
                          title={isMarked ? "Quitar marca 'sin pedidos'" : "Marcar como sin pedidos"}
                          className="text-[10px] leading-none mt-0.5 block mx-auto w-full cursor-pointer"
                          style={{ color: isMarked ? C.muted : C.line }}
                        >
                          Ø
                        </button>
                      )}
                    </th>
                  );
                })}
                <th
                  className="sticky top-0 z-20 w-[56px] px-2.5 py-2 text-right text-[11px] font-semibold uppercase"
                  style={{
                    background: C.headBg,
                    color: C.muted,
                    letterSpacing: "0.04em",
                    borderBottom: `1px solid ${C.line}`,
                    borderLeft: `1px solid ${C.line}`,
                  }}
                >
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {/* Worker rows */}
              {activeWorkers.map((worker) => {
                const dayMap = orderMap.get(worker.id);
                const rowTotal = dayMap
                  ? Array.from(dayMap.values()).reduce((a, b) => a + b.length, 0)
                  : 0;

                return (
                  <tr key={worker.id} className="group/row">
                    <td
                      className="sticky left-0 z-10 h-10 px-3.5 overflow-hidden group-hover/row:!bg-[#FDF7F1]"
                      style={nameCellStyle}
                    >
                      <div
                        title={worker.full_name}
                        className="font-semibold whitespace-nowrap overflow-hidden text-ellipsis leading-tight"
                      >
                        {worker.full_name}
                      </div>
                      <div
                        className="text-[10px] leading-tight"
                        style={{ fontFamily: FONT.mono, color: C.faint }}
                      >
                        {worker.doc_number}
                      </div>
                    </td>
                    {days.map((d, i) => {
                      const cellOrders = dayMap?.get(String(d)) ?? [];
                      const count = cellOrders.length;
                      const hasNotes = cellOrders.some((o) => o.notes);
                      const hasSpecial = cellOrders.some(isSpecial);
                      const showTooltip = count > 1 || hasNotes || hasSpecial;
                      const badge = count > 0
                        ? <span style={cellBadgeStyle(count, hasSpecial)}>{count}</span>
                        : null;

                      return (
                        <td
                          key={d}
                          className="p-0 text-center group-hover/row:!bg-[#FDF7F1]"
                          style={{ ...bodyCellBorder, background: colBg(d, i) }}
                        >
                          {badge && (showTooltip ? (
                            <CellTooltip content={buildTooltipText(cellOrders)}>{badge}</CellTooltip>
                          ) : badge)}
                        </td>
                      );
                    })}
                    <td
                      className="px-2.5 text-right text-[13px] font-bold group-hover/row:!bg-[#FDF7F1]"
                      style={totalCellStyle}
                    >
                      {rowTotal || ""}
                    </td>
                  </tr>
                );
              })}

              {/* No results row */}
              {search && activeWorkers.length === 0 && (
                <tr>
                  <td
                    colSpan={daysInMonth + 2}
                    className="px-4 py-6 text-center text-sm"
                    style={{ ...bodyCellBorder, color: C.muted }}
                  >
                    No se encontró el trabajador
                  </td>
                </tr>
              )}

              {/* Extras section header */}
              <tr>
                <td
                  colSpan={daysInMonth + 2}
                  className="px-3.5 pt-2.5 pb-2 text-[11px] font-bold"
                  style={{ background: C.headBg, color: C.muted, letterSpacing: "0.08em", borderBottom: `1px solid ${C.line}` }}
                >
                  <span className="sticky left-3.5">ADICIONALES Y PRODUCTOS</span>
                </td>
              </tr>

              {/* NN row (only for APT and PRODUCCION) */}
              {showNNRow && (
                <tr>
                  <td className={extrasLabel} style={{ ...nameCellStyle, color: C.plum }}>NN</td>
                  {days.map((d, i) => (
                    <td key={d} style={{ ...bodyCellBorder, background: colBg(d, i) }}>
                      {/* NN values would come from unmatched orders */}
                    </td>
                  ))}
                  <td style={totalCellStyle}></td>
                </tr>
              )}

              {/* ADICIONALES row */}
              <tr>
                <td className={extrasLabel} style={{ ...nameCellStyle, color: C.plum }}>Adicionales</td>
                {days.map((d, i) => {
                  const count = adicPerDay[i] || 0;
                  const waCount = adicWaPerDay[i] || 0;
                  const dayAdic = adicManualByDay.get(d) ?? [];
                  // Same text as the Excel note of the ADICIONALES row (lib/order-tooltip).
                  const tooltip = buildAdicionalTooltipText(dayAdic, waCount);
                  return (
                    <td
                      key={d}
                      className={`text-center font-semibold${count > 0 && monthOpen ? " cursor-pointer" : ""}`}
                      style={{ ...bodyCellBorder, background: colBg(d, i), color: C.plum, fontVariantNumeric: "tabular-nums" }}
                      onClick={count > 0 && monthOpen ? () => setSelectedDay(d) : undefined}
                      title={count > 0 && monthOpen ? "Ver detalle del día y comentarios de los adicionales" : undefined}
                    >
                      {count > 0 ? (
                        tooltip ? (
                          <CellTooltip content={tooltip}>{count}</CellTooltip>
                        ) : count
                      ) : ""}
                    </td>
                  );
                })}
                <td className="px-2.5 text-right font-bold" style={{ ...totalCellStyle, color: C.plum }}>
                  {adicPerDay.reduce((a, b) => a + b, 0) || ""}
                </td>
              </tr>

              {/* Manual product rows */}
              {manualProducts.map((row) => {
                const rowTotal = Object.values(row.dailyEntries).reduce(
                  (sum, entries) => sum + entries.reduce((s, e) => s + e.qty, 0), 0
                );
                return (
                  <tr key={row.productName}>
                    <td
                      className={extrasLabel}
                      title={row.productName}
                      style={{ ...nameCellStyle, color: C.plum }}
                    >
                      {row.productName}
                    </td>
                    {days.map((d, i) => {
                      const entries = row.dailyEntries[String(d)] ?? [];
                      const qty = entries.reduce((s, e) => s + e.qty, 0);
                      const style: React.CSSProperties = {
                        ...bodyCellBorder,
                        background: colBg(d, i),
                        color: C.plum,
                        fontVariantNumeric: "tabular-nums",
                        letterSpacing: "-0.03em",
                      };
                      if (qty === 0) return <td key={d} style={style}></td>;
                      const tooltipLines = [`${row.productName}: ${qty} unidad${qty !== 1 ? "es" : ""}`];
                      for (const e of entries) {
                        tooltipLines.push(e.notes ? `— ${e.qty} × ${e.notes}` : `— ${e.qty} unidad${e.qty !== 1 ? "es" : ""}`);
                      }
                      return (
                        <td key={d} className="text-center font-semibold" style={style}>
                          <CellTooltip content={tooltipLines.join("\n")}>{qty}</CellTooltip>
                        </td>
                      );
                    })}
                    <td className="px-2.5 text-right font-bold" style={{ ...totalCellStyle, color: C.plum }}>
                      {rowTotal || ""}
                    </td>
                  </tr>
                );
              })}

              {/* TOTALS row */}
              <tr>
                <td
                  className="sticky left-0 bottom-0 z-30 h-10 px-3.5 font-bold rounded-bl-[19px]"
                  style={{ background: C.dark, color: C.cream, borderRight: `1px solid ${C.darkBorder}` }}
                >
                  Total del día
                </td>
                {days.map((d, i) => {
                  const total = dayTotals[i] + (adicPerDay[i] || 0);
                  const isMarked = noOrderDays?.has(d) ?? false;
                  return (
                    <td
                      key={d}
                      className="sticky bottom-0 z-20 text-center text-[11px] font-bold"
                      style={{
                        background: selectedDay === d ? C.darkSelected : C.dark,
                        color: total === 0 && isMarked ? C.faint : C.cream,
                        fontVariantNumeric: "tabular-nums",
                        letterSpacing: "-0.03em",
                      }}
                    >
                      {total > 0 ? total : isMarked ? "Ø" : ""}
                    </td>
                  );
                })}
                <td
                  className="sticky bottom-0 z-20 px-2.5 text-right font-bold rounded-br-[19px]"
                  style={{ background: C.accent, color: "#FFFFFF", fontVariantNumeric: "tabular-nums" }}
                >
                  {grandTotal || ""}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Day detail panel */}
      {selectedDay !== null && (
        <div
          className="rounded-[20px] p-5 space-y-3"
          style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}` }}
        >
          <p className="text-[15px] font-bold">
            {dayDetailOrders.length} pedido{dayDetailOrders.length !== 1 ? "s" : ""} el día {selectedDay}
          </p>
          {dayDetailOrders.length === 0 ? (
            <p className="text-sm" style={{ color: C.muted }}>Sin pedidos registrados para este día.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr style={{ borderBottom: `1px solid ${C.line}`, color: C.muted }}>
                    <th className="text-left py-2 pr-4 text-xs font-semibold uppercase" style={{ letterSpacing: "0.04em" }}>Nombre</th>
                    <th className="text-left py-2 pr-4 text-xs font-semibold uppercase" style={{ letterSpacing: "0.04em" }}>DNI</th>
                    <th className="text-left py-2 pr-4 text-xs font-semibold uppercase" style={{ letterSpacing: "0.04em" }}>Fuente</th>
                    <th className="text-left py-2 text-xs font-semibold uppercase" style={{ letterSpacing: "0.04em" }}>Notas</th>
                    {isSuperAdmin && <th className="py-2 w-8" />}
                  </tr>
                </thead>
                <tbody>
                  {dayDetailOrders.map((o) => {
                    const dateStr = `${year}-${String(monthNum).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`;
                    return (
                      <tr key={o.id} className="group/orderrow" style={{ borderBottom: `1px solid ${C.rowLine}` }}>
                        <td className="py-2 pr-4 font-semibold">{o.workerName}</td>
                        <td className="py-2 pr-4 text-xs" style={{ fontFamily: FONT.mono, color: C.mutedStrong }}>{o.docNumber}</td>
                        <td className="py-2 pr-4">
                          <span
                            className="text-xs font-semibold px-2 py-0.5 rounded-md"
                            style={o.source === "whatsapp"
                              ? { background: C.okBg, color: C.ok }
                              : { background: C.warnBg, color: C.warn }}
                          >
                            {o.source === "whatsapp" ? "WhatsApp" : "Manual"}
                          </span>
                          {isSpecial(o) && (
                            <span
                              className="ml-1.5 text-xs font-semibold px-2 py-0.5 rounded-md"
                              style={{ color: C.special, boxShadow: `inset 0 0 0 1px ${C.special}` }}
                            >
                              Especial S/{Number(o.special_price).toFixed(2)}
                            </span>
                          )}
                        </td>
                        <td className="py-2" style={{ color: C.mutedStrong }}>
                          {/* Billed months (before ADICIONALES_DESDE) keep the plain notes, read-only. */}
                          {o.is_additional && adicionalesAbiertos(o.order_date) ? (
                            <AdicionalComment key={`${o.id}|${o.notes ?? ""}`} order={o} onSave={onSaveAdicionalComment} />
                          ) : (
                            o.notes ?? ""
                          )}
                        </td>
                        {isSuperAdmin && (
                          <td className="py-2 pl-2">
                            <button
                              onClick={() => onDeleteOrder?.(o.id, o.workerName, dateStr)}
                              title={`Eliminar pedido de ${o.workerName}`}
                              className="opacity-0 group-hover/orderrow:opacity-100 transition-opacity"
                              style={{ color: C.accent }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
