"use client";

import React from "react";
import { AlertCircle, CheckCircle } from "lucide-react";

const MONTHS_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

/** Dashboard's year range (2026–2035). */
export const PERIOD_YEARS = Array.from({ length: 10 }, (_, i) => 2026 + i);

interface PeriodSelectorProps {
  year: number;
  month: number; // 1–12
  onChange: (year: number, month: number) => void;
  /** Loaded percentage of the month (0–100, 1 decimal). */
  progressPct: number;
  /** Years offered in the year dropdown. Defaults to the Dashboard's range. */
  years?: number[];
}

/**
 * Month selector shared by the Dashboard and the ILM group grid:
 * "N% cargado" pill + month dropdown + year dropdown.
 */
export function PeriodSelector({ year, month, onChange, progressPct, years = PERIOD_YEARS }: PeriodSelectorProps) {
  const complete = progressPct >= 100;
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={`flex items-center gap-1.5 rounded-full px-3 py-[7px] text-[13px] font-semibold ${
          complete ? "bg-[#E7F0E1] text-[#3F6536]" : "bg-[#FBF0D9] text-[#8A5A12]"
        }`}
      >
        {complete ? <CheckCircle className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
        {complete ? "Mes completo" : `${progressPct.toFixed(1)}% cargado`}
      </span>
      <select
        value={month}
        onChange={(e) => onChange(year, Number(e.target.value))}
        className="h-10 rounded-xl border border-[#E6D8CB] px-3 text-sm font-semibold bg-[#FFFDFB]"
        aria-label="Mes"
      >
        {MONTHS_ES.map((name, i) => (
          <option key={i + 1} value={i + 1}>{name}</option>
        ))}
      </select>
      <select
        value={year}
        onChange={(e) => onChange(Number(e.target.value), month)}
        className="h-10 rounded-xl border border-[#E6D8CB] px-3 text-sm font-semibold bg-[#FFFDFB]"
        aria-label="Año"
      >
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  );
}
