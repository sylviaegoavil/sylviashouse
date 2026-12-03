"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Trash2 } from "lucide-react";
import { MonthSelector } from "./MonthSelector";
import type { Worker, Order, Group } from "@/lib/types";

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
  onMonthChange: (month: string) => void;
  extraHeaderActions?: React.ReactNode;
  noOrderDays?: Set<number>;       // day numbers (1-31) marked as no-order
  canMarkNoOrder?: boolean;        // show toggle buttons (admin only)
  onToggleNoOrderDay?: (day: number) => void;
  isSuperAdmin?: boolean;
  onDeleteDay?: (day: number, count: number, dateStr: string) => void;
  onDeleteOrder?: (orderId: string, workerName: string, dateStr: string) => void;
}

const DAY_NAMES_SHORT = ["D", "L", "M", "Mi", "J", "V", "S"];

// ─── Cell tooltip ────────────────────────────────────────────────────────────

// Color for the number of cells that contain at least one special-price order
const SPECIAL_COLOR = "#C1440E";

function isSpecial(o: Order): boolean {
  return o.special_price != null;
}

function specialText(o: Order): string {
  const label = o.special_label?.trim() ? ` — ${o.special_label.trim()}` : "";
  const price = `S/${Number(o.special_price).toFixed(2)}`;
  const note = o.notes ? ` — ${o.notes}` : "";
  return `Especial ${price}${label}${note}`;
}

