"use client";

import { previousMonth, shiftMonth } from "@/lib/utils";
import React, { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { createBrowserSupabaseClient } from "@/lib/supabase";

// Defaults: main month (B) = previous month; comparison month (A) = the month
// before B, same "A is the month before B" relation as before. Shared helpers.
const DEFAULT_B = previousMonth();
const DEFAULT_A = shiftMonth(DEFAULT_B, -1);

const MONTHS = [
  { value: 1, label: "Ene" }, { value: 2, label: "Feb" },
  { value: 3, label: "Mar" }, { value: 4, label: "Abr" },
  { value: 5, label: "May" }, { value: 6, label: "Jun" },
  { value: 7, label: "Jul" }, { value: 8, label: "Ago" },
  { value: 9, label: "Set" }, { value: 10, label: "Oct" },
  { value: 11, label: "Nov" }, { value: 12, label: "Dic" },
];

const FULL_MONTHS = [
  "", "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const GROUP_COLORS = ["#C24E33", "#6E3B2C", "#E2B566", "#7FA36F", "#5B7C93", "#A9668E"];

interface ChartPoint {
  day: number;
  [group: string]: number;
}

interface Group { id: string; name: string; excel_group: string; }

export default function ComparePage() {
  const [monthA, setMonthA] = useState(Number(DEFAULT_A.slice(5, 7)));
  const [yearA, setYearA] = useState(Number(DEFAULT_A.slice(0, 4)));
  const [monthB, setMonthB] = useState(Number(DEFAULT_B.slice(5, 7)));
  const [yearB, setYearB] = useState(Number(DEFAULT_B.slice(0, 4)));
  const [groups, setGroups] = useState<Group[]>([]);
  const [dataA, setDataA] = useState<ChartPoint[]>([]);
  const [dataB, setDataB] = useState<ChartPoint[]>([]);
  const [totalsA, setTotalsA] = useState<Record<string, number>>({});
  const [totalsB, setTotalsB] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadGroups() {
      const supabase = createBrowserSupabaseClient();
      const { data } = await supabase.from("groups").select("id, name, excel_group").order("name");
      setGroups(data || []);
    }
    loadGroups();
  }, []);

  async function loadMonthData(year: number, month: number): Promise<{ points: ChartPoint[]; totals: Record<string, number> }> {
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

    const supabase = createBrowserSupabaseClient();
    const _all: { group_id: string; order_date: string }[] = [];
    {
      const PAGE = 1000;
      let from = 0;
      while (true) {
        const { data: chunk } = await supabase
          .from("orders")
          .select("group_id, order_date")
          .gte("order_date", startDate)
          .lte("order_date", endDate)
          .range(from, from + PAGE - 1);
        if (chunk) _all.push(...chunk);
        if (!chunk || chunk.length < PAGE) break;
        from += PAGE;
      }
    }
    const orders = _all;

    const points: ChartPoint[] = [];
    const totals: Record<string, number> = {};

    for (let d = 1; d <= lastDay; d++) {
      const ds = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const point: ChartPoint = { day: d };
      for (const g of groups) {
        const count = (orders || []).filter((o) => o.group_id === g.id && o.order_date === ds).length;
        point[g.name] = count;
        totals[g.name] = (totals[g.name] || 0) + count;
      }
      points.push(point);
    }
    return { points, totals };
  }

  useEffect(() => {
    if (!groups.length) return;
    setLoading(true);
    Promise.all([
      loadMonthData(yearA, monthA),
      loadMonthData(yearB, monthB),
    ]).then(([a, b]) => {
      setDataA(a.points);
      setTotalsA(a.totals);
      setDataB(b.points);
      setTotalsB(b.totals);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, monthA, yearA, monthB, yearB]);

  const MonthPicker = ({ month, year, onMonthChange, onYearChange }: { month: number; year: number; onMonthChange: (v: number) => void; onYearChange: (v: number) => void; }) => (
    <div className="flex gap-2">
      <select value={month} onChange={(e) => onMonthChange(Number(e.target.value))}
        className="rounded-[10px] border border-input px-2 py-1.5 text-sm">
        {MONTHS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
      </select>
      <select value={year} onChange={(e) => onYearChange(Number(e.target.value))}
        className="rounded-[10px] border border-input px-2 py-1.5 text-sm">
        {Array.from({ length: 12 }, (_, i) => 2024 + i).map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-12 sm:pt-10 sm:pb-24">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight mb-1">Comparador Mensual</h1>
        <p className="mt-1.5 text-[15px] text-[#6E5A50]">Compara la evolución de pedidos entre dos meses.</p>
      </div>

      {/* Period selectors */}
      <div className="grid sm:grid-cols-2 gap-4 mb-8">
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#A8958A] mb-2">Mes A</p>
            <MonthPicker month={monthA} year={yearA} onMonthChange={setMonthA} onYearChange={setYearA} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#A8958A] mb-2">Mes B</p>
            <MonthPicker month={monthB} year={yearB} onMonthChange={setMonthB} onYearChange={setYearB} />
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <div className="text-center py-16 text-muted-foreground">Cargando...</div>
      ) : (
        <>
          {/* Totals comparison */}
          <Card className="mb-8">
            <CardHeader><CardTitle className="text-base">Totales por grupo</CardTitle></CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#EADDD1] text-[11px] uppercase tracking-[0.04em] text-[#8A7366]">
                      <th className="text-left py-2.5 font-semibold">Grupo</th>
                      <th className="text-right py-2.5 font-semibold">{FULL_MONTHS[monthA]} {yearA}</th>
                      <th className="text-right py-2.5 font-semibold">{FULL_MONTHS[monthB]} {yearB}</th>
                      <th className="text-right py-2.5 font-semibold">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => {
                      const a = totalsA[g.name] || 0;
                      const b = totalsB[g.name] || 0;
                      const diff = b - a;
                      return (
                        <tr key={g.id} className="border-b border-[#F3EAE1] last:border-0">
                          <td className="py-3 font-semibold">{g.name}</td>
                          <td className="py-3 text-right tabular-nums">{a}</td>
                          <td className="py-3 text-right tabular-nums">{b}</td>
                          <td className={`py-3 text-right font-bold tabular-nums ${diff > 0 ? "text-[#3F6536]" : diff < 0 ? "text-[#B4472F]" : "text-muted-foreground"}`}>
                            {diff > 0 ? "+" : ""}{diff}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Charts */}
          {[
            { label: `${FULL_MONTHS[monthA]} ${yearA}`, data: dataA },
            { label: `${FULL_MONTHS[monthB]} ${yearB}`, data: dataB },
          ].map(({ label, data }) => (
            <Card key={label} className="mb-6">
              <CardHeader><CardTitle className="text-base">{label}</CardTitle></CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={data} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
                    <CartesianGrid vertical={false} stroke="#F3EAE1" />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#8A7366" }} tickLine={false} axisLine={{ stroke: "#EADDD1" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#8A7366" }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #EEE3D8", fontSize: 12 }} cursor={{ fill: "#FBEDE4" }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {groups.map((g, i) => (
                      <Bar key={g.id} dataKey={g.name} fill={GROUP_COLORS[i % GROUP_COLORS.length]} stackId="a" />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
