"use client";

import React from "react";
import { BellRing, CalendarClock, ChevronRight } from "lucide-react";
import {
  BUCKETS, BUCKET_ORDER, MES_LARGO, fmtShort, tipoShort, tipoIcon, normalizeTipo,
  type Bucket, type DocView,
} from "@/lib/documentos";
import { DocIcon, mono, serif, sectionLabelCls } from "./shared";

type Open = (id: string) => void;

function NextIcon({ d, className }: { d: DocView; className?: string }) {
  const Icon = d.days < 0 ? BellRing : CalendarClock;
  return <Icon className={className} style={{ color: "#B8A395" }} />;
}

const daysFg = (d: DocView) => (d.bucket === "ok" ? "#34201A" : BUCKETS[d.bucket].fg);

// ─── A · Agrupada ────────────────────────────────────────────────────────────

export function GroupedView({ rows, onOpen }: { rows: DocView[]; onOpen: Open }) {
  const groups = BUCKET_ORDER.map((k) => ({ k, items: rows.filter((d) => d.bucket === k) })).filter((g) => g.items.length > 0);
  return (
    <div className="flex flex-col gap-[18px]">
      {groups.map(({ k, items }) => (
        <div key={k} className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5 px-1">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: BUCKETS[k].bar }} />
            <span className="text-[15px] font-bold" style={{ color: k === "ok" ? "#34201A" : BUCKETS[k].fg }}>{BUCKETS[k].group}</span>
            <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-[#F4ECE4] px-2 text-[12px] font-bold text-[#6E5A50]">{items.length}</span>
          </div>
          <div className="overflow-hidden rounded-[18px] border border-[#EEE3D8] bg-[#FFFDFB]">
            {items.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onOpen(d.id)}
                className="grid w-full grid-cols-[76px_minmax(0,1.5fr)_24px] items-center gap-4 border-b border-[#F3EAE1] py-2.5 pr-[18px] pl-2.5 text-left last:border-b-0 hover:bg-[#FBF4EC] sm:grid-cols-[76px_minmax(0,1.5fr)_minmax(0,1.3fr)_24px]"
              >
                <span className="flex h-14 flex-col items-center justify-center rounded-xl" style={{ background: BUCKETS[d.bucket].bg }}>
                  <span className="text-[24px] leading-none" style={{ ...serif, color: BUCKETS[d.bucket].fg }}>{d.daysN}</span>
                  <span className="mt-0.5 text-[10px] font-semibold" style={{ color: BUCKETS[d.bucket].fg }}>{d.daysL}</span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5 text-[15px] font-bold text-[#34201A]">
                    <DocIcon icon={d.icon} className="h-[18px] w-[18px] shrink-0 text-[#9C887C]" />
                    <span className="truncate">{d.label}</span>
                  </span>
                  <span className="truncate text-[13px] leading-[1.35] text-[#6E5A50]">{d.asegurado}</span>
                  <span className="text-[11px] text-[#8A7366]" style={mono}>{d.dni}</span>
                  {(d.compania_seguro || d.numero_poliza) && (
                    <span className="truncate text-[11px] text-[#8A7366]" title={[d.compania_seguro, d.numero_poliza].filter(Boolean).join(" · ")}>
                      {d.compania_seguro}{d.compania_seguro && d.numero_poliza ? " · " : ""}{d.numero_poliza && <span style={mono}>{d.numero_poliza}</span>}
                    </span>
                  )}
                </span>
                <span className="hidden min-w-0 flex-col gap-[3px] sm:flex">
                  <span className="text-[14px] font-semibold text-[#34201A] tabular-nums">Vence {d.finS}</span>
                  <span className="flex items-start gap-[5px] text-[12px] leading-[1.35] text-[#6E5A50]">
                    <NextIcon d={d} className="mt-px h-[15px] w-[15px] shrink-0" />
                    <span className="min-w-0">{d.next}</span>
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 text-[#B8A395]" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── A · Tarjetas ────────────────────────────────────────────────────────────

export function CardsView({ rows, onOpen }: { rows: DocView[]; onOpen: Open }) {
  return (
    <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fill,minmax(270px,1fr))]">
      {rows.map((d) => {
        const remaining = d.days < 0 ? 0 : 1 - d.elapsed;
        const ring = `conic-gradient(${BUCKETS[d.bucket].bar} ${(remaining * 360).toFixed(1)}deg, #F1E7DD 0deg)`;
        return (
          <button
            key={d.id}
            type="button"
            onClick={() => onOpen(d.id)}
            className="flex flex-col gap-3.5 rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB] p-[18px] text-left transition-shadow hover:border-[#D9C6B6] hover:shadow-[0_10px_30px_-18px_rgba(43,26,20,0.35)]"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[#F4ECE4] text-[#6E5A50]">
                  <DocIcon icon={d.icon} className="h-[18px] w-[18px]" />
                </span>
                <span className="text-[14px] leading-[1.2] font-bold text-[#34201A]">{d.label}</span>
              </span>
              <span className="flex h-6 items-center rounded-full px-[9px] text-[11px] font-bold whitespace-nowrap" style={{ background: BUCKETS[d.bucket].bg, color: BUCKETS[d.bucket].fg }}>
                {BUCKETS[d.bucket].pill}
              </span>
            </span>
            <span className="flex items-center gap-4">
              <span className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-full" style={{ background: ring }}>
                <span className="flex h-[62px] w-[62px] flex-col items-center justify-center rounded-full bg-[#FFFDFB]">
                  <span className="text-[22px] leading-none" style={{ ...serif, color: daysFg(d) }}>{d.daysN}</span>
                  <span className="mt-0.5 text-[9px] font-semibold text-[#8A7366]">{d.daysL}</span>
                </span>
              </span>
              <span className="flex min-w-0 flex-col gap-[3px]">
                <span className="text-[14px] leading-[1.3] font-semibold text-[#34201A]">{d.asegurado}</span>
                <span className="text-[12px] text-[#8A7366]" style={mono}>{d.dni}</span>
                <span className="mt-1 text-[12px] text-[#6E5A50]">Vence el <strong className="text-[#34201A]">{d.finS}</strong></span>
              </span>
            </span>
            <span className="flex items-center gap-1.5 border-t border-[#F3EAE1] pt-3 text-[12px] text-[#6E5A50]">
              <NextIcon d={d} className="h-4 w-4 shrink-0" />
              {d.next}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ─── A · Tabla ───────────────────────────────────────────────────────────────

export function TableView({ rows, onOpen }: { rows: DocView[]; onOpen: Open }) {
  const th = "px-3 pt-3.5 pb-3 font-semibold";
  return (
    <div className="overflow-x-auto rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB]">
      <table className="w-full min-w-[1140px] border-collapse text-[14px]">
        <thead>
          <tr className="text-left text-[12px] text-[#8A7366]">
            <th className={`${th} pl-[22px]`}>Documento</th>
            <th className={th}>Compañía · N° póliza / contrato</th>
            <th className={th}>Titular</th>
            <th className={th}>Vigencia</th>
            <th className={`${th} text-right`}>Días</th>
            <th className={th}>Estado</th>
            <th className={th}>Próximo aviso</th>
            <th className={`${th} pr-[22px]`} />
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id} onClick={() => onOpen(d.id)} className="cursor-pointer border-t border-[#F3EAE1] hover:bg-[#FBF4EC]">
              <td className="py-3 pr-3 pl-[22px]">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]" style={{ background: BUCKETS[d.bucket].bg, color: BUCKETS[d.bucket].fg }}>
                    <DocIcon icon={d.icon} className="h-[19px] w-[19px]" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-[#34201A]">{d.label}</div>
                  </div>
                </div>
              </td>
              <td className="max-w-[220px] p-3" title={d.numero_poliza ?? undefined}>
                <div className="truncate font-medium">{d.compania_seguro ?? "—"}</div>
                <div className="truncate text-[12px] text-[#8A7366]" style={mono}>{d.numero_poliza ?? "—"}</div>
              </td>
              <td className="p-3">
                <div className="font-medium">{d.asegurado}</div>
                <div className="text-[12px] text-[#8A7366]" style={mono}>{d.dni}</div>
              </td>
              <td className="p-3 whitespace-nowrap">
                <div className="text-[13px] text-[#4A342B] tabular-nums">{d.iniS} → <strong className="text-[#34201A]">{d.finS}</strong></div>
                <div className="mt-1.5 h-1 w-[180px] overflow-hidden rounded-full bg-[#F1E7DD]">
                  <div className="h-full rounded-full" style={{ width: `${(d.elapsed * 100).toFixed(1)}%`, background: BUCKETS[d.bucket].bar }} />
                </div>
              </td>
              <td className="p-3 text-right whitespace-nowrap">
                <span className="text-[20px] font-bold tabular-nums" style={{ color: daysFg(d) }}>{d.daysN}</span>
                <div className="text-[11px] text-[#8A7366]">{d.daysL}</div>
              </td>
              <td className="p-3">
                <span className="inline-flex h-[26px] items-center rounded-full px-2.5 text-[12px] font-bold whitespace-nowrap" style={{ background: BUCKETS[d.bucket].bg, color: BUCKETS[d.bucket].fg }}>
                  {BUCKETS[d.bucket].pill}
                </span>
              </td>
              <td className="p-3">
                <span className="flex items-center gap-1.5 text-[13px] whitespace-nowrap text-[#6E5A50]">
                  <NextIcon d={d} className="h-[17px] w-[17px] shrink-0" />{d.next}
                </span>
              </td>
              <td className="py-3 pr-[22px] pl-3 text-right"><ChevronRight className="ml-auto h-5 w-5 text-[#B8A395]" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── A · Por persona ─────────────────────────────────────────────────────────

interface Person { dni: string; name: string; docs: DocView[] }

/** Groups by DNI (falls back to the name). Documents stay sorted by days left. */
export function groupPeople(rows: DocView[]): Person[] {
  const map = new Map<string, Person>();
  for (const d of rows) {
    const k = d.dni || d.asegurado;
    if (!map.has(k)) map.set(k, { dni: d.dni, name: d.asegurado, docs: [] });
    map.get(k)!.docs.push(d);
  }
  return [...map.values()];
}

function worst(docs: DocView[]): Bucket {
  return docs.reduce<Bucket>((w, d) => (BUCKET_ORDER.indexOf(d.bucket) < BUCKET_ORDER.indexOf(w) ? d.bucket : w), "ok");
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

export function PeopleView({ rows, onOpen }: { rows: DocView[]; onOpen: Open }) {
  const people = groupPeople(rows).sort((a, b) => BUCKET_ORDER.indexOf(worst(a.docs)) - BUCKET_ORDER.indexOf(worst(b.docs)));
  return (
    <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(360px,100%),1fr))]">
      {people.map((p) => {
        const w = worst(p.docs);
        const attn = p.docs.filter((d) => d.bucket !== "ok").length;
        return (
          <div key={p.dni || p.name} className="overflow-hidden rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB]">
            <div className="flex items-center gap-3 px-[18px] pt-[18px] pb-3.5">
              <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[#FCE9DF] text-[14px] font-bold text-[#A9412A]">{initials(p.name)}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-bold">{p.name}</div>
                <div className="text-[12px] text-[#8A7366]"><span style={mono}>{p.dni}</span> · {p.docs.length} {p.docs.length === 1 ? "documento" : "documentos"}</div>
              </div>
              <span className="flex h-[26px] items-center rounded-full px-2.5 text-[12px] font-bold whitespace-nowrap" style={{ background: BUCKETS[w].bg, color: BUCKETS[w].fg }}>
                {attn ? `${attn} ${attn === 1 ? "requiere atención" : "requieren atención"}` : "Todo al día"}
              </span>
            </div>
            {p.docs.map((d) => (
              <button key={d.id} type="button" onClick={() => onOpen(d.id)} className="flex w-full items-center gap-2.5 border-t border-[#F3EAE1] px-[18px] py-2.5 text-left hover:bg-[#FBF4EC]">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: BUCKETS[d.bucket].bar }} />
                <span className="min-w-0 flex-1 truncate text-[14px] text-[#34201A]">{d.label}</span>
                <span className="text-[12px] whitespace-nowrap text-[#8A7366]">{d.finShort}</span>
                <span className="w-[96px] text-right text-[13px] font-bold whitespace-nowrap tabular-nums" style={{ color: daysFg(d) }}>{d.daysN} {d.daysL}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

// ─── B · Calendario de vencimientos ──────────────────────────────────────────

export function CalendarView({ rows, today, onOpen }: { rows: DocView[]; today: Date; onOpen: Open }) {
  type Col = { key: string; label: string; sub: string; items: DocView[] };
  const cols: Col[] = [{ key: "venc", label: "Vencidos", sub: "Renovar ya", items: [] }];
  for (let i = 0; i < 4; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
    cols.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: MES_LARGO[d.getMonth()], sub: String(d.getFullYear()), items: [] });
  }
  const later: Col = { key: "later", label: "Después", sub: "Más de 4 meses", items: [] };
  for (const d of rows) {
    if (d.days < 0) { cols[0].items.push(d); continue; }
    (cols.find((c) => c.key === `${d.fin.getFullYear()}-${d.fin.getMonth()}`) ?? later).items.push(d);
  }
  cols.push(later);
  const tops = ["#D9472F", "#E07A4F", "#D9A441"];

  return (
    <div className="flex flex-col gap-2.5">
      <div className={sectionLabelCls}>Calendario de vencimientos</div>
      <div className="grid items-start gap-3 [grid-template-columns:repeat(auto-fit,minmax(190px,1fr))]">
        {cols.map((c, i) => (
          <div key={c.key} className="flex flex-col overflow-hidden rounded-2xl border border-[#EEE3D8] bg-[#FFFDFB]" style={{ borderTop: `4px solid ${tops[i] ?? "#CDBBAE"}` }}>
            <div className="flex items-baseline justify-between gap-2 px-3.5 pt-3.5 pb-2.5">
              <div>
                <div className="text-[15px] font-bold" style={{ color: i === 0 ? "#B3261E" : "#34201A" }}>{c.label}</div>
                <div className="text-[12px] text-[#8A7366]">{c.sub}</div>
              </div>
              <span className="text-[28px] leading-none" style={{ ...serif, color: i === 0 ? "#B3261E" : "#34201A" }}>{c.items.length}</span>
            </div>
            {c.items.length === 0 && <div className="px-3.5 pt-1.5 pb-4 text-[13px] text-[#B8A395]">Nada vence</div>}
            <div className="flex max-h-[340px] flex-col gap-1.5 overflow-y-auto px-2.5 pb-2.5">
              {c.items.map((d) => (
                <button key={d.id} type="button" onClick={() => onOpen(d.id)} className="flex flex-col gap-[3px] rounded-[10px] px-2.5 py-[9px] text-left" style={{ background: BUCKETS[d.bucket].bg }}>
                  <span className="flex items-center justify-between gap-1.5">
                    <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-bold text-[#34201A]">
                      <DocIcon icon={d.icon} className="h-4 w-4 shrink-0" style={{ color: BUCKETS[d.bucket].fg }} />
                      <span className="truncate">{d.label}</span>
                    </span>
                    <span className="text-[11px] font-bold whitespace-nowrap" style={{ color: BUCKETS[d.bucket].fg }}>
                      {d.days < 0 ? `hace ${-d.days} d` : fmtShort(d.fin, today)}
                    </span>
                  </span>
                  <span className="truncate text-[12px] text-[#6E5A50]">{d.asegurado.split(/\s+/).slice(0, 2).join(" ")}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── B · Matriz persona × tipo ───────────────────────────────────────────────

const LEGEND: [string, React.CSSProperties][] = [
  ["Vencido", { background: "#FCE4DE" }],
  ["≤ 30 días", { background: "#FCE9DF" }],
  ["31–60 días", { background: "#FBF0D9" }],
  ["A tiempo", { background: "#E7F0E1" }],
  ["Sin registro", { border: "1px dashed #D9C6B6" }],
];

export function MatrixView({ rows, onOpen }: { rows: DocView[]; onOpen: Open }) {
  // Columns = document types present (after filters), first seen order by label.
  const types = new Map<string, string>();
  for (const d of rows) {
    const k = normalizeTipo(d.tipo_documento);
    if (!types.has(k)) types.set(k, d.tipo_documento);
  }
  const cols = [...types.entries()].sort((a, b) => tipoShort(a[1]).localeCompare(tipoShort(b[1]), "es"));
  const people = groupPeople(rows).sort((a, b) => a.name.localeCompare(b.name, "es"));

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className={sectionLabelCls}>Matriz por persona</div>
        <div className="flex flex-wrap gap-3.5 text-[12px] text-[#6E5A50]">
          {LEGEND.map(([l, s]) => (
            <span key={l} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={s} />{l}</span>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB]">
        <table className="min-w-full text-[13px]" style={{ borderCollapse: "separate", borderSpacing: 6 }}>
          <thead>
            <tr>
              <th className="sticky left-0 min-w-[220px] bg-[#FFFDFB] pt-2.5 pr-2.5 pb-1.5 pl-3.5 text-left text-[12px] font-semibold text-[#8A7366]">Titular</th>
              {cols.map(([k, tipo]) => (
                <th key={k} className="min-w-[92px] px-1 pt-2.5 pb-1.5 align-bottom text-[11px] font-semibold text-[#6E5A50]">
                  <div className="flex flex-col items-center gap-1">
                    <DocIcon icon={tipoIcon(tipo)} className="h-[18px] w-[18px] text-[#B8A395]" />
                    <span className="whitespace-nowrap">{tipoShort(tipo)}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.dni || p.name}>
                <td className="sticky left-0 bg-[#FFFDFB] py-1.5 pr-2.5 pl-3.5">
                  <div className="font-semibold whitespace-nowrap text-[#34201A]">{p.name}</div>
                  <div className="text-[11px] text-[#8A7366]" style={mono}>{p.dni}</div>
                </td>
                {cols.map(([k]) => {
                  const ds = p.docs.filter((d) => normalizeTipo(d.tipo_documento) === k).sort((a, b) => a.days - b.days);
                  const d = ds[0];
                  if (!d) {
                    return (
                      <td key={k} className="h-[54px] rounded-[10px] px-1.5 py-1 text-center" style={{ border: "1px dashed #E7DACD" }}>
                        <div className="text-[14px] font-bold text-[#CDBBAE]">—</div>
                      </td>
                    );
                  }
                  return (
                    <td
                      key={k}
                      onClick={() => onOpen(d.id)}
                      className="h-[54px] cursor-pointer rounded-[10px] px-1.5 py-1 text-center"
                      style={{ background: BUCKETS[d.bucket].bg, border: "1px solid transparent" }}
                    >
                      <div className="text-[14px] font-bold whitespace-nowrap" style={{ color: BUCKETS[d.bucket].fg }}>{d.days < 0 ? "Vencido" : `${d.daysN} d`}</div>
                      <div className="text-[10px] whitespace-nowrap text-[#6E5A50]">{ds.length > 1 ? `${d.finShort} · +${ds.length - 1}` : d.finShort}</div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
