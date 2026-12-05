"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileUp, Loader2, Plus, Search, SearchX, ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  BUCKETS, BUCKET_ORDER, DEFAULT_ALERTAS, normalizeTipo, startOfToday, tipoLabel, toView,
  type AlertasConfig, type Bucket, type Documento,
} from "@/lib/documentos";
import { Segmented, serif } from "@/components/vigencias/shared";
import { CalendarView, CardsView, GroupedView, MatrixView, PeopleView, TableView } from "@/components/vigencias/views";
import { DocDrawer, type DrawerState } from "@/components/vigencias/DocDrawer";
import { ImportDialog } from "@/components/vigencias/ImportDialog";

type Design = "A" | "B";
type View = "Agrupada" | "Tarjetas" | "Tabla" | "Por persona";

function bucketHint(k: Bucket, n: number, cfg: AlertasConfig): string {
  if (k === "venc") return n ? "Renuévalos cuanto antes" : "Nada vencido";
  if (k === "pronto") return cfg.dias_aviso.length ? `Avisos a ${[...cfg.dias_aviso].sort((a, b) => b - a).join(", ")} días` : "Aviso el día del vencimiento";
  if (k === "prox") { const max = Math.max(0, ...cfg.dias_aviso); return max > 30 ? `Primer aviso a ${max} días` : "Aún sin avisos"; }
  return "Más de 60 días";
}