function buildTooltipText(cellOrders: Order[]): string {
  const specials = cellOrders.filter(isSpecial);
  const header = `${cellOrders.length} pedido${cellOrders.length !== 1 ? "s" : ""}`;

  // Single special order: one line, e.g. "1 pedido - Especial S/25.00"
  if (cellOrders.length === 1 && specials.length === 1) {
    return `${header} - ${specialText(specials[0])}`;
  }

  const waCount = cellOrders.filter((o) => o.source === "whatsapp" && !isSpecial(o)).length;
  const manualNormal = cellOrders.filter((o) => o.source === "manual" && !isSpecial(o));
  const lines: string[] = [header];
  if (waCount > 0) lines.push(`- WhatsApp: ${waCount}`);
  if (manualNormal.length > 0) {
    const notes = manualNormal.flatMap((o) => (o.notes ? [o.notes] : []));
    lines.push(notes.length > 0
      ? `- Manual: ${manualNormal.length} — ${notes.join("; ")}`
      : `- Manual: ${manualNormal.length}`
    );
  }
  for (const o of specials) {
    lines.push(`- ${specialText(o)}`);
  }
  return lines.join("\n");
}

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
          }}
          className="z-50 rounded-md bg-gray-900 text-white px-2.5 py-1.5 text-xs shadow-lg pointer-events-none whitespace-pre-line max-w-[240px] leading-relaxed"
        >
          {content}
        </div>
      )}
    </span>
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
  onMonthChange,
  extraHeaderActions,
  noOrderDays,
  canMarkNoOrder = false,
  onToggleNoOrderDay,
  isSuperAdmin = false,
  onDeleteDay,
  onDeleteOrder,
}: AttendanceGridProps) {
  const [year, monthNum] = month.split("-").map(Number);
  const daysInMonth = new Date(year, monthNum, 0).getDate();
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{group.excel_tab}</h3>
          <p className="text-sm text-muted-foreground">{group.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative">
            <input
              type="text"
              placeholder="Buscar por nombre o DNI..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-md border border-input px-3 py-1.5 text-sm w-52 pr-7 bg-background"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
              >
                ✕
              </button>
            )}
          </div>
          {/* Day filter */}
          <select
            value={selectedDay ?? ""}
            onChange={(e) => setSelectedDay(e.target.value ? Number(e.target.value) : null)}
            className="rounded-md border border-input px-2 py-1.5 text-sm bg-background"
          >
            <option value="">Todos los días</option>
            {days.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <MonthSelector value={month} onChange={onMonthChange} />
          {extraHeaderActions}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="min-w-full text-sm">
          <thead>
            {/* Day numbers row */}
            <tr className="bg-muted">
              <th className="sticky left-0 z-10 bg-muted px-2 py-1 text-left min-w-[60px]">
                DNI
              </th>
              <th className="sticky left-[60px] z-10 bg-muted px-2 py-1 text-left min-w-[160px]">
                NOMBRES
              </th>
              {days.map((d, i) => {
                const isWeekend = dayOfWeek[i] === 0 || dayOfWeek[i] === 6;
                const dayTotal = dayTotals[i] + (adicPerDay[i] || 0);
                const isMarked = noOrderDays?.has(d) ?? false;
                const showToggle = canMarkNoOrder && dayTotal === 0;
                const dateStr = `${year}-${String(monthNum).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                return (
                  <th
                    key={d}
                    className={`group/daycol px-1 py-1 text-center min-w-[32px] ${
                      selectedDay === d ? "bg-blue-100 ring-1 ring-inset ring-blue-300" :
                      isWeekend ? "bg-amber-50" : ""
                    } ${isMarked && selectedDay !== d ? "bg-gray-50" : ""}`}
                  >
                    <div className="text-xs text-muted-foreground">
                      {DAY_NAMES_SHORT[dayOfWeek[i]]}
                    </div>
                    <div>{d}</div>
                    {isSuperAdmin && dayTotal > 0 && (
                      <button
                        onClick={() => onDeleteDay?.(d, dayTotal, dateStr)}
                        title={`Borrar todos los pedidos del día ${d} (${dayTotal})`}
                        className="opacity-0 group-hover/daycol:opacity-100 transition-opacity text-red-400 hover:text-red-600 mt-0.5 block mx-auto"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    )}
                    {showToggle && (
                      <button
                        onClick={() => onToggleNoOrderDay?.(d)}
                        title={isMarked ? "Quitar marca 'sin pedidos'" : "Marcar como sin pedidos"}
                        className={`text-[10px] leading-none mt-0.5 block mx-auto w-full ${
                          isMarked
                            ? "text-gray-400 cursor-pointer"
                            : "text-gray-200 hover:text-gray-400 cursor-pointer"
                        }`}
                      >
                        Ø
                      </button>
                    )}
                  </th>
                );
              })}
              <th className="px-2 py-1 text-center bg-muted font-bold min-w-[40px]">
                TOTAL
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
                <tr key={worker.id} className="border-t hover:bg-muted/30">
                  <td className="sticky left-0 z-10 bg-background px-2 py-1 font-mono text-xs">
                    {worker.doc_number}
                  </td>
                  <td className="sticky left-[60px] z-10 bg-background px-2 py-1 font-medium whitespace-nowrap">
                    {worker.full_name}
                  </td>
                  {days.map((d, i) => {
                    const cellOrders = dayMap?.get(String(d)) ?? [];
                    const count = cellOrders.length;
                    const isWeekend =
                      dayOfWeek[i] === 0 || dayOfWeek[i] === 6;
                    const hasNotes = cellOrders.some((o) => o.notes);
                    const hasSpecial = cellOrders.some(isSpecial);
                    const showTooltip = count > 1 || hasNotes || hasSpecial;

                    return (
                      <td
                        key={d}
                        className={`px-1 py-1 text-center ${
                          selectedDay === d ? "bg-blue-50" :
                          isWeekend ? "bg-amber-50/50" : ""
                        } ${
                          count > 0
                            ? hasSpecial ? "font-bold" : "text-green-700 font-bold"
                            : "text-muted-foreground/30"
                        }`}
                        style={count > 0 && hasSpecial ? { color: SPECIAL_COLOR } : undefined}
                      >
                        {count > 0 ? (
                          showTooltip ? (
                            <CellTooltip
                              content={buildTooltipText(cellOrders)}
                            >
                              {count}
                            </CellTooltip>
                          ) : (
                            count
                          )
                        ) : (
                          ""
                        )}
                      </td>
                    );
                  })}
                  <td className="px-2 py-1 text-center font-bold border-l">
                    {rowTotal || ""}
                  </td>
                </tr>
              );
            })}

            {/* No results row */}
            {search && activeWorkers.length === 0 && (
              <tr className="border-t">
                <td colSpan={daysInMonth + 3} className="px-4 py-4 text-center text-sm text-muted-foreground">
                  No se encontró el trabajador
                </td>
              </tr>
            )}

            {/* NN row (only for APT and PRODUCCION) */}
            {showNNRow && (
              <tr className="border-t bg-amber-50/30">
                <td className="sticky left-0 z-10 bg-amber-50/30 px-2 py-1"></td>
                <td className="sticky left-[60px] z-10 bg-amber-50/30 px-2 py-1 font-medium">
                  NN
                </td>
                {days.map((d) => (
                  <td
                    key={d}
                    className="px-1 py-1 text-center text-muted-foreground"
                  >
                    {/* NN values would come from unmatched orders */}
                  </td>
                ))}
                <td className="px-2 py-1 text-center font-bold border-l"></td>
              </tr>
            )}

            {/* ADICIONALES row */}
            <tr className="border-t bg-blue-50/30">
              <td className="sticky left-0 z-10 bg-blue-50/30 px-2 py-1"></td>
              <td className="sticky left-[60px] z-10 bg-blue-50/30 px-2 py-1 font-medium">
                ADICIONALES
              </td>
              {days.map((d, i) => {
                const count = adicPerDay[i] || 0;
                const waCount = adicWaPerDay[i] || 0;
                const dayAdic = adicManualByDay.get(d) ?? [];
                // is_additional rows saved from the TXT (source='whatsapp') vs. added by hand ('manual')
                const txtOrders = dayAdic.filter((o) => o.source === "whatsapp");
                const manualOrders = dayAdic.filter((o) => o.source !== "whatsapp");
                const needsTooltip = count > 0 && (
                  (waCount > 0 || txtOrders.length > 0) && manualOrders.length > 0 ||
                  dayAdic.some((o) => o.notes)
                );
                const tooltipLines: string[] = [`${count} adicional${count !== 1 ? "es" : ""}`];
                if (waCount > 0) tooltipLines.push(`- WhatsApp: ${waCount}`);
                if (txtOrders.length > 0) {
                  const notes = txtOrders.flatMap((o) => (o.notes ? [o.notes] : []));
                  tooltipLines.push(notes.length > 0
                    ? `- TXT: ${txtOrders.length} — ${notes.join("; ")}`
                    : `- TXT: ${txtOrders.length}`
                  );
                }
                if (manualOrders.length > 0) {
                  const notes = manualOrders.flatMap((o) => (o.notes ? [o.notes] : []));
                  tooltipLines.push(notes.length > 0
                    ? `- Manual: ${manualOrders.length} — ${notes.join("; ")}`
                    : `- Manual: ${manualOrders.length}`
                  );
                }
                return (
                  <td
                    key={d}
                    className="px-1 py-1 text-center text-blue-700 font-medium"
                  >
                    {count > 0 ? (
                      needsTooltip ? (
                        <CellTooltip content={tooltipLines.join("\n")}>{count}</CellTooltip>
                      ) : count
                    ) : ""}
                  </td>
                );
              })}
              <td className="px-2 py-1 text-center font-bold border-l text-blue-700">
                {adicPerDay.reduce((a, b) => a + b, 0) || ""}
              </td>
            </tr>

            {/* Manual product rows */}
            {manualProducts.map((row) => {
              const rowTotal = Object.values(row.dailyEntries).reduce(
                (sum, entries) => sum + entries.reduce((s, e) => s + e.qty, 0), 0
              );
              return (
                <tr key={row.productName} className="border-t bg-purple-50/30">
                  <td className="sticky left-0 z-10 bg-purple-50/30 px-2 py-1"></td>
                  <td className="sticky left-[60px] z-10 bg-purple-50/30 px-2 py-1 font-medium text-purple-800 whitespace-nowrap">
                    {row.productName.toUpperCase()}
                  </td>
                  {days.map((d) => {
                    const entries = row.dailyEntries[String(d)] ?? [];
                    const qty = entries.reduce((s, e) => s + e.qty, 0);
                    if (qty === 0) return <td key={d} className="px-1 py-1 text-center text-purple-700 font-medium"></td>;
                    const tooltipLines = [`${row.productName}: ${qty} unidad${qty !== 1 ? "es" : ""}`];
                    for (const e of entries) {
                      tooltipLines.push(e.notes ? `— ${e.qty} × ${e.notes}` : `— ${e.qty} unidad${e.qty !== 1 ? "es" : ""}`);
                    }
                    return (
                      <td key={d} className="px-1 py-1 text-center text-purple-700 font-medium">
                        <CellTooltip content={tooltipLines.join("\n")}>{qty}</CellTooltip>
                      </td>
                    );
                  })}
                  <td className="px-2 py-1 text-center font-bold border-l text-purple-700">
                    {rowTotal || ""}
                  </td>
                </tr>
              );
            })}

            {/* TOTALS row */}
            <tr className="border-t-2 bg-muted font-bold">
              <td className="sticky left-0 z-10 bg-muted px-2 py-1"></td>
              <td className="sticky left-[60px] z-10 bg-muted px-2 py-1">
                {group.name.includes("CENA") ? "CENAS" : "ALMUERZOS"}
              </td>
              {days.map((d, i) => {
                const total = dayTotals[i] + (adicPerDay[i] || 0);
                const isMarked = noOrderDays?.has(d) ?? false;
                return (
                  <td
                    key={d}
                    className={`px-1 py-1 text-center ${total === 0 && isMarked ? "bg-gray-100 text-gray-400" : ""}`}
                  >
                    {total > 0 ? total : isMarked ? "Ø" : ""}
                  </td>
                );
              })}
              <td className="px-2 py-1 text-center border-l">
                {dayTotals.reduce((a, b) => a + b, 0) +
                  adicPerDay.reduce((a, b) => a + b, 0) || ""}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Day detail panel */}
      {selectedDay !== null && (
        <div className="rounded-lg border bg-blue-50/30 p-4 space-y-3">
          <p className="text-sm font-semibold text-blue-900">
            {dayDetailOrders.length} pedido{dayDetailOrders.length !== 1 ? "s" : ""} el día {selectedDay}
          </p>
          {dayDetailOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin pedidos registrados para este día.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="text-left py-1.5 pr-4 font-medium">Nombre</th>
                    <th className="text-left py-1.5 pr-4 font-medium">DNI</th>
                    <th className="text-left py-1.5 pr-4 font-medium">Fuente</th>
                    <th className="text-left py-1.5 font-medium">Notas</th>
                    {isSuperAdmin && <th className="py-1.5 w-8" />}
                  </tr>
                </thead>
                <tbody>
                  {dayDetailOrders.map((o) => {
                    const dateStr = `${year}-${String(monthNum).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`;
                    return (
                      <tr key={o.id} className="border-b last:border-0 group/orderrow">
                        <td className="py-1.5 pr-4 font-medium">{o.workerName}</td>
                        <td className="py-1.5 pr-4 font-mono text-xs">{o.docNumber}</td>
                        <td className="py-1.5 pr-4">
                          <span className={`text-xs px-1.5 py-0.5 rounded ${
                            o.source === "whatsapp"
                              ? "bg-green-100 text-green-700"
                              : "bg-amber-100 text-amber-700"
                          }`}>
                            {o.source === "whatsapp" ? "WhatsApp" : "Manual"}
                          </span>
                        </td>
                        <td className="py-1.5 text-muted-foreground">{o.notes ?? ""}</td>
                        {isSuperAdmin && (
                          <td className="py-1.5 pl-2">
                            <button
                              onClick={() => onDeleteOrder?.(o.id, o.workerName, dateStr)}
                              title={`Eliminar pedido de ${o.workerName}`}
                              className="opacity-0 group-hover/orderrow:opacity-100 transition-opacity text-red-400 hover:text-red-600"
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
