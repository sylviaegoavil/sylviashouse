"use client";

import React from "react";
import type { UploadConfig, UploadMode } from "@/lib/types";

interface UploadModeSelectorProps {
  config: UploadConfig;
  onChange: (config: UploadConfig) => void;
}

/** Local YYYY-MM-DD for today. */
function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatLongDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("es-PE", { day: "numeric", month: "long" });
}

const MODES: { value: UploadMode; label: string }[] = [
  { value: "full_file", label: "Archivo completo" },
  { value: "specific_day", label: "Solo hoy" },
  { value: "date_range", label: "Rango de fechas" },
];

const dateInputClass =
  "h-10 rounded-[10px] border border-input bg-white px-3 text-sm text-[#34201A] outline-none focus:border-[#D9583C]";

export function UploadModeSelector({ config, onChange }: UploadModeSelectorProps) {
  const handleModeChange = (mode: UploadMode) => {
    if (mode === "specific_day") {
      // "Solo hoy" defaults the day to today; it can still be changed below.
      onChange({ ...config, mode, specificDate: config.specificDate || todayISO() });
    } else {
      onChange({ ...config, mode });
    }
  };

  const isToday = config.specificDate === todayISO();

  let description: React.ReactNode;
  if (config.mode === "full_file") {
    description = "Procesa todo el chat. Los pedidos ya registrados se detectan como duplicados.";
  } else if (config.mode === "specific_day") {
    description = config.specificDate
      ? `Procesa únicamente los mensajes ${isToday ? "de hoy, " : "del "}${formatLongDate(config.specificDate)}.`
      : "Procesa únicamente los mensajes de un día.";
  } else {
    description = "Elige desde y hasta qué día procesar.";
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex w-fit flex-wrap rounded-xl bg-[#F4ECE4] p-[3px]">
        {MODES.map((m) => {
          const active = config.mode === m.value;
          return (
            <button
              key={m.value}
              type="button"
              onClick={() => handleModeChange(m.value)}
              className={`h-[34px] rounded-[9px] px-3.5 text-[13px] font-semibold text-[#34201A] transition-colors ${
                active ? "bg-white shadow-[0_1px_2px_rgba(52,32,26,0.12)]" : "hover:bg-white/50"
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>
      <p className="m-0 text-[13px] text-[#6E5A50]">{description}</p>

      {config.mode === "specific_day" && (
        <label className="flex w-fit flex-col gap-1 text-[12px] font-semibold text-[#8A7366]">
          Día
          <input
            type="date"
            className={dateInputClass}
            value={config.specificDate || ""}
            onChange={(e) => onChange({ ...config, specificDate: e.target.value })}
          />
        </label>
      )}

      {config.mode === "date_range" && (
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-[12px] font-semibold text-[#8A7366]">
            Desde
            <input
              type="date"
              className={dateInputClass}
              value={config.startDate || ""}
              onChange={(e) => onChange({ ...config, startDate: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-semibold text-[#8A7366]">
            Hasta
            <input
              type="date"
              className={dateInputClass}
              value={config.endDate || ""}
              onChange={(e) => onChange({ ...config, endDate: e.target.value })}
            />
          </label>
        </div>
      )}
    </div>
  );
}
