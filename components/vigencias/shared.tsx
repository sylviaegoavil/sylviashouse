"use client";

import React from "react";
import {
  FileSignature, HeartPulse, PiggyBank, ShieldCheck, Siren, Gavel, Leaf, HardHat,
  Stethoscope, Car, FileText,
} from "lucide-react";
import { FONT } from "@/lib/design-tokens";
import type { DocIconKey } from "@/lib/documentos";

/** Lucide equivalents of the design's Material Symbols per document type. */
const ICONS: Record<DocIconKey, React.ElementType> = {
  contrato: FileSignature,
  salud: HeartPulse,
  pension: PiggyBank,
  vida: ShieldCheck,
  policiales: Siren,
  penales: Gavel,
  ambiente: Leaf,
  sso: HardHat,
  examen: Stethoscope,
  soat: Car,
  otro: FileText,
};

export function DocIcon({ icon, className, style }: { icon: DocIconKey; className?: string; style?: React.CSSProperties }) {
  const Icon = ICONS[icon];
  return <Icon className={className} style={style} />;
}

export const serif: React.CSSProperties = { fontFamily: FONT.serif };
export const mono: React.CSSProperties = { fontFamily: FONT.mono };

/** Segmented control (design: light track, white active pill). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  dark = false,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** Dark active pill on a card-colored track (design "A · Lista / B · Calendario"). */
  dark?: boolean;
}) {
  return (
    <div
      className="flex flex-wrap rounded-xl p-[3px]"
      style={dark ? { background: "#FFFDFB", border: "1px solid #E2D3C5" } : { background: "#F1E7DD" }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className="h-[32px] rounded-[9px] px-3 text-[13px] font-semibold transition-colors"
            style={
              dark
                ? { background: active ? "#34201A" : "transparent", color: active ? "#FFF6EE" : "#4A342B" }
                : { background: active ? "#FFFFFF" : "transparent", boxShadow: active ? "0 1px 3px rgba(43,26,20,0.15)" : "none", color: "#34201A" }
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export const inputCls =
  "h-[42px] w-full rounded-xl border border-[#E2D3C5] bg-white px-3 text-[14px] font-normal text-[#34201A] outline-none focus:border-[#D9583C] focus:shadow-[0_0_0_3px_#FCE4D8]";

export const sectionLabelCls = "text-[12px] font-bold uppercase tracking-[0.08em] text-[#8A7366]";