export default function VigenciasPage() {
  const { profile, loading: authLoading } = useAuth();
  const isAdmin = profile?.role === "super_admin" || profile?.role === "client_admin";

  const [docs, setDocs] = useState<Documento[] | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; missingTable: boolean } | null>(null);
  const [cfg, setCfg] = useState<AlertasConfig>(DEFAULT_ALERTAS);

  const [design, setDesign] = useState<Design>("A");
  const [view, setView] = useState<View>("Agrupada");
  const [bucket, setBucket] = useState<Bucket | "all">("all");
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState("all");
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [importOpen, setImportOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/documentos");
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setLoadError({ message: body?.error ?? `Error ${res.status}`, missingTable: !!body?.missingTable });
        setDocs([]);
        return;
      }
      setLoadError(null);
      setDocs(Array.isArray(body) ? body : []);
    } catch {
      setLoadError({ message: "Error de conexión", missingTable: false });
      setDocs([]);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !isAdmin) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch; state is set after the request resolves
    load();
    fetch("/api/documentos/alertas")
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => { if (c) setCfg(c); })
      .catch(() => {});
  }, [authLoading, isAdmin, load]);

  const today = useMemo(() => startOfToday(), []);
  const all = useMemo(
    () => (docs ?? []).map((d) => toView(d, today, cfg)).sort((a, b) => a.days - b.days),
    [docs, today, cfg]
  );

  const counts = useMemo(() => {
    const c: Record<Bucket, number> = { venc: 0, pronto: 0, prox: 0, ok: 0 };
    all.forEach((d) => c[d.bucket]++);
    return c;
  }, [all]);

  // Type filter: distinct types in the data (compared without accents/case).
  const tipoOpts = useMemo(() => {
    const m = new Map<string, string>();
    all.forEach((d) => { const k = normalizeTipo(d.tipo_documento); if (!m.has(k)) m.set(k, tipoLabel(d.tipo_documento)); });
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [all]);

  const query = q.trim().toLowerCase();
  const filtered = useMemo(
    () => all.filter((d) =>
      (tipo === "all" || normalizeTipo(d.tipo_documento) === tipo) &&
      (!query || `${d.asegurado} ${d.dni} ${d.compania_seguro ?? ""} ${d.numero_poliza ?? ""} ${d.label} ${d.tipo_documento}`.toLowerCase().includes(query))
    ),
    [all, tipo, query]
  );
  // The triage cards filter only the list design (A), like the reference.
  const rows = useMemo(() => filtered.filter((d) => bucket === "all" || d.bucket === bucket), [filtered, bucket]);

  const selectedId = drawer && drawer.kind !== "new" ? drawer.id : null;
  const selected = selectedId ? all.find((d) => d.id === selectedId) ?? null : null;

  const onSaved = (d: Documento) => {
    setDocs((prev) => {
      const list = prev ?? [];
      return list.some((x) => x.id === d.id) ? list.map((x) => (x.id === d.id ? d : x)) : [...list, d];
    });
    setDrawer({ kind: "detail", id: d.id });
  };
  const onDeleted = (id: string) => {
    setDocs((prev) => (prev ?? []).filter((x) => x.id !== id));
    setDrawer(null);
  };
  const clearFilters = () => { setQ(""); setTipo("all"); setBucket("all"); };
  const open = (id: string) => setDrawer({ kind: "detail", id });

  if (authLoading) {
    return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-[#C24E33]" /></div>;
  }
  if (!isAdmin) {
    return (
      <div className="mx-auto flex max-w-[600px] flex-col items-center gap-3 px-4 py-24 text-center">
        <ShieldAlert className="h-10 w-10 text-[#B8A395]" />
        <h1 className="text-[28px]">Solo administradores</h1>
        <p className="text-[#6E5A50]">Esta sección es visible solo para administradores.</p>
      </div>
    );
  }

  const attn = counts.venc + counts.pronto;
  const subtitle = docs === null
    ? "Cargando documentos…"
    : `${all.length} ${all.length === 1 ? "documento" : "documentos"} · ${attn ? `${attn} ${attn === 1 ? "necesita" : "necesitan"} atención en los próximos 30 días` : "todo al día"}`;

  const filterBar = (
    <>
      <label className="flex h-10 max-w-[420px] min-w-[240px] flex-1 items-center gap-2 rounded-xl border border-[#E2D3C5] bg-[#FFFDFB] px-3">
        <Search className="h-5 w-5 shrink-0 text-[#9C887C]" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Titular, DNI, compañía, placa o póliza"
          className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-[#34201A] outline-none"
        />
      </label>
      <select
        value={tipo}
        onChange={(e) => setTipo(e.target.value)}
        className="h-10 cursor-pointer rounded-xl border border-[#E2D3C5] bg-[#FFFDFB] px-3 text-[14px] text-[#34201A]"
      >
        <option value="all">Todos los tipos</option>
        {tipoOpts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </>
  );

  const empty = (
    <div className="flex flex-col items-center gap-2.5 rounded-[20px] border border-dashed border-[#E2D3C5] bg-[#FFFDFB] px-5 py-12 text-center">
      <SearchX className="h-8 w-8 text-[#B8A395]" />
      {all.length === 0 ? (
        <>
          <div className="text-[15px] font-semibold">Aún no hay documentos</div>
          <div className="text-[13px] text-[#6E5A50]">Agrega uno o importa el Excel de vigencias.</div>
        </>
      ) : (
        <>
          <div className="text-[15px] font-semibold">Ningún documento coincide</div>
          <button type="button" onClick={clearFilters} className="text-[14px] font-semibold text-[#B4472F] hover:underline">Quitar filtros</button>
        </>
      )}
    </div>
  );

  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-5 px-4 py-8 sm:px-12 sm:pt-10 sm:pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="m-0 leading-[1.1]" style={{ ...serif, fontSize: "clamp(30px, 3.4vw, 44px)" }}>Documentos / Vigencias</h1>
          <p className="mt-1.5 text-[15px] text-[#6E5A50]">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Segmented<Design>
            dark
            value={design}
            onChange={setDesign}
            options={[{ value: "A", label: "A · Lista" }, { value: "B", label: "B · Calendario y matriz" }]}
          />
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            disabled={!!loadError}
            className="flex h-10 items-center gap-2 rounded-xl border border-[#E2D3C5] bg-[#FFFDFB] px-4 text-[14px] font-semibold text-[#34201A] hover:bg-[#FBF2EA] disabled:opacity-50"
          >
            <FileUp className="h-[19px] w-[19px]" /> Importar Excel
          </button>
          <button
            type="button"
            onClick={() => setDrawer({ kind: "new" })}
            disabled={!!loadError}
            className="flex h-10 items-center gap-2 rounded-xl bg-[#C24E33] px-4 text-[14px] font-semibold text-white hover:bg-[#A9412A] disabled:opacity-50"
          >
            <Plus className="h-[19px] w-[19px]" /> Nuevo documento
          </button>
        </div>
      </div>

      {loadError && (
        <div className="rounded-[16px] border border-[#F2C9BC] bg-[#FCE9DF] px-5 py-4 text-[14px] text-[#8E3420]">
          <strong>{loadError.missingTable ? "Falta crear la tabla de documentos." : "No se pudieron cargar los documentos."}</strong>{" "}
          {loadError.missingTable ? "Corre el archivo supabase-documentos.sql en Supabase (SQL Editor) y recarga." : loadError.message}
        </div>
      )}

      {docs === null ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-[#C24E33]" /></div>
      ) : design === "A" ? (
        <>
          {/* Triage */}
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
            {BUCKET_ORDER.map((k) => {
              const active = bucket === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setBucket(active ? "all" : k)}
                  className="flex flex-col items-start gap-1.5 rounded-[18px] px-[18px] py-4 text-left transition-shadow"
                  style={{
                    border: `1px solid ${active ? "#34201A" : "#EEE3D8"}`,
                    boxShadow: active ? "0 0 0 1px #34201A" : "none",
                    background: active ? "#FFFFFF" : "#FFFDFB",
                  }}
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-[#4A342B]">
                    <span className="h-[9px] w-[9px] rounded-full" style={{ background: BUCKETS[k].bar }} />
                    {k === "ok" ? "A tiempo (+60 días)" : BUCKETS[k].card}
                  </span>
                  <span className="text-[38px] leading-none" style={{ ...serif, color: k === "ok" ? "#34201A" : BUCKETS[k].fg }}>{counts[k]}</span>
                  <span className="text-[12px] text-[#8A7366]">{bucketHint(k, counts[k], cfg)}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {filterBar}
            <span className="flex-1" />
            <Segmented<View>
              value={view}
              onChange={setView}
              options={(["Agrupada", "Tarjetas", "Tabla", "Por persona"] as View[]).map((v) => ({ value: v, label: v }))}
            />
          </div>

          {rows.length === 0 ? empty
            : view === "Agrupada" ? <GroupedView rows={rows} onOpen={open} />
            : view === "Tarjetas" ? <CardsView rows={rows} onOpen={open} />
            : view === "Tabla" ? <TableView rows={rows} onOpen={open} />
            : <PeopleView rows={rows} onOpen={open} />}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2.5">{filterBar}</div>
          {filtered.length === 0 ? empty : (
            <>
              <CalendarView rows={filtered} today={today} onOpen={open} />
              <MatrixView rows={filtered} onOpen={open} />
            </>
          )}
        </>
      )}

      <DocDrawer
        state={drawer}
        doc={selected}
        cfg={cfg}
        today={today}
        onClose={() => setDrawer(null)}
        onEdit={(id) => setDrawer({ kind: "edit", id })}
        onSaved={onSaved}
        onDeleted={onDeleted}
      />
      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} onImported={load} />}
    </div>
  );
}
