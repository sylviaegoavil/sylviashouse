"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Upload, Users, LayoutGrid, FileSpreadsheet, FileText, UserCog, ChevronRight, ArrowRight,
  CheckCircle2, Clock, TrendingUp, TrendingDown, Minus, Loader2,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { groupColor } from "@/lib/design-tokens";
import { previousMonth, shiftMonth } from "@/lib/utils";
import { productionDinnersByDay, sumProductionDinners } from "@/lib/production-dinners";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from "recharts";

interface HomeGroup {
  id: string;
  name: string;
}

/** Load status of one group, based on service dates (order_date), not on upload time. */
interface GroupLoadStatus {
  /** Last order_date with orders ("YYYY-MM-DD"), or null if the group has none. */
  lastServiceDate: string | null;
  /** First day before today that is neither loaded nor marked "sin pedidos"; null = al día. */
  behindSince: string | null;
}

interface MonthStats {
  /** "YYYY-MM" shown on the card (previous month). */
  month: string;
  /** "YYYY-MM" it is compared against (the month before). */
  compareMonth: string;
  current: number;
  previous: number;
}

const MONTHS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** First and last day ("YYYY-MM-DD") of a "YYYY-MM" month. */
function monthRange(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, "0")}`];
}

/** "noviembre" from "2026-11". */
function monthName(month: string): string {
  return MONTHS_ES[Number(month.slice(5, 7)) - 1];
}

/** Local "YYYY-MM-DD" of a date. */
function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "YYYY-MM-DD" one day after the given one. */
function nextDateKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return toDateKey(new Date(y, m - 1, d + 1));
}

/** "1 dic" from "2026-12-01". */
function shortDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-PE", { day: "numeric", month: "short" });
}

/**
 * Al día / atrasado per group. Today never counts (its orders are usually
 * uploaded later). From the day after the group's last service day (last
 * order_date) up to yesterday, every day must be marked as "sin pedidos"
 * (no_order_days); the first one that isn't is the date the group is behind since.
 */
async function loadGroupStatuses(groupIds: string[], today: Date): Promise<Map<string, GroupLoadStatus>> {
  const supabase = createBrowserSupabaseClient();
  const yesterday = toDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));

  const lastDates = await Promise.all(
    groupIds.map(async (id) => {
      const { data, error } = await supabase
        .from("orders")
        .select("order_date")
        .eq("group_id", id)
        .order("order_date", { ascending: false })
        .limit(1);
      if (error) throw error;
      return [id, (data?.[0]?.order_date as string | undefined) ?? null] as const;
    })
  );

  // "Sin pedidos" days between the oldest last service day and yesterday.
  const known = lastDates.map(([, d]) => d).filter((d): d is string => d !== null);
  const noOrderDays = new Map<string, Set<string>>();
  if (known.length > 0) {
    const from = known.reduce((a, b) => (a < b ? a : b));
    const { data, error } = await supabase
      .from("no_order_days")
      .select("group_id, no_order_date")
      .in("group_id", groupIds)
      .gt("no_order_date", from)
      .lte("no_order_date", yesterday);
    if (error) throw error;
    for (const r of data ?? []) {
      if (!noOrderDays.has(r.group_id)) noOrderDays.set(r.group_id, new Set());
      noOrderDays.get(r.group_id)!.add(r.no_order_date);
    }
  }

  const result = new Map<string, GroupLoadStatus>();
  for (const [id, last] of lastDates) {
    let behindSince: string | null = null;
    if (last === null) {
      behindSince = null; // no orders at all: shown as atrasado without a date
    } else {
      const marked = noOrderDays.get(id) ?? new Set<string>();
      for (let d = nextDateKey(last); d <= yesterday; d = nextDateKey(d)) {
        if (!marked.has(d)) { behindSince = d; break; }
      }
    }
    result.set(id, { lastServiceDate: last, behindSince });
  }
  return result;
}

interface DailyRations {
  day: number;
  value: number;
}

/** order_date of every `orders` row of the given groups between two dates (paged, 1000 per request). */
async function orderDatesOf(groupIds: string[], from: string, to: string): Promise<string[]> {
  if (groupIds.length === 0) return [];
  const supabase = createBrowserSupabaseClient();
  const PAGE = 1000;
  const dates: string[] = [];
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await supabase
      .from("orders")
      .select("order_date")
      .in("group_id", groupIds)
      .gte("order_date", from)
      .lte("order_date", to)
      .order("id", { ascending: true }) // stable order so pages don't skip/repeat rows
      .range(start, start + PAGE - 1);
    if (error) throw error;
    for (const row of data ?? []) dates.push(row.order_date);
    if (!data || data.length < PAGE) return dates;
  }
}

/** Number of `orders` rows of the given groups between two dates (inclusive). */
async function countOrders(groupIds: string[], from: string, to: string): Promise<number> {
  if (groupIds.length === 0) return 0;
  const supabase = createBrowserSupabaseClient();
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .in("group_id", groupIds)
    .gte("order_date", from)
    .lte("order_date", to);
  if (error) throw error;
  return count ?? 0;
}

interface NavCard {
  href: string;
  title: string;
  description: string;
  icon: React.ElementType;
  color: "primary" | "gold";
}

const ADMIN_CARDS: NavCard[] = [
  {
    href: "/upload",
    title: "Subir TXT",
    description: "Sube los archivos TXT exportados de WhatsApp para procesar los pedidos del día",
    icon: Upload,
    color: "primary",
  },
  {
    href: "/workers",
    title: "Trabajadores",
    description: "Gestiona el listado de trabajadores por grupo, importa desde Excel o agrega manualmente",
    icon: Users,
    color: "gold",
  },
  {
    href: "/groups",
    title: "Pedidos",
    description: "Consulta la grilla de pedidos mensual por grupo con totales diarios",
    icon: LayoutGrid,
    color: "primary",
  },
  {
    href: "/reports",
    title: "Reportes",
    description: "Exporta los reportes mensuales en Excel para APT, Producción y Patio",
    icon: FileSpreadsheet,
    color: "gold",
  },
  {
    href: "/cotizaciones",
    title: "Cotizaciones",
    description: "Genera y gestiona cotizaciones para clientes con PDF descargable",
    icon: FileText,
    color: "primary",
  },
];

const READONLY_CARDS: NavCard[] = [
  {
    href: "/personal",
    title: "Personal",
    description: "Consulta tu información personal y el estado de tus pedidos",
    icon: UserCog,
    color: "gold",
  },
  {
    href: "/groups",
    title: "Pedidos",
    description: "Consulta la grilla de pedidos mensual por grupo con totales diarios",
    icon: LayoutGrid,
    color: "primary",
  },
  {
    href: "/reports",
    title: "Reportes",
    description: "Descarga los reportes mensuales de pedidos",
    icon: FileSpreadsheet,
    color: "gold",
  },
];

export default function HomePage() {
  const { profile, loading } = useAuth();
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    supabase
      .from("company_settings")
      .select("logo_url")
      .limit(1)
      .single()
      .then(({ data }) => { setLogoUrl(data?.logo_url ?? null); }, () => {});
  }, []);

  const role = profile?.role ?? "readonly";
  const isAdmin = role === "super_admin" || role === "client_admin";
  const cards = isAdmin ? ADMIN_CARDS : READONLY_CARDS;

  const [groups, setGroups] = useState<HomeGroup[] | null>(null);
  const [statuses, setStatuses] = useState<Map<string, GroupLoadStatus> | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [stats, setStats] = useState<MonthStats | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [daily, setDaily] = useState<DailyRations[] | null>(null);

  // Groups of the selected client (same endpoint the grid and Subir TXT use).
  useEffect(() => {
    if (loading || !profile) return;
    fetch("/api/groups")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setGroups(Array.isArray(data) ? data : []))
      .catch(() => setGroups([]));
  }, [loading, profile]);

  // "Cargas" (admins only): al día / atrasado per group from service dates, read-only.
  useEffect(() => {
    if (!isAdmin || !groups) return;
    loadGroupStatuses(groups.map((g) => g.id), new Date())
      .then(setStatuses)
      .catch(() => setStatusError(true));
  }, [isAdmin, groups]);

  // "Raciones del mes": the PREVIOUS month by default (same helper as the
  // Dashboard and Reportes), full month vs. the full month before it.
  // Counted like the Dashboard: every row in `orders` of the client's groups.
  useEffect(() => {
    if (!groups) return;
    const ids = groups.map((g) => g.id);
    const month = previousMonth();
    const compareMonth = shiftMonth(month, -1);
    // Raciones = orders + production dinners (manual product, see lib/production-dinners).
    const supabase = createBrowserSupabaseClient();
    const rations = (m: string) =>
      Promise.all([countOrders(ids, ...monthRange(m)), sumProductionDinners(supabase, ids, ...monthRange(m))])
        .then(([orders, dinners]) => orders + dinners);
    Promise.all([rations(month), rations(compareMonth)])
      .then(([current, previous]) => setStats({ month, compareMonth, current, previous }))
      .catch(() => setStatsError(true));

    // Area chart: raciones per day of the same month (orders + production dinners).
    // Every day of the month is present; a day without data is 0.
    const [from, to] = monthRange(month);
    Promise.all([orderDatesOf(ids, from, to), productionDinnersByDay(supabase, ids, from, to)])
      .then(([orderDates, dinners]) => {
        const days = Number(to.slice(8, 10));
        const perDay = Array.from({ length: days }, (_, i) => ({ day: i + 1, value: 0 }));
        for (const d of orderDates) perDay[Number(d.slice(8, 10)) - 1].value += 1;
        for (const [d, qty] of Object.entries(dinners)) perDay[Number(d.slice(8, 10)) - 1].value += qty;
        setDaily(perDay);
      })
      .catch(() => setDaily(null));
  }, [groups]);

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] ?? "";
  const dateLabel = now.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Cargando...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-12 sm:pt-10 sm:pb-24 flex flex-col gap-7">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex items-end gap-5">
          {logoUrl && (
            <Image
              src={logoUrl}
              alt="Sylvia's House"
              height={88}
              width={88}
              className="hidden sm:block h-[88px] w-auto object-contain"
              priority
              unoptimized
            />
          )}
          <div>
            <div className="text-[13px] font-semibold tracking-[0.04em] text-[#B4472F] first-letter:uppercase">{dateLabel}</div>
            <h1 className="mt-2" style={{ fontSize: "clamp(34px, 4vw, 52px)", lineHeight: 1.05 }}>
              {greeting}{firstName ? `, ${firstName}` : ""}.
            </h1>
            <p className="mt-2.5 text-[17px] text-[#6E5A50]">
              Sistema de gestión de pedidos de Sylvia&apos;s House.
            </p>
          </div>
        </div>
        {isAdmin && (
          <div className="flex gap-2.5">
            <Link
              href="/cotizaciones"
              className="flex h-11 items-center gap-2 rounded-xl border border-[#E2D3C5] bg-[#FFFDFB] px-[18px] text-sm font-semibold text-[#34201A] hover:bg-[#FBF2EA] hover:no-underline"
            >
              <FileText className="h-5 w-5" /> Nueva cotización
            </Link>
            <Link
              href="/upload"
              className="flex h-11 items-center gap-2 rounded-xl bg-[#C24E33] px-[18px] text-sm font-semibold text-white hover:bg-[#A9412A] hover:text-white hover:no-underline"
            >
              <Upload className="h-5 w-5" /> Subir TXT
            </Link>
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* Left: "Cargas" for admins; the access list for read-only users */}
        {isAdmin ? (
          <LoadStatusPanel groups={groups} statuses={statuses} error={statusError} />
        ) : (
          <AccessList cards={cards} />
        )}

        <MonthOrdersCard stats={stats} error={statsError} daily={daily} />
      </div>

      {isAdmin && <AccessList cards={cards} twoColumns />}
    </div>
  );
}

// ─── Blocks ──────────────────────────────────────────────────────────────────

function AccessList({ cards, twoColumns = false }: { cards: NavCard[]; twoColumns?: boolean }) {
  return (
    <div className="rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB] p-6">
      <h2 className="mb-3 text-[17px] font-bold">Accesos</h2>
      <div className={twoColumns ? "grid gap-x-8 md:grid-cols-2" : ""}>
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              className="group flex items-center gap-3.5 border-t border-[#F3EAE1] py-3.5 hover:no-underline"
            >
              <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] bg-[#FCE9DF] text-[#C24E33]">
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-[#34201A]">{card.title}</span>
                <span className="block text-[13px] text-[#6E5A50]">{card.description}</span>
              </span>
              <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[#B8A395] transition-transform group-hover:translate-x-0.5" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function LoadStatusPanel({
  groups,
  statuses,
  error,
}: {
  groups: HomeGroup[] | null;
  statuses: Map<string, GroupLoadStatus> | null;
  error: boolean;
}) {
  const ready = groups !== null && statuses !== null;
  const rows = (groups ?? []).map((g) => {
    const s = statuses?.get(g.id);
    const last = s?.lastServiceDate ?? null;
    // A group with no orders at all is also behind (no date to show).
    const behind = !last || s?.behindSince != null;
    return { group: g, last, behind, since: s?.behindSince ?? null };
  });
  const behindCount = rows.filter((r) => r.behind).length;

  let subtitle: string;
  if (error) subtitle = "No se pudo revisar el estado de las cargas.";
  else if (!ready) subtitle = "Revisando cargas…";
  else if (rows.length === 0) subtitle = "No hay grupos configurados.";
  else if (behindCount === 0) subtitle = "Todos los grupos al día";
  else subtitle = `${behindCount} ${behindCount === 1 ? "grupo atrasado" : "grupos atrasados"}`;

  return (
    <div className="rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB] p-6">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-[17px] font-bold">Cargas</h2>
          <p className={`mt-0.5 text-[13px] ${ready && behindCount > 0 ? "font-semibold text-[#A9412A]" : "text-[#6E5A50]"}`}>
            {subtitle}
          </p>
        </div>
        {ready && rows.length > 0 && (
          <span className="text-[13px] text-[#6E5A50]">
            {rows.length - behindCount} de {rows.length} al día · hasta ayer
          </span>
        )}
      </div>

      {error ? null : !ready ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-[#C24E33]" />
        </div>
      ) : (
        rows.map(({ group, last, behind, since }) => (
          <div key={group.id} className="flex items-center gap-3.5 border-t border-[#F3EAE1] py-3">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: groupColor(group.name) }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-[#34201A]">{group.name}</span>
              <span className="block text-[12.5px] text-[#8A7366]">
                {last ? `Última carga: ${shortDate(last)}` : "Sin cargas registradas"}
              </span>
            </span>
            {behind ? (
              <Link
                href="/upload"
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#FCE9DF] px-2.5 py-1 text-[12px] font-semibold text-[#A9412A] hover:bg-[#F8DACB] hover:no-underline"
              >
                <Clock className="h-3.5 w-3.5" /> Atrasado{since ? ` desde ${shortDate(since)}` : ""}
              </Link>
            ) : (
              <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#EAF4EA] px-2.5 py-1 text-[12px] font-semibold text-[#3F7A46]">
                <CheckCircle2 className="h-3.5 w-3.5" /> Al día
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}

/**
 * Area chart of raciones per day (single series: no legend, no grid, no Y axis).
 * Y starts at 0 so a day without data drops to the baseline instead of being hidden.
 * A subtle baseline with a few day ticks gives the X scale.
 */
function RationsChart({ data, month }: { data: DailyRations[]; month: string }) {
  const lastDay = data.length;
  const ticks = [1, 8, 15, 22, 29].filter((d) => d <= lastDay);
  return (
    <div className="mt-5 min-w-0">
      <div className="mb-2 text-[12px] text-[#D9C4B6]">Raciones por día</div>
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
            <defs>
              <linearGradient id="rationsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F3D9C6" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#F3D9C6" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <XAxis
              dataKey="day"
              ticks={ticks}
              interval={0}
              axisLine={{ stroke: "#5A4237" }}
              tickLine={false}
              tick={{ fill: "#A8958A", fontSize: 11 }}
              tickMargin={6}
              height={22}
            />
            <YAxis hide domain={[0, "dataMax"]} />
            <Tooltip
              cursor={{ stroke: "#8A7366", strokeWidth: 1 }}
              isAnimationActive={false}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as DailyRations;
                return (
                  <div className="rounded-lg bg-[#FFF6EE] px-2.5 py-1.5 text-[12px] text-[#34201A] shadow-md">
                    <span className="font-semibold">{p.day} {monthName(month).slice(0, 3)}</span>
                    {" · "}
                    {p.value.toLocaleString("es-PE")} raciones
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke="#F3D9C6"
              strokeWidth={2}
              fill="url(#rationsFill)"
              dot={false}
              activeDot={{ r: 4, fill: "#FFF6EE", stroke: "#2B1A14", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function MonthOrdersCard({
  stats,
  error,
  daily,
}: {
  stats: MonthStats | null;
  error: boolean;
  daily: DailyRations[] | null;
}) {
  let pct: number | null = null;
  if (stats && stats.previous > 0) pct = ((stats.current - stats.previous) / stats.previous) * 100;
  // One decimal, same as the Dashboard KPI (toFixed(1)), so both show the same value.
  const pctText = pct === null ? null : pct.toFixed(1);
  const rounded = pctText === null ? null : parseFloat(pctText);
  const TrendIcon = rounded === null || rounded === 0 ? Minus : rounded > 0 ? TrendingUp : TrendingDown;
  const trendColor = rounded === null || rounded === 0 ? "#D9C4B6" : rounded > 0 ? "#9FD6A5" : "#F4A58F";

  return (
    <Link
      href="/dashboard"
      className="flex flex-col rounded-[20px] bg-[#2B1A14] p-6 text-[#FFF6EE] hover:no-underline hover:text-[#FFF6EE]"
    >
      <div className="text-[13px] text-[#D9C4B6]">Raciones del mes</div>

      {error ? (
        <p className="mt-3 text-[14px] text-[#E9DCD3]">No se pudo cargar el conteo de raciones.</p>
      ) : !stats ? (
        <Loader2 className="mt-4 h-6 w-6 animate-spin text-[#D9C4B6]" />
      ) : (
        <>
          <div
            className="mt-1.5 text-[52px] leading-none tabular-nums"
            style={{ fontFamily: "var(--font-young-serif), serif" }}
          >
            {stats.current.toLocaleString("es-PE")}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px]">
            <span className="font-semibold text-[#FFF6EE] first-letter:uppercase">
              {monthName(stats.month)} {stats.month.slice(0, 4)}
            </span>
            <span className="text-[#8A7366]">·</span>
            <span className="flex items-center gap-1.5 font-semibold" style={{ color: trendColor }}>
              <TrendIcon className="h-4 w-4" />
              {rounded === null
                ? `Sin datos de ${monthName(stats.compareMonth)}`
                : `${rounded >= 0 ? "+" : ""}${pctText}% vs. ${monthName(stats.compareMonth)}`}
            </span>
          </div>
          {stats.previous > 0 && (
            <p className="mt-1 text-[12.5px] text-[#D9C4B6]">
              {monthName(stats.compareMonth).replace(/^./, (c) => c.toUpperCase())} {stats.compareMonth.slice(0, 4)}:{" "}
              {stats.previous.toLocaleString("es-PE")} raciones
            </p>
          )}
          {daily && <RationsChart data={daily} month={stats.month} />}
        </>
      )}

      <div className="mt-auto flex items-center gap-1 pt-6 text-[13px] font-semibold">
        Ver dashboard <ArrowRight className="h-4 w-4" />
      </div>
    </Link>
  );
}
