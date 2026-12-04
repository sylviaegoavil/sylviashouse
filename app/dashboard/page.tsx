"use client";

import { previousMonth } from "@/lib/utils";
import React, { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  AlertCircle, CheckCircle, AlertTriangle,
} from "lucide-react";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer,
} from "recharts";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { sumProductionDinners } from "@/lib/production-dinners";
import { useAuth } from "@/components/AuthProvider";
import { C, groupColor as designGroupColor } from "@/lib/design-tokens";
import {
  fetchWorkerLastOrders,
  fetchActiveWorkers,
  cutoffDateFor,
  formatOrderDate,
} from "@/lib/worker-activity";

const MONTHS_ES = [
  "", "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

// Group hues from the redesign; unknown names fall back to a warm rotation
const FALLBACK_COLORS = ["#C24E33", "#E2B566", "#5F8A55", "#5B7C93", "#8E5A7E", "#B4472F"];
const groupColor = (name: string, i: number) => {
  const c = designGroupColor(name);
  return c === C.faint ? FALLBACK_COLORS[i % FALLBACK_COLORS.length] : c;
};

interface GroupInfo {
  id: string;
  name: string;
  excel_group: string;
}

interface OrderRow {
  group_id: string;
  order_date: string;
}

interface WorkerRow {
  id: string;
  full_name: string;
  doc_number: string;
  group_id: string;
}


const YEARS = Array.from({ length: 10 }, (_, i) => 2026 + i); // 2026–2035

async function fetchAllOrderPages(
  supabase: ReturnType<typeof createBrowserSupabaseClient>,
  select: string,
  groupIds: string[],
  gte: string,
  lte: string,
): Promise<OrderRow[]> {
  const PAGE = 1000;
  const all: OrderRow[] = [];
  let from = 0;
  while (true) {
    const { data } = await supabase
      .from("orders")
      .select(select)
      .in("group_id", groupIds)
      .gte("order_date", gte)
      .lte("order_date", lte)
      .order("id", { ascending: true }) // stable order so pages don't skip/repeat rows
      .range(from, from + PAGE - 1);
    if (data) all.push(...(data as unknown as OrderRow[]));
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

export default function DashboardPage() {
  const { profile } = useAuth();
  const isReadonly = profile?.role === "readonly";

  const nowRef = useMemo(() => new Date(), []);
  // Default to the PREVIOUS month (same helper as the grid; Jan → Dec of the previous year)
  const [selectedYear, setSelectedYear] = useState(() => Number(previousMonth(nowRef).slice(0, 4)));
  const [selectedMonth, setSelectedMonth] = useState(() => Number(previousMonth(nowRef).slice(5, 7)));
  const [inactiveMonths, setInactiveMonths] = useState(3);
  const [inactiveGroupFilter, setInactiveGroupFilter] = useState("");

  const [groups, setGroups] = useState<GroupInfo[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [prevOrders, setPrevOrders] = useState<OrderRow[]>([]);
  const [workers, setWorkers] = useState<WorkerRow[]>([]);
  const [lastOrderMap, setLastOrderMap] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadingInactive, setLoadingInactive] = useState(false);
  const [inactiveError, setInactiveError] = useState<string | null>(null);
  // groupId → Set<"YYYY-MM-DD"> of no-order days for selected month
  const [noOrderDaysByGroup, setNoOrderDaysByGroup] = useState<Map<string, Set<string>>>(new Map());
  // groupId → { productName → totalQty }
  const [manualProductsByGroup, setManualProductsByGroup] = useState<Map<string, Record<string, number>>>(new Map());
  // Production dinners of the selected and previous month (only for the "Raciones del mes" KPI)
  const [productionDinners, setProductionDinners] = useState({ current: 0, previous: 0 });

  // Derived date values for selected month
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const startDate = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}-01`;
  const endDate = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  // Previous month (for comparison chart + deadline alert when viewing current month)
  const prevMonthDate = new Date(selectedYear, selectedMonth - 2, 1);
  const prevYear = prevMonthDate.getFullYear();
  const prevMonth = prevMonthDate.getMonth() + 1;
  const prevDaysInMonth = new Date(prevYear, prevMonth, 0).getDate();
  const prevStartDate = `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`;
  const prevEndDate = `${prevYear}-${String(prevMonth).padStart(2, "0")}-${String(prevDaysInMonth).padStart(2, "0")}`;

  // Effect 1: groups + current/prev month orders + workers
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const supabase = createBrowserSupabaseClient();

      // Load groups first so we can filter orders by group_id
      const groupsRes = await fetch("/api/groups");
      if (cancelled) return;
      const groupsData: GroupInfo[] = groupsRes.ok ? await groupsRes.json() : [];
      const groupIds = groupsData.map((g) => g.id);
      setGroups(groupsData);

      if (groupIds.length === 0) {
        setOrders([]);
        setPrevOrders([]);
        setWorkers([]);
        setProductionDinners({ current: 0, previous: 0 });
        setLoading(false);
        return;
      }

      // Production dinners (manual product, not in `orders`) for the "Raciones del mes"
      // KPI only. A failure here leaves them at 0 instead of breaking the dashboard.
      Promise.all([
        sumProductionDinners(supabase, groupIds, startDate, endDate),
        sumProductionDinners(supabase, groupIds, prevStartDate, prevEndDate),
      ])
        .then(([curr, prev]) => { if (!cancelled) setProductionDinners({ current: curr, previous: prev }); })
        .catch(() => { if (!cancelled) setProductionDinners({ current: 0, previous: 0 }); });

      // Fetch current month, previous month, workers, and no-order days in parallel
      const [currOrders, prevOrdersData, workersRes, nodRes, mpRes] = await Promise.all([
        fetchAllOrderPages(supabase, "group_id, order_date", groupIds, startDate, endDate),
        fetchAllOrderPages(supabase, "group_id, order_date", groupIds, prevStartDate, prevEndDate),
        fetchActiveWorkers(supabase, groupIds),
        supabase.from("no_order_days")
          .select("group_id, no_order_date")
          .in("group_id", groupIds)
          .gte("no_order_date", startDate)
          .lte("no_order_date", endDate),
        supabase.from("manual_products")
          .select("group_id, quantity, manual_product_types(name)")
          .in("group_id", groupIds)
          .gte("product_date", startDate)
          .lte("product_date", endDate),
      ]);

      if (cancelled) return;
      setOrders(currOrders);
      setPrevOrders(prevOrdersData);
      setWorkers(workersRes);

      // Build per-group map of no-order date strings
      const nodMap = new Map<string, Set<string>>();
      for (const row of nodRes.data ?? []) {
        if (!nodMap.has(row.group_id)) nodMap.set(row.group_id, new Set());
        nodMap.get(row.group_id)!.add(row.no_order_date);
      }
      setNoOrderDaysByGroup(nodMap);

      // Build per-group manual product totals: groupId → { productName → qty }
      const mpMap = new Map<string, Record<string, number>>();
      for (const row of mpRes.data ?? []) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const name: string = (row as any).manual_product_types?.name ?? "?";
        if (!mpMap.has(row.group_id)) mpMap.set(row.group_id, {});
        const totals = mpMap.get(row.group_id)!;
        totals[name] = (totals[name] ?? 0) + row.quantity;
      }
      setManualProductsByGroup(mpMap);
      setLoading(false);
    }
    load();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYear, selectedMonth]);

  // Effect 2: last order per worker — reloads when groups change
  useEffect(() => {
    if (groups.length === 0) return;
    let cancelled = false;
    async function loadInactive() {
      setLoadingInactive(true);
      const supabase = createBrowserSupabaseClient();
      const groupIds = groups.map((g) => g.id);

      // Last order per worker over ALL orders (no date window), via worker_last_orders().
      // The N-months cutoff is applied later, only to decide who is inactive.
      try {
        const last = await fetchWorkerLastOrders(supabase, groupIds);
        if (cancelled) return;
        const lom = new Map<string, string>();
        for (const [workerId, v] of last) lom.set(workerId, v.lastOrder);
        setLastOrderMap(lom);
        setInactiveError(null);
      } catch (e) {
        if (cancelled) return;
        // Never fall back to an empty map: every worker would be shown as "Nunca".
        setInactiveError(e instanceof Error ? e.message : "Error al calcular la actividad");
      }
      setLoadingInactive(false);
    }
    loadInactive();
    return () => { cancelled = true; };
  }, [groups]);

  // Progress metrics for selected month
  const workdays = daysInMonth;
  // Days marked as "sin pedidos" (no_order_days) in any group — counted as loaded.
  const allNoOrderDates = useMemo(() => {
    const set = new Set<string>();
    for (const dates of noOrderDaysByGroup.values()) dates.forEach((d) => set.add(d));
    return set;
  }, [noOrderDaysByGroup]);
  const daysLoaded = useMemo(() => {
    const orderDates = new Set(orders.map((o) => o.order_date));
    return new Set([...orderDates, ...allNoOrderDates]).size;
  }, [orders, allNoOrderDates]);

  // Group summary cards — moved here to feed the general progress calculation
  const groupCards = useMemo(() => groups.map((g) => {
    const gOrders = orders.filter((o) => o.group_id === g.id);
    const gOrderDates = new Set(gOrders.map((o) => o.order_date));
    const gNoOrderDates = noOrderDaysByGroup.get(g.id) ?? new Set<string>();
    const gDays = new Set([...gOrderDates, ...gNoOrderDates]).size;
    const gManualProducts = manualProductsByGroup.get(g.id) ?? {};
    return { ...g, orderCount: gOrders.length, daysLoaded: gDays, isComplete: gDays >= workdays, manualProducts: gManualProducts };
  }), [groups, orders, noOrderDaysByGroup, manualProductsByGroup, workdays]);

  // General progress = average of each group's individual percentage (1 decimal)
  const progressPct = useMemo(() => {
    if (groupCards.length === 0 || workdays === 0) return 0;
    const sum = groupCards.reduce((acc, g) => acc + Math.min(100, (g.daysLoaded / workdays) * 100), 0);
    return Math.round((sum / groupCards.length) * 10) / 10;
  }, [groupCards, workdays]);
  const completeGroupsCount = useMemo(() => groupCards.filter((g) => g.isComplete).length, [groupCards]);

  const progressColor = progressPct > 90 ? "bg-[#5F8A55]" : progressPct >= 50 ? "bg-[#E2B566]" : "bg-primary";
  const progressTextColor = progressPct > 90 ? "text-[#3F6536]" : progressPct >= 50 ? "text-[#8A5A12]" : "text-primary";

  const isCurrentMonth = selectedYear === nowRef.getFullYear() && selectedMonth === nowRef.getMonth() + 1;
  const selectedDateObj = new Date(selectedYear, selectedMonth - 1, 1);
  const isPastMonth = selectedDateObj < new Date(nowRef.getFullYear(), nowRef.getMonth(), 1);

  // Past month incomplete alert (shown in progress card)
  const showPastAlert = isPastMonth && progressPct < 100;
  const missingDays = workdays - daysLoaded;
  const deadlineMonth = selectedMonth === 12 ? 1 : selectedMonth + 1;
  const deadlineYear = selectedMonth === 12 ? selectedYear + 1 : selectedYear;

  // Deadline banner: admin only, first 10 days of month, previous month < 100%, viewing current month
  const prevWorkdays = prevDaysInMonth;
  const prevDaysLoaded = useMemo(() => new Set(prevOrders.map((o) => o.order_date)).size, [prevOrders]);
  const prevProgressPct = prevWorkdays > 0 ? Math.round((prevDaysLoaded / prevWorkdays) * 100) : 100;
  const prevMissingDays = prevWorkdays - prevDaysLoaded;
  const showDeadlineBanner = !isReadonly && isCurrentMonth && nowRef.getDate() <= 10 && prevProgressPct < 100;

  // Stacked bar chart data (per day)
  const barData = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, i) => {
      const d = i + 1;
      const row: Record<string, string | number> = { day: d };
      for (const g of groups) {
        row[g.name] = orders.filter(
          (o) => o.group_id === g.id && parseInt(o.order_date.split("-")[2], 10) === d
        ).length;
      }
      return row;
    });
  }, [orders, groups, daysInMonth]);

  // Days with zero orders that are NOT marked as no-order days (before today if
  // current month). Same date union as daysLoaded, so both views agree.
  const missingWorkdays = useMemo(() => {
    const limit = isCurrentMonth ? nowRef.getDate() : daysInMonth;
    const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}-`;
    return Array.from({ length: limit }, (_, i) => i + 1).filter((d) => {
      if (allNoOrderDates.has(`${monthPrefix}${String(d).padStart(2, "0")}`)) return false;
      const total = groups.reduce((s, g) => s + (Number(barData[d - 1]?.[g.name]) || 0), 0);
      return total === 0;
    });
  }, [barData, groups, daysInMonth, isCurrentMonth, nowRef, allNoOrderDates, selectedYear, selectedMonth]);

  // Line chart data (daily totals, selected vs previous month)
  const lineData = useMemo(() => {
    const maxDays = Math.max(daysInMonth, prevDaysInMonth);
    return Array.from({ length: maxDays }, (_, i) => {
      const d = i + 1;
      const curr = orders.filter((o) => parseInt(o.order_date.split("-")[2], 10) === d).length;
      const prev = prevOrders.filter((o) => parseInt(o.order_date.split("-")[2], 10) === d).length;
      return { day: d, current: curr > 0 || d <= daysInMonth ? curr : null, previous: prev > 0 || d <= prevDaysInMonth ? prev : null };
    });
  }, [orders, prevOrders, daysInMonth, prevDaysInMonth]);

  const totalCurrent = orders.length;
  const totalPrev = prevOrders.length;
  const diffPct = totalPrev > 0 ? (((totalCurrent - totalPrev) / totalPrev) * 100).toFixed(1) : null;

  // "Raciones del mes" KPI: orders + production dinners (other metrics keep counting orders only)
  const rationsCurrent = totalCurrent + productionDinners.current;
  const rationsPrev = totalPrev + productionDinners.previous;
  const rationsDiffPct = rationsPrev > 0 ? (((rationsCurrent - rationsPrev) / rationsPrev) * 100).toFixed(1) : null;

  // Inactive workers
  const cutoffDate = useMemo(() => cutoffDateFor(inactiveMonths), [inactiveMonths]);

  const inactiveWorkers = useMemo(() => {
    return workers
      .filter((w) => {
        const last = lastOrderMap.get(w.id);
        return !last || last < cutoffDate;
      })
      .map((w) => ({
        ...w,
        groupName: groups.find((g) => g.id === w.group_id)?.name ?? "—",
        lastOrder: lastOrderMap.get(w.id) ?? null,
      }))
      .sort((a, b) => a.groupName.localeCompare(b.groupName) || a.full_name.localeCompare(b.full_name));
  }, [workers, lastOrderMap, cutoffDate, groups]);

  const filteredInactiveWorkers = useMemo(() =>
    inactiveGroupFilter
      ? inactiveWorkers.filter((w) => w.group_id === inactiveGroupFilter)
      : inactiveWorkers,
  [inactiveWorkers, inactiveGroupFilter]);

  const inactiveByGroup = useMemo(() => {
    return filteredInactiveWorkers.reduce<Record<string, typeof filteredInactiveWorkers>>((acc, w) => {
      (acc[w.groupName] ??= []).push(w);
      return acc;
    }, {});
  }, [filteredInactiveWorkers]);

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-12 sm:pt-10 sm:pb-24 space-y-6">

      {/* Deadline banner */}
      {showDeadlineBanner && (
        <div className="rounded-2xl bg-[#FCE9DF] border border-[#F2C9B6] px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-[#B4472F] shrink-0 mt-0.5" />
          <p className="text-sm text-[#8E3420]">
            <span className="font-semibold">Recordatorio:</span> La información de {MONTHS_ES[prevMonth]} {prevYear}{" "}
            debe estar lista antes del 10 de {MONTHS_ES[nowRef.getMonth() + 1]}.
            {prevMissingDays > 0 && (
              <span> Faltan <span className="font-semibold">{prevMissingDays} día{prevMissingDays > 1 ? "s" : ""}</span> por cargar.</span>
            )}
          </p>
        </div>
      )}

      {/* Header + month selector */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1>Dashboard</h1>
          <p className="mt-1.5 text-[15px] text-[#6E5A50]">Pedidos por grupo y día.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <span
            className={`flex items-center gap-1.5 rounded-full px-3 py-[7px] text-[13px] font-semibold ${
              progressPct >= 100 ? "bg-[#E7F0E1] text-[#3F6536]" : "bg-[#FBF0D9] text-[#8A5A12]"
            }`}
          >
            {progressPct >= 100 ? <CheckCircle className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            {progressPct >= 100 ? "Mes completo" : `${progressPct.toFixed(1)}% cargado`}
          </span>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="h-10 rounded-xl border border-[#E6D8CB] px-3 text-sm font-semibold bg-[#FFFDFB]"
          >
            {MONTHS_ES.slice(1).map((name, i) => (
              <option key={i + 1} value={i + 1}>{name}</option>
            ))}
          </select>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="h-10 rounded-xl border border-[#E6D8CB] px-3 text-sm font-semibold bg-[#FFFDFB]"
          >
            {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      {/* KPI row (redesign) — read-only views of values computed above */}
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        <div className="rounded-[18px] px-[22px] py-5" style={{ background: C.dark, color: C.cream }}>
          <div className="text-[13px] font-medium opacity-85">Raciones del mes</div>
          <div className="mt-1.5 text-[34px] leading-none tabular-nums" style={{ fontFamily: "var(--font-young-serif), serif" }}>
            {rationsCurrent.toLocaleString("es-PE")}
          </div>
          <div className="mt-2 text-[13px]" style={{ color: rationsDiffPct && parseFloat(rationsDiffPct) < 0 ? "#F4B9A6" : "#BFE0B4" }}>
            {rationsDiffPct ? `${parseFloat(rationsDiffPct) >= 0 ? "+" : ""}${rationsDiffPct}% vs ${MONTHS_ES[prevMonth].toLowerCase()} ${prevYear}` : "Sin mes anterior"}
          </div>
        </div>
        <div className="rounded-[18px] border border-[#EEE3D8] bg-[#FFFDFB] px-[22px] py-5">
          <div className="text-[13px] font-medium text-[#8A7366]">Días cargados</div>
          <div className="mt-1.5 text-[34px] leading-none tabular-nums" style={{ fontFamily: "var(--font-young-serif), serif" }}>
            {daysLoaded}<span className="text-lg text-[#8A7366]">/{workdays}</span>
          </div>
          <div className="mt-2 text-[13px] text-[#8A7366]">{MONTHS_ES[selectedMonth]} {selectedYear}</div>
        </div>
        <div className="rounded-[18px] border border-[#EEE3D8] bg-[#FFFDFB] px-[22px] py-5">
          <div className="text-[13px] font-medium text-[#8A7366]">Grupos completos</div>
          <div className="mt-1.5 text-[34px] leading-none tabular-nums" style={{ fontFamily: "var(--font-young-serif), serif" }}>
            {completeGroupsCount}<span className="text-lg text-[#8A7366]">/{groupCards.length}</span>
          </div>
          <div className="mt-2 text-[13px] text-[#8A7366]">{progressPct.toFixed(1)}% de avance</div>
        </div>
        <a href="#sin-actividad" className="rounded-[18px] border border-[#EEE3D8] bg-[#FFFDFB] px-[22px] py-5 hover:no-underline">
          <div className="text-[13px] font-medium text-[#8A7366]">Sin actividad</div>
          <div className="mt-1.5 text-[34px] leading-none tabular-nums text-[#34201A]" style={{ fontFamily: "var(--font-young-serif), serif" }}>
            {loadingInactive ? "—" : inactiveWorkers.length}
          </div>
          <div className="mt-2 text-[13px] font-semibold text-[#A9412A]">Revisar trabajadores →</div>
        </a>
      </div>

      {/* Month progress bar */}
      <Card>
        <CardContent className="pt-5 pb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <p className="font-semibold">
              {MONTHS_ES[selectedMonth]} {selectedYear} — {progressPct.toFixed(1)}% completado
            </p>
            <span className={`text-sm font-medium ${progressTextColor}`}>
              {completeGroupsCount} de {groupCards.length} grupos completos
            </span>
          </div>
          <div className="w-full h-2.5 bg-[#F3EAE1] rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${progressColor}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {showPastAlert && missingDays > 0 && (
            <p className="text-sm text-[#B4472F] mt-3 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Faltan <strong>{missingDays} día{missingDays > 1 ? "s" : ""}</strong> por cargar para{" "}
              {MONTHS_ES[selectedMonth]}. Fecha límite de entrega: 10 de {MONTHS_ES[deadlineMonth]} {deadlineYear}.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Group cards */}
      {loading ? (
        <div className="text-center py-16 text-muted-foreground">Cargando datos...</div>
      ) : (
        <>
          <div>
            <h2 className="text-[17px] font-bold mb-4 flex items-center gap-2 text-foreground">
              Resumen por grupo
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {groupCards.map((g, i) => {
                const color = groupColor(g.name, i);
                const pct = workdays > 0 ? Math.min(100, (g.daysLoaded / workdays) * 100) : 0;
                return (
                  <Link key={g.id} href={`/groups/${g.id}`}>
                    <Card className="cursor-pointer hover:shadow-md transition-all hover:-translate-y-0.5 h-full overflow-hidden">
                      <CardContent className="pt-4 pb-4">
                        <div className="flex items-start justify-between mb-3 gap-2">
                          <p className="flex items-center gap-2 font-bold text-[15px] leading-snug text-foreground"><span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: color }} />{g.name}</p>
                          {g.isComplete ? (
                            <Badge className="bg-[#E7F0E1] text-[#3F6536] border-0 shrink-0 text-xs">Completo</Badge>
                          ) : (
                            <Badge className="bg-[#FBF0D9] text-[#8A5A12] border-0 shrink-0 text-xs">Pendiente</Badge>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-sm mb-3">
                          <div>
                            <p className="text-xs text-muted-foreground mb-0.5">Pedidos</p>
                            <p className="font-bold text-2xl tabular-nums text-foreground">{g.orderCount.toLocaleString()}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground mb-0.5">Días cargados</p>
                            <p className="font-bold text-2xl text-foreground">
                              {g.daysLoaded}
                              <span className="text-sm font-normal text-muted-foreground">/{workdays}</span>
                            </p>
                          </div>
                        </div>
                        <div className="w-full h-1.5 bg-[#F3EAE1] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: color }}
                          />
                        </div>
                        {Object.keys(g.manualProducts).length > 0 && (
                          <p className="text-[11px] text-muted-foreground mt-2 leading-relaxed">
                            {Object.entries(g.manualProducts).map(([name, qty]) => `${name}: ${qty}`).join("  ·  ")}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Stacked bar chart */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2">
                Pedidos por día — {MONTHS_ES[selectedMonth]} {selectedYear}
              </CardTitle>
              {missingWorkdays.length > 0 && (
                <p className="text-xs text-[#B4472F] flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" />
                  Sin datos: días {missingWorkdays.join(", ")}
                </p>
              )}
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={barData} margin={{ top: 4, right: 8, left: -10, bottom: 0 }} barSize={14}>
                  <CartesianGrid vertical={false} stroke="#F3EAE1" />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: "#8A7366" }} tickLine={false} axisLine={{ stroke: "#EADDD1" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#8A7366" }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #EEE3D8", fontSize: 12 }} cursor={{ fill: "#FBEDE4" }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {groups.map((g, i) => (
                    <Bar
                      key={g.id}
                      dataKey={g.name}
                      stackId="a"
                      fill={groupColor(g.name, i)}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Line chart: comparison */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <CardTitle className="flex items-center gap-2">
                  Acumulado del mes vs anterior
                </CardTitle>
                <div className="text-xs space-y-0.5 text-right">
                  <p>
                    <span className="font-semibold" style={{ color: "#C24E33" }}>
                      {MONTHS_ES[selectedMonth]} {selectedYear}:
                    </span>{" "}
                    {totalCurrent.toLocaleString()} pedidos
                  </p>
                  <p>
                    <span className="font-semibold text-[#A8958A]">
                      {MONTHS_ES[prevMonth]} {prevYear}:
                    </span>{" "}
                    {totalPrev.toLocaleString()} pedidos
                    {diffPct && (
                      <span className={parseFloat(diffPct) >= 0 ? "text-[#3F6536] ml-1" : "text-[#B4472F] ml-1"}>
                        ({parseFloat(diffPct) >= 0 ? "+" : ""}{diffPct}%)
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={lineData} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#F3EAE1" />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: "#8A7366" }} tickLine={false} axisLine={{ stroke: "#EADDD1" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#8A7366" }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #EEE3D8", fontSize: 12 }} cursor={{ fill: "#FBEDE4" }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line
                    type="monotone"
                    dataKey="current"
                    name={`${MONTHS_ES[selectedMonth]} ${selectedYear}`}
                    stroke="#C24E33"
                    strokeWidth={2.5}
                    dot={false}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="previous"
                    name={`${MONTHS_ES[prevMonth]} ${prevYear}`}
                    stroke="#C9B3A5"
                    strokeWidth={2}
                    dot={false}
                    strokeDasharray="5 3"
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Inactive workers */}
          <div>
            <div id="sin-actividad" className="flex flex-wrap items-center justify-between gap-4 mb-4 scroll-mt-6">
              <h2 className="text-[17px] font-bold flex items-center gap-2">
                Trabajadores sin actividad
                {filteredInactiveWorkers.length > 0 && (
                  <Badge variant="secondary">{filteredInactiveWorkers.length}</Badge>
                )}
              </h2>
              <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
                <select
                  value={inactiveGroupFilter}
                  onChange={(e) => setInactiveGroupFilter(e.target.value)}
                  className="h-9 rounded-[10px] border border-input px-2.5 text-sm bg-white"
                >
                  <option value="">Todos los grupos</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
                <span>·</span>
                <span>Sin pedidos en los últimos</span>
                <select
                  value={inactiveMonths}
                  onChange={(e) => setInactiveMonths(Number(e.target.value))}
                  className="h-9 rounded-[10px] border border-input px-2.5 text-sm bg-white"
                >
                  {[1, 2, 3, 4, 5, 6, 12].map((n) => (
                    <option key={n} value={n}>{n} {n === 1 ? "mes" : "meses"}</option>
                  ))}
                </select>
              </div>
            </div>

            {loadingInactive ? (
              <div className="text-center py-8 text-muted-foreground text-sm">Cargando...</div>
            ) : inactiveError ? (
              <Card>
                <CardContent className="py-8 text-center text-[#B4472F] text-sm">
                  No se pudo calcular la actividad: {inactiveError}. Verifica que la función
                  worker_last_orders exista en Supabase (supabase-worker-last-order.sql).
                </CardContent>
              </Card>
            ) : inactiveWorkers.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-muted-foreground text-sm">
                  <CheckCircle className="h-8 w-8 text-[#5F8A55] mx-auto mb-2" />
                  Todos los trabajadores tienen actividad reciente
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {Object.entries(inactiveByGroup).map(([groupName, ws]) => (
                  <Card key={groupName}>
                    <CardHeader className="pb-2 pt-4">
                      <CardTitle className="text-sm text-muted-foreground font-semibold">
                        {groupName} — {ws.length} trabajador{ws.length !== 1 ? "es" : ""}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0 pb-3">
                      <div className="divide-y divide-border">
                        {ws.map((w) => (
                          <div key={w.id} className="flex items-center justify-between py-2">
                            <div>
                              <p className="text-sm font-medium">{w.full_name}</p>
                              <p className="text-xs text-muted-foreground font-mono">{w.doc_number}</p>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {w.lastOrder
                                ? `Último pedido: ${formatOrderDate(w.lastOrder)}`
                                : "Nunca"}
                            </p>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
