"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useEffect, useState } from "react";
import localFont from "next/font/local";
import {
  fmt, fmtQty, formatDate, validUntil, amountInWords, itemDetail, bankLine,
  brandRowLayout,
} from "./quoteFormat";

// Same design fonts embedded in the PDF (public/fonts/quote, OFL).
const figtree = localFont({
  src: [
    { path: "../../public/fonts/quote/Figtree-Regular.ttf", weight: "400", style: "normal" },
    { path: "../../public/fonts/quote/Figtree-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "../../public/fonts/quote/Figtree-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--q-sans",
  display: "swap",
});
const youngSerif = localFont({
  src: "../../public/fonts/quote/YoungSerif-Regular.ttf",
  variable: "--q-serif",
  display: "swap",
});
const jetbrains = localFont({
  src: "../../public/fonts/quote/JetBrainsMono-Medium.ttf",
  weight: "500",
  variable: "--q-mono",
  display: "swap",
});

const C = {
  ink: "#2B1A14", th: "#3A2219", coral: "#C24E33", coralSoft: "#E07A4F", peach: "#F2A07F",
  cream: "#FBF6F0", zebra: "#FDFAF6", muted: "#8A7366", text2: "#6E5A50", text3: "#4A342B",
  line: "#DCCBBC", rowLine: "#F1E7DD", boxLine: "#EADDD1", softLine: "#EFE6DD",
  onDark: "#FFF6EE", onDark2: "#D9C6B6", foot: "#E9DACC",
};
const SERIF = "var(--q-serif), Georgia, serif";
const MONO = "var(--q-mono), ui-monospace, monospace";

export interface QuotePreviewProps {
  quoteNumber: string;
  issueDate: string;
  currency: string;
  sym: string;
  company: {
    company_name: string;
    ruc: string;
    address: string | null;
    district: string | null;
    phone: string | null;
    email: string | null;
    advisor_name: string | null;
    advisor_role: string | null;
    advisor_phone: string | null;
    bank_accounts: { banco: string; cuenta: string; cci: string; moneda: string }[];
    logo_url: string | null;
  } | null;
  clientRuc: string;
  clientBusinessName: string;
  clientAddress: string;
  clientAttention: string;
  clientPhone: string;
  clientEmail: string;
  reference: string;
  items: {
    id: string; position: number; quantity: number; productType: string; brandName: string;
    description: string; unitPrice: number; lineTotal: number;
  }[];
  subtotal: number;
  igv: number;
  total: number;
  paymentTerms: string;
  deliveryTime: string;
  offerValidity: string;
  deliveryPlace: string;
}

const label: React.CSSProperties = {
  fontSize: 7.5, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: C.muted,
};
const GRID = "24px minmax(0,1fr) 40px 76px 80px";

/** Live preview with the same look as the PDF (design 3a/3b), drawn at PDF scale (1pt → 1px). */
export function QuotePreview(p: QuotePreviewProps) {
  const [brands, setBrands] = useState<{ name: string; logo_url: string }[]>([]);
  // Natural width/height of each logo, learned when the image loads.
  const [ratios, setRatios] = useState<Record<string, number>>({});
  useEffect(() => {
    let alive = true;
    fetch("/api/cotizaciones/brands?active=true")
      .then(r => (r.ok ? r.json() : []))
      .then((list: { name: string; logo_url: string | null }[]) => {
        if (alive) setBrands(list.filter((b): b is { name: string; logo_url: string } => Boolean(b.logo_url)));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // Same rule as the PDF: one row, equal height, natural widths, shrink to fit.
  const brandRow = brandRowLayout(brands.map(b => ratios[b.name] ?? 2.5), 523, 28.5, 9);

  const co = p.company;
  const issue = formatDate(p.issueDate);
  const until = validUntil(p.issueDate, p.offerValidity);
  const currencyLabel = p.currency === "USD" ? "Dólares Americanos" : "Nuevos Soles";
  const banks = co?.bank_accounts ?? [];
  const hasAdvisor = Boolean(co && (co.advisor_name || co.advisor_role || co.advisor_phone));
  const conds = [
    { label: "Forma de pago", value: p.paymentTerms },
    { label: "Entrega", value: p.deliveryTime },
    { label: "Validez", value: p.offerValidity },
  ].filter(c => c.value && c.value.trim());
  const companyLine2 = co
    ? [co.address ? `${co.address}${co.district ? `, ${co.district}` : ""}` : "", co.phone ?? ""]
      .filter(Boolean).join(" · ")
    : "";

  return (
    <div
      className={`${figtree.variable} ${youngSerif.variable} ${jetbrains.variable}`}
      style={{
        width: 595, minWidth: 595, margin: "0 auto", background: "#FFFFFF", color: C.ink,
        fontFamily: "var(--q-sans), system-ui, sans-serif", fontSize: 9, lineHeight: 1.3,
        boxShadow: "0 2px 6px rgba(43,26,20,0.08), 0 20px 50px -30px rgba(43,26,20,0.45)",
        display: "flex", flexDirection: "column", minHeight: 842,
      }}
    >
      {/* ── HEADER ─────────────────────────────────────────────────── */}
      <div style={{ background: C.ink, color: C.onDark, padding: "19.5px 36px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <span style={{ width: 66, height: 66, borderRadius: "50%", background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            {co?.logo_url
              ? <img src={co.logo_url} alt="Sylvia's House" style={{ width: 58, height: 58, objectFit: "contain" }} />
              : <span style={{ fontFamily: SERIF, fontSize: 20, color: C.ink }}>SH</span>}
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: SERIF, fontSize: 16.5, lineHeight: 1.1 }}>Sylvia&apos;s House</div>
            <div style={{ fontSize: 7.5, fontWeight: 700, color: C.peach, letterSpacing: "0.08em", textTransform: "uppercase", marginTop: 1.5 }}>
              Concesionario de alimentos
            </div>
            {co ? (
              <div style={{ fontSize: 8.25, lineHeight: 1.5, color: C.onDark2, marginTop: 4.5 }}>
                {co.company_name} · RUC {co.ruc}
                {companyLine2 ? <><br />{companyLine2}</> : null}
              </div>
            ) : null}
          </div>
        </div>
        <div style={{ border: `1.1px solid ${C.coralSoft}`, borderRadius: 9, padding: "9px 13.5px", textAlign: "right", flexShrink: 0 }}>
          <div style={{ fontFamily: SERIF, fontSize: 19.5, lineHeight: 1 }}>Cotización</div>
          <div style={{ fontFamily: MONO, fontSize: 10.5, color: C.peach, marginTop: 4.5 }}>N° {p.quoteNumber}</div>
          <div style={{ fontSize: 8.25, color: C.onDark2, marginTop: 1.5 }}>
            {issue}{until ? ` · válida hasta ${until}` : ""}
          </div>
        </div>
      </div>
      <div style={{ height: 4.5, background: C.coral }} />

      {/* ── CLIENT + ATTENTION ─────────────────────────────────────── */}
      <div style={{ margin: "18px 36px 0", padding: 13.5, borderRadius: 10.5, background: C.cream, display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 21 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2.25, minWidth: 0 }}>
          <div style={label}>Cliente</div>
          <div style={{ fontSize: 10.5, fontWeight: 700 }}>{p.clientBusinessName || <span style={{ color: C.muted }}>—</span>}</div>
          {p.clientRuc ? (
            <div style={{ fontFamily: MONO, fontSize: 8.25, color: C.text3 }}>
              {p.clientRuc.length === 8 ? "DNI" : "RUC"} {p.clientRuc}
            </div>
          ) : null}
          {p.clientAddress ? <div style={{ fontSize: 8.25, color: C.text2, lineHeight: 1.45 }}>{p.clientAddress}</div> : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 2.25, minWidth: 0 }}>
          <div style={label}>Atención</div>
          <div style={{ fontSize: 10.5, fontWeight: 700 }}>{p.clientAttention || "—"}</div>
          {p.clientPhone ? <div style={{ fontSize: 8.25, color: C.text2 }}>{p.clientPhone}</div> : null}
          {p.clientEmail ? <div style={{ fontSize: 8.25, color: C.text2, overflowWrap: "anywhere" }}>{p.clientEmail}</div> : null}
        </div>
      </div>

      {/* ── REFERENCE ──────────────────────────────────────────────── */}
      <div style={{ padding: "15px 36px 0" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 7.5, minWidth: 0 }}>
            <span style={label}>Referencia</span>
            <span style={{ fontSize: 11.25, fontWeight: 700, color: C.coral }}>{p.reference || "—"}</span>
          </div>
          <span style={{ fontSize: 7.5, color: C.muted, flexShrink: 0 }}>Moneda: {currencyLabel}</span>
        </div>
        <div style={{ fontSize: 9, color: C.text2, marginTop: 4.5 }}>
          Estimados señores: en atención a su amable solicitud, nos es grato ofrecerles lo siguiente.
        </div>
      </div>

      {/* ── ITEMS ──────────────────────────────────────────────────── */}
      <div style={{ padding: "10.5px 36px 0" }}>
        <div style={{ border: `0.75px solid ${C.line}`, borderRadius: 7.5, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: GRID, background: C.th, color: C.onDark, fontWeight: 600 }}>
            <span style={{ padding: "6.75px 7.5px", textAlign: "center" }}>#</span>
            <span style={{ padding: "6.75px 7.5px" }}>Descripción</span>
            <span style={{ padding: "6.75px 7.5px", textAlign: "right" }}>Cant.</span>
            <span style={{ padding: "6.75px 7.5px", textAlign: "right" }}>V. unitario</span>
            <span style={{ padding: "6.75px 7.5px", textAlign: "right" }}>V. venta</span>
          </div>
          {p.items.length === 0 ? (
            <div style={{ padding: "16px 7.5px", textAlign: "center", color: C.muted }}>Sin productos</div>
          ) : p.items.map((it, i) => {
            const det = itemDetail(it);
            return (
              <div key={it.id} style={{ display: "grid", gridTemplateColumns: GRID, borderTop: `0.75px solid ${C.rowLine}`, background: i % 2 ? C.zebra : "#FFFFFF" }}>
                <span style={{ padding: 7.5, textAlign: "center", color: C.muted }}>{it.position}</span>
                <span style={{ padding: 7.5, minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 700 }}>{it.description || <span style={{ color: C.muted }}>—</span>}</span>
                  {det ? <span style={{ display: "block", fontSize: 8.25, color: C.text2, marginTop: 0.75 }}>{det}</span> : null}
                </span>
                <span style={{ padding: 7.5, textAlign: "right" }}>{fmtQty(it.quantity)}</span>
                <span style={{ padding: 7.5, textAlign: "right" }}>{fmt(it.unitPrice, p.sym)}</span>
                <span style={{ padding: 7.5, textAlign: "right", fontWeight: 700 }}>{fmt(it.lineTotal, p.sym)}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── CONDITIONS + TOTALS ───────────────────────────────────── */}
      <div style={{ padding: "13.5px 36px 0", display: "grid", gridTemplateColumns: "minmax(0,1fr) 195px", gap: 21, alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 7.5, minWidth: 0 }}>
          {conds.length > 0 || p.deliveryPlace ? <div style={label}>Condiciones comerciales</div> : null}
          {conds.length > 0 ? (
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${conds.length}, minmax(0,1fr))`, gap: 6 }}>
              {conds.map(c => (
                <div key={c.label} style={{ padding: "7.5px 9px", border: `0.75px solid ${C.boxLine}`, borderRadius: 7.5 }}>
                  <div style={{ fontSize: 7.5, color: C.muted }}>{c.label}</div>
                  <div style={{ fontWeight: 700, marginTop: 1.5 }}>{c.value}</div>
                </div>
              ))}
            </div>
          ) : null}
          {p.deliveryPlace ? (
            <div style={{ padding: "7.5px 9px", border: `0.75px solid ${C.boxLine}`, borderRadius: 7.5 }}>
              <div style={{ fontSize: 7.5, color: C.muted }}>Lugar de entrega</div>
              <div style={{ fontWeight: 700, marginTop: 1.5 }}>{p.deliveryPlace}</div>
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "4.5px 1.5px" }}>
            <span style={{ color: C.text2 }}>Subtotal ({p.items.length} {p.items.length === 1 ? "ítem" : "ítems"})</span>
            <span>{fmt(p.subtotal, p.sym)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "4.5px 1.5px", borderBottom: `0.75px solid ${C.softLine}` }}>
            <span style={{ color: C.text2 }}>IGV (18%)</span>
            <span>{fmt(p.igv, p.sym)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 7.5, padding: "9px 10.5px", borderRadius: 7.5, background: C.coral, color: "#FFFFFF" }}>
            <span style={{ fontSize: 9.75, fontWeight: 700 }}>Total</span>
            <span style={{ fontFamily: SERIF, fontSize: 16.5, lineHeight: 1.1 }}>{fmt(p.total, p.sym)}</span>
          </div>
          <div style={{ fontSize: 7.5, color: C.muted, textAlign: "right", marginTop: 4.5 }}>
            {amountInWords(p.total, p.currency)}
          </div>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 12 }} />

      {/* ── ADVISOR + BANKS ───────────────────────────────────────── */}
      {hasAdvisor || banks.length > 0 ? (
        <div style={{ margin: "0 36px", display: "flex", gap: 9 }}>
          {hasAdvisor && co ? (
            <div style={{ flex: 1, padding: 10.5, borderRadius: 9, background: C.cream, display: "flex", flexDirection: "column", gap: 2.25 }}>
              <div style={label}>Asesora de ventas</div>
              {co.advisor_name ? <div style={{ fontSize: 9.75, fontWeight: 700 }}>{co.advisor_name}</div> : null}
              {co.advisor_role ? <div style={{ fontSize: 8.25, color: C.text2 }}>{co.advisor_role}</div> : null}
              {co.advisor_phone || co.email ? (
                <div style={{ fontSize: 8.25, color: C.text2 }}>{[co.advisor_phone, co.email].filter(Boolean).join(" · ")}</div>
              ) : null}
            </div>
          ) : null}
          {banks.length > 0 ? (
            <div style={{ flex: 1.6, padding: 10.5, borderRadius: 9, background: C.cream, display: "flex", flexDirection: "column", gap: 3 }}>
              <div style={label}>Datos bancarios</div>
              {banks.map((b, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "62px minmax(0,1fr)", alignItems: "baseline" }}>
                  <span style={{ fontSize: 8.25, fontWeight: 700 }}>{b.banco}</span>
                  <span style={{ fontFamily: MONO, fontSize: 7.5, color: C.text3 }}>{bankLine(b)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* ── BRANDS ────────────────────────────────────────────────── */}
      {brands.length > 0 ? (
        <div style={{ margin: "12px 36px 0", padding: "9px 0", borderTop: `0.75px solid ${C.softLine}`, display: "flex", flexWrap: "nowrap", justifyContent: brands.length === 1 ? "center" : "space-between", alignItems: "center" }}>
          {brands.map((b, k) => (
            <img
              key={b.name}
              src={b.logo_url}
              alt={b.name}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                if (w > 0 && h > 0 && ratios[b.name] !== w / h) {
                  setRatios(prev => ({ ...prev, [b.name]: w / h }));
                }
              }}
              style={{ width: brandRow.widths[k], height: brandRow.h, objectFit: "contain", flexShrink: 0 }}
            />
          ))}
        </div>
      ) : null}
      <div style={{ height: 12 }} />

      {/* ── FOOTER ────────────────────────────────────────────────── */}
      <div style={{ padding: "0 36px", height: 24, background: C.ink, color: C.foot, display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 7.5 }}>
        <span>Sylvia&apos;s House · Concesionario de alimentos</span>
        <span>Cotización N° {p.quoteNumber}</span>
      </div>
    </div>
  );
}
