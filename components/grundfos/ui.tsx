"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { C, FONT } from "@/lib/design-tokens";
import { useAuth } from "@/components/AuthProvider";

export const serif: React.CSSProperties = { fontFamily: FONT.serif };
export const mono: React.CSSProperties = { fontFamily: FONT.mono };

export const inputCls =
  "h-[38px] w-full rounded-[10px] border border-[#E2D3C5] bg-white px-3 text-[14px] text-[#34201A] outline-none focus:border-[#D9583C] focus:shadow-[0_0_0_3px_#FCE4D8]";
export const labelCls = "text-[12px] font-bold uppercase tracking-[0.08em] text-[#8A7366]";
export const btnPrimary =
  "inline-flex h-[38px] items-center justify-center gap-2 rounded-[10px] bg-[#C24E33] px-4 text-[14px] font-semibold text-white hover:bg-[#A9412A] disabled:opacity-50";
export const btnGhost =
  "inline-flex h-[38px] items-center justify-center gap-2 rounded-[10px] border border-[#E2D3C5] bg-white px-4 text-[14px] font-semibold text-[#34201A] hover:bg-[#FBF6F0] disabled:opacity-50";

/** fetch + JSON with the API's { error } message on failure. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error ?? `Error ${res.status}`) as Error & { status?: number; missingTable?: boolean };
    err.status = res.status;
    err.missingTable = Boolean(data?.missingTable);
    throw err;
  }
  return data as T;
}

export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="mx-auto flex max-w-[1400px] flex-col gap-5 px-4 py-8 sm:px-10 sm:pt-10 sm:pb-20"
      style={{ fontFamily: FONT.sans, color: C.ink }}
    >
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="m-0 text-xs font-semibold uppercase" style={{ letterSpacing: "0.1em", color: C.muted }}>GRUNDFOS</p>
        <h1 className="m-0 mt-1 leading-[1.1]" style={{ ...serif, fontSize: "clamp(30px, 3.4vw, 44px)" }}>{title}</h1>
        {subtitle ? <p className="mt-1.5 text-[15px]" style={{ color: C.mutedStrong }}>{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, color = C.ink, hint }: { label: string; value: string; color?: string; hint?: string }) {
  return (
    <div className="rounded-2xl px-[18px] py-3.5" style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}` }}>
      <div className="text-xs" style={{ color: C.muted }}>{label}</div>
      <div className="mt-1 text-2xl font-bold" style={{ color, fontVariantNumeric: "tabular-nums" }}>{value}</div>
      {hint ? <div className="mt-0.5 text-[11px]" style={{ color: C.faint }}>{hint}</div> : null}
    </div>
  );
}

export function Card({ children, className = "", style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={`rounded-[20px] ${className}`} style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, ...style }}>
      {children}
    </div>
  );
}

/** Errors that block a whole screen (no access / tables not created yet). */
export function BlockingError({ error }: { error: { message: string; status?: number; missingTable?: boolean } }) {
  const noAccess = error.status === 403;
  return (
    <div className="mx-auto flex max-w-[620px] flex-col items-center gap-3 px-4 py-20 text-center">
      {noAccess ? <ShieldAlert className="h-10 w-10" style={{ color: C.faint }} /> : <AlertTriangle className="h-10 w-10" style={{ color: C.warn }} />}
      <h2 className="m-0 text-[24px]" style={serif}>{noAccess ? "Solo administradores" : error.missingTable ? "Faltan las tablas de GRUNDFOS" : "No se pudo cargar"}</h2>
      <p className="m-0 text-[15px]" style={{ color: C.mutedStrong }}>
        {noAccess ? "Esta sección es visible solo para administradores." : error.message}
      </p>
    </div>
  );
}

export function Modal({ title, onClose, children, width = 560 }: { title: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  return (
    <div onClick={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(43,26,20,0.38)] p-4 backdrop-blur-[3px]">
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-[22px] bg-[#FFFDFB] shadow-[0_30px_80px_-20px_rgba(43,26,20,0.45)]"
        style={{ maxWidth: width, fontFamily: FONT.sans, color: C.ink }}
      >
        <div className="flex items-center justify-between px-6 pt-[22px] pb-1.5">
          <h3 className="m-0 text-[22px] font-normal" style={serif}>{title}</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-[#6E5A50] hover:bg-[#F4ECE4]">✕</button>
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto px-6 pt-3.5 pb-[22px]">{children}</div>
      </div>
    </div>
  );
}

export const GRUPO_COLORS: Record<string, { bg: string; fg: string }> = {
  gpe: { bg: "#E7EFE2", fg: "#3F6536" },
  externo: { bg: "#F4ECE4", fg: "#6E5A50" },
  lider: { bg: "#EFE3EC", fg: "#6B3F5C" },
};

/**
 * Can the signed-in user edit GRUNDFOS? Admins yes; "Solo lectura" only sees
 * Dashboard, Grilla and Personal (same split as ILM). The API enforces it too.
 */
export function useGrundfosCanEdit(): boolean {
  const { profile } = useAuth();
  return !!profile && profile.role !== "readonly";
}

/** Admin-only GRUNDFOS screens (Cargar TXT, Padrón, Productos, Pedidos manuales, Facturación). */
export function AdminOnly({ children }: { children: React.ReactNode }) {
  const { profile, loading } = useAuth();
  if (loading || !profile) return null;
  if (profile.role === "readonly") {
    return (
      <div className="mx-auto flex max-w-[620px] flex-col items-center gap-3 px-4 py-20 text-center" style={{ fontFamily: FONT.sans, color: C.ink }}>
        <ShieldAlert className="h-10 w-10" style={{ color: C.faint }} />
        <h2 className="m-0 text-[24px]" style={serif}>Solo administradores</h2>
        <p className="m-0 text-[15px]" style={{ color: C.mutedStrong }}>
          Tu usuario es de solo lectura: puedes ver el Dashboard, la Grilla y Personal de GRUNDFOS.
        </p>
        <Link href="/grundfos/dashboard" className="mt-2 text-[14px] font-semibold" style={{ color: C.accent }}>Ir al Dashboard →</Link>
      </div>
    );
  }
  return <>{children}</>;
}
