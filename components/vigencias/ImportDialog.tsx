"use client";

import React, { useState } from "react";
import { CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { FileUploader } from "@/components/FileUploader";
import { fmtLong, parseDate, tipoLabel, type DocImportPreview } from "@/lib/documentos";
import { mono, serif } from "./shared";

/**
 * Excel import, same flow as the workers importer: choose file → preview
 * (new / duplicates / errors) → confirm.
 */
export function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<DocImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  const send = async (confirm: boolean) => {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    if (confirm) fd.append("confirm", "true");
    try {
      const res = await fetch("/api/documentos/import", { method: "POST", body: fd });
      const body = await res.json().catch(() => null);
      if (!res.ok) { toast.error(body?.error ?? `Error ${res.status}`); return; }
      if (confirm) { setDone(body.inserted ?? 0); onImported(); }
      else setPreview(body);
    } catch {
      toast.error("Error de conexión");
    } finally {
      setBusy(false);
    }
  };

  const fmt = (s: string | null) => (s ? fmtLong(parseDate(s)) : "—");

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(43,26,20,0.38)] p-6 backdrop-blur-[3px]">
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" className="flex max-h-[90vh] w-full max-w-[760px] flex-col overflow-hidden rounded-[22px] bg-[#FFFDFB] shadow-[0_30px_80px_-20px_rgba(43,26,20,0.45)]">
        <div className="flex items-center justify-between px-6 pt-[22px] pb-1.5">
          <h3 className="m-0 text-[22px] font-normal" style={serif}>Importar documentos desde Excel</h3>
          <button type="button" onClick={onClose} className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-[#6E5A50] hover:bg-[#F4ECE4]"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto px-6 pt-3.5 pb-[22px]">
          {done !== null ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <CheckCircle2 className="h-10 w-10 text-[#3F6536]" />
              <div className="text-[16px] font-semibold">{done} {done === 1 ? "documento importado" : "documentos importados"}</div>
            </div>
          ) : (
            <>
              <p className="m-0 text-[13px] text-[#6E5A50]">
                Columnas: <strong>TIPO DE SEGURO, ASEGURADO, DNI/C.E., INICIO VIGENCIA, FIN VIGENCIA</strong> y opcionales <strong>COMPAÑÍA DE SEGUROS</strong> y <strong>N° PÓLIZA / N° CONTRATO</strong> (“NA” o vacío se guarda vacío).
                Los días por vencer y el status del Excel se ignoran: se recalculan solos.
              </p>
              <FileUploader
                accept=".xlsx"
                label="Archivo Excel de vigencias"
                selectedFile={file}
                onFileSelect={(f) => { setFile(f); setPreview(null); }}
                onClear={() => { setFile(null); setPreview(null); }}
              />

              {preview && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-2 text-[13px]">
                    <span className="rounded-full bg-[#E7F0E1] px-3 py-1 font-semibold text-[#3F6536]">{preview.nuevos.length} nuevos</span>
                    <span className="rounded-full bg-[#F4ECE4] px-3 py-1 font-semibold text-[#6E5A50]">{preview.duplicados.length} ya registrados (se omiten)</span>
                    {preview.errores.length > 0 && (
                      <span className="rounded-full bg-[#FCE4DE] px-3 py-1 font-semibold text-[#B3261E]">{preview.errores.length} con errores</span>
                    )}
                  </div>

                  {preview.nuevos.length > 0 && (
                    <div className="max-h-[300px] overflow-auto rounded-[14px] border border-[#EEE3D8]">
                      <table className="w-full min-w-[860px] border-collapse text-[13px]">
                        <thead className="sticky top-0 bg-[#FBF6F0] text-left text-[12px] text-[#8A7366]">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Fila</th>
                            <th className="px-3 py-2 font-semibold">Tipo</th>
                            <th className="px-3 py-2 font-semibold">Asegurado</th>
                            <th className="px-3 py-2 font-semibold">DNI</th>
                            <th className="px-3 py-2 font-semibold">Compañía</th>
                            <th className="px-3 py-2 font-semibold">N° póliza / contrato</th>
                            <th className="px-3 py-2 font-semibold">Inicio</th>
                            <th className="px-3 py-2 font-semibold">Fin</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.nuevos.map((r) => (
                            <tr key={`${r.sheet}-${r.rowNumber}`} className="border-t border-[#F3EAE1]">
                              <td className="px-3 py-1.5 text-[#8A7366]">{r.rowNumber}</td>
                              <td className="px-3 py-1.5">{tipoLabel(r.tipo_documento)}</td>
                              <td className="px-3 py-1.5">{r.asegurado}</td>
                              <td className="px-3 py-1.5" style={mono}>{r.dni}</td>
                              <td className="px-3 py-1.5">{r.compania_seguro ?? "—"}</td>
                              <td className="max-w-[180px] truncate px-3 py-1.5" style={mono} title={r.numero_poliza ?? undefined}>{r.numero_poliza ?? "—"}</td>
                              <td className="px-3 py-1.5 tabular-nums">{fmt(r.inicio_vigencia)}</td>
                              <td className="px-3 py-1.5 tabular-nums">{fmt(r.fin_vigencia)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {preview.errores.length > 0 && (
                    <ul className="m-0 flex list-none flex-col gap-1 rounded-[14px] bg-[#FCE4DE]/50 p-3 text-[12px] text-[#8E2A1F]">
                      {preview.errores.slice(0, 20).map((e) => (
                        <li key={`${e.sheet}-${e.rowNumber}`}>{e.sheet} · fila {e.rowNumber}: {e.error}</li>
                      ))}
                      {preview.errores.length > 20 && <li>… y {preview.errores.length - 20} más</li>}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2.5 border-t border-[#EEE3D8] bg-[#FBF6F0] px-6 py-4">
          <button type="button" onClick={onClose} className="h-10 rounded-[10px] border border-[#E2D3C5] bg-[#FFFDFB] px-4 text-[14px] font-semibold">
            {done !== null ? "Cerrar" : "Cancelar"}
          </button>
          {done === null && (
            preview ? (
              <button type="button" disabled={busy || preview.nuevos.length === 0} onClick={() => send(true)} className="flex h-10 items-center gap-2 rounded-[10px] bg-[#C24E33] px-[18px] text-[14px] font-semibold text-white disabled:opacity-50">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Importar {preview.nuevos.length} {preview.nuevos.length === 1 ? "documento" : "documentos"}
              </button>
            ) : (
              <button type="button" disabled={busy || !file} onClick={() => send(false)} className="flex h-10 items-center gap-2 rounded-[10px] bg-[#C24E33] px-[18px] text-[14px] font-semibold text-white disabled:opacity-50">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Revisar archivo
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
