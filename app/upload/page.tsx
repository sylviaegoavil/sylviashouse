"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FileUploader } from "@/components/FileUploader";
import Link from "next/link";
import { groupColor } from "@/lib/design-tokens";
import { isSameLocalDay } from "@/lib/utils";
import { adicionalText } from "@/lib/adicional-notes";
import { UploadModeSelector } from "@/components/UploadModeSelector";
import { ParsePreview, countDroppedByDiscardedRepeated } from "@/components/ParsePreview";
import { DuplicateWarning } from "@/components/DuplicateWarning";
import { Loader2, Send, CheckCircle, ArrowRight } from "lucide-react";
import type {
  ParsePreviewResult,
  ProcessOrdersResult,
  UploadConfig,
  ConfirmedOrder,
  ConfirmedAdicional,
  Group,
  Worker,
} from "@/lib/types";

interface RecentUpload {
  groupId: string;
  lastUploadAt: string;
  count: number;
  truncated?: boolean;
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit" });
}

function timeAgo(d: Date, now: Date): string {
  const mins = Math.round((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return "Hace un momento";
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24 && isSameLocalDay(d, now)) return `Hace ${hours} h`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameLocalDay(d, yesterday)) return "Ayer";
  const days = Math.max(2, Math.round(hours / 24));
  if (days < 7) return `Hace ${days} días`;
  return d.toLocaleDateString("es-PE", { day: "numeric", month: "short" });
}

function StepTitle({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#34201A] text-[12px] font-bold text-[#FFF6EE]">
        {n}
      </span>
      <span className="text-[15px] font-bold text-[#34201A]">{children}</span>
    </div>
  );
}

export default function UploadPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [uploadConfig, setUploadConfig] = useState<UploadConfig>({
    mode: "full_file",
  });
  const [preview, setPreview] = useState<ParsePreviewResult | null>(null);
  const [manualAssignments, setManualAssignments] = useState<Map<number, Worker>>(new Map());
  const [discardedRepeated, setDiscardedRepeated] = useState<Set<string>>(new Set());
  const [markedAsAdicional, setMarkedAsAdicional] = useState<Set<number>>(new Set());
  // PRODUCCIÓN: optional notes per adicional. Keys: "a:<index in adicionalesDetailed>" / "m:<index in matched>"
  const [adicionalNotes, setAdicionalNotes] = useState<Record<string, string>>({});
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showDupWarning, setShowDupWarning] = useState(false);
  const [result, setResult] = useState<ProcessOrdersResult | null>(null);
  const [recentUploads, setRecentUploads] = useState<RecentUpload[]>([]);

  // Load groups on mount
  useEffect(() => {
    fetch("/api/groups")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setGroups(data);
      })
      .catch(() => toast.error("Error al cargar grupos"));
  }, []);

  // Recent uploads (derived from orders, read-only). Refreshed after each save.
  useEffect(() => {
    fetch("/api/orders/recent-uploads")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setRecentUploads(data);
      })
      .catch(() => {});
  }, [result]);

  // Load workers when group changes
  useEffect(() => {
    if (!selectedGroupId) { setWorkers([]); return; }
    fetch(`/api/workers?groupId=${selectedGroupId}`)
      .then((r) => r.json())
      .then((data) => { if (Array.isArray(data)) setWorkers(data); })
      .catch(() => {});
  }, [selectedGroupId]);

  // Process file
  const handleProcess = useCallback(async () => {
    if (!file || !selectedGroupId) {
      toast.error("Selecciona un grupo y un archivo");
      return;
    }

    setProcessing(true);
    setPreview(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("groupId", selectedGroupId);
      formData.append("mode", uploadConfig.mode);
      if (uploadConfig.specificDate)
        formData.append("specificDate", uploadConfig.specificDate);
      if (uploadConfig.startDate)
        formData.append("startDate", uploadConfig.startDate);
      if (uploadConfig.endDate)
        formData.append("endDate", uploadConfig.endDate);

      const response = await fetch("/api/parse-txt", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        toast.error(data.error || "Error al procesar el archivo");
        return;
      }

      setPreview(data as ParsePreviewResult);
      setManualAssignments(new Map());
      setDiscardedRepeated(new Set());
      setMarkedAsAdicional(new Set());
      setAdicionalNotes({});
      toast.success(
        `Procesado: ${data.summary.matchedCount} emparejados, ${data.summary.unmatchedCount} sin emparejar`
      );
    } catch (error) {
      toast.error("Error de conexion al procesar el archivo");
    } finally {
      setProcessing(false);
    }
  }, [file, selectedGroupId, uploadConfig]);

  // Save orders
  const handleSave = useCallback(
    async (replaceDuplicates: boolean) => {
      if (!preview) return;

      setSaving(true);
      setShowDupWarning(false);

      try {
        // Build confirmed orders from matched results + manual assignments.
        // For discarded repeated groups, keep only the first occurrence per workerId|date.
        // For user-marked-as-adicional (PRODUCCIÓN), exclude from orders entirely.
        const seenRepeated = new Map<string, number>();
        const autoOrders: ConfirmedOrder[] = preview.matched
          .filter((m, idx) => {
            if (!m.worker) return false;
            if (markedAsAdicional.has(idx)) return false;
            const key = `${m.worker.id}|${m.parsedOrder.date}`;
            if (!discardedRepeated.has(key)) return true;
            const seen = seenRepeated.get(key) ?? 0;
            seenRepeated.set(key, seen + 1);
            return seen === 0; // keep only the first occurrence
          })
          .map((m) => ({
            workerId: m.worker!.id,
            date: m.parsedOrder.date,
            source: "whatsapp" as const,
            notes: m.parsedOrder.rawText,
            rawText: m.parsedOrder.rawText,
          }));

        // Merge user-marked-as-adicional into the adicionales count
        const adicionales = { ...preview.adicionales };
        for (const idx of markedAsAdicional) {
          const m = preview.matched[idx];
          if (!m) continue;
          adicionales[m.parsedOrder.date] = (adicionales[m.parsedOrder.date] || 0) + 1;
        }

        // Every group: persist adicionales as orders (one row per unit), each with the
        // original TXT text ("Elvis Camargo/76623835/adicional") as its comment.
        const confirmedAdicionales: ConfirmedAdicional[] = [];
        (preview.adicionalesDetailed ?? []).forEach((rec, i) => {
          const note = adicionalNotes[`a:${i}`]?.trim() || null;
          for (let k = 0; k < rec.count; k++) {
            confirmedAdicionales.push({ date: rec.date, rawText: adicionalText(rec.rawText), note });
          }
        });
        for (const idx of markedAsAdicional) {
          const m = preview.matched[idx];
          if (!m) continue;
          confirmedAdicionales.push({
            date: m.parsedOrder.date,
            rawText: adicionalText(m.parsedOrder.rawText),
            note: adicionalNotes[`m:${idx}`]?.trim() || null,
          });
        }

        const manualOrders: ConfirmedOrder[] = Array.from(manualAssignments.entries()).map(
          ([idx, worker]) => ({
            workerId: worker.id,
            date: preview.unmatched[idx].parsedOrder.date,
            source: "whatsapp" as const,
            notes: preview.unmatched[idx].parsedOrder.rawText,
            rawText: preview.unmatched[idx].parsedOrder.rawText,
          })
        );

const confirmedOrders: ConfirmedOrder[] = [...autoOrders, ...manualOrders];

        const response = await fetch("/api/process-orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            groupId: preview.groupId,
            fileName: preview.fileName,
            confirmedOrders,
            newWorkers: preview.newWorkers,
            adicionales,
            confirmedAdicionales,
            replaceDuplicates,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          toast.error(data.error || "Error al guardar pedidos");
          return;
        }

        setResult(data as ProcessOrdersResult);
        toast.success(
          `Guardado: ${data.ordersCreated} pedidos creados, ${data.newWorkersAdded} nuevos trabajadores`
        );
      } catch (error) {
        toast.error("Error de conexion al guardar");
      } finally {
        setSaving(false);
      }
    },
    [preview, manualAssignments, discardedRepeated, markedAsAdicional, adicionalNotes]
  );

  // Adicionales that will be saved (auto-detected units + marked from Emparejados)
  const adicionalesToSave = preview
    ? (preview.adicionalesDetailed ?? []).reduce((s, r) => s + r.count, 0) + markedAsAdicional.size
    : 0;

  // Orders that will be saved: a discarded repeated group of N drops N - 1 (keeps 1).
  const ordersToSaveCount = preview
    ? preview.matched.length +
      manualAssignments.size -
      countDroppedByDiscardedRepeated(preview.matched, discardedRepeated, markedAsAdicional) -
      markedAsAdicional.size
    : 0;

  // Confirm save — check for duplicates first
  const handleConfirmSave = useCallback(() => {
    if (!preview) return;
    if (preview.duplicates.length > 0) {
      setShowDupWarning(true);
    } else {
      handleSave(false);
    }
  }, [preview, handleSave]);

  const now = new Date();
  const recentByGroup = new Map(recentUploads.map((u) => [u.groupId, u]));

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-12 sm:pt-10 sm:pb-24 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Subir TXT</h1>
        <p className="mt-1.5 text-[15px] text-[#6E5A50]">
          Procesa el chat exportado de un grupo de WhatsApp para registrar sus pedidos.
        </p>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          {/* Configuration */}
          <div className="flex flex-col gap-7 rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB] p-6">
            <div className="flex flex-col gap-3">
              <StepTitle n={1}>Grupo de WhatsApp</StepTitle>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
                {groups.map((g) => {
                  const active = g.id === selectedGroupId;
                  const last = recentByGroup.get(g.id);
                  const lastDate = last ? new Date(last.lastUploadAt) : null;
                  const loadedToday = lastDate ? isSameLocalDay(lastDate, now) : false;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedGroupId(g.id)}
                      aria-pressed={active}
                      className={`flex flex-col items-start gap-1 rounded-xl border-[1.5px] px-3.5 py-3 text-left transition-colors ${
                        active
                          ? "border-[#D9583C] bg-[#FDF1EA]"
                          : "border-[#EADDD1] bg-white hover:border-[#DCCABE] hover:bg-[#FFF8F3]"
                      }`}
                    >
                      <span className="flex items-center gap-2 text-[14px] font-semibold text-[#34201A]">
                        <span
                          className="h-2 w-2 shrink-0 rounded-[2px]"
                          style={{ background: groupColor(g.name) }}
                        />
                        {g.name}
                      </span>
                      <span
                        className="text-[12px]"
                        style={{ color: loadedToday ? "#8A7366" : "#A9412A" }}
                      >
                        {loadedToday && lastDate
                          ? `Cargado hoy · ${formatTime(lastDate)}`
                          : "Pendiente hoy"}
                      </span>
                    </button>
                  );
                })}
                {groups.length === 0 && (
                  <p className="text-[13px] text-[#8A7366]">Cargando grupos…</p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <StepTitle n={2}>Modo de procesamiento</StepTitle>
              <UploadModeSelector config={uploadConfig} onChange={setUploadConfig} />
            </div>

            <div className="flex flex-col gap-3">
              <StepTitle n={3}>Archivo</StepTitle>
              <FileUploader
                accept=".txt"
                onFileSelect={setFile}
                selectedFile={file}
                onClear={() => {
                  setFile(null);
                  setPreview(null);
                  setResult(null);
                }}
                label="Arrastra el .txt aquí o haz clic para elegirlo"
                hint="En WhatsApp: ⋮ › Más › Exportar chat › Sin archivos"
              />
            </div>

            <Button
              onClick={handleProcess}
              disabled={!file || !selectedGroupId || processing}
              className="h-[46px] w-full rounded-xl text-[15px]"
              size="lg"
            >
              {processing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Procesando...
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" />
                  Procesar archivo
                </>
              )}
            </Button>
          </div>

          {/* Result */}
          {result && (
            <div className="flex flex-col gap-[18px] rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB] p-6">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E7F0E1] text-[#3F6536]">
                  <CheckCircle className="h-[22px] w-[22px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[16px] font-bold text-[#34201A]">
                    Pedidos guardados exitosamente
                    {preview ? ` · ${preview.groupName}` : ""}
                  </div>
                  <div className="text-[13px] text-[#6E5A50]">Hace un momento</div>
                </div>
                {preview && (
                  <Link
                    href={`/groups/${preview.groupId}`}
                    className="flex h-[38px] items-center gap-1.5 rounded-[10px] border border-[#E2D3C5] bg-[#FFFDFB] px-3.5 text-[13px] font-semibold text-[#34201A] hover:bg-[#FBF2EA]"
                  >
                    Ver en la grilla
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
              {/* Total = pedidos creados + adicionales guardados (same rule as the preview "Total" tile) */}
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-[14px] border-[1.5px] border-[#D9583C] bg-[#FDF1EA] px-4 py-3.5">
                <div>
                  <div className="text-[12px] font-semibold text-[#A9412A]">Total guardado</div>
                  <div className="mt-0.5 text-[30px] font-bold leading-tight tabular-nums text-[#34201A]">
                    {result.ordersCreated + (result.adicionalesCreated ?? 0)}
                  </div>
                </div>
                <div className="text-[13px] tabular-nums text-[#6E5A50]">
                  {result.ordersCreated} pedido{result.ordersCreated !== 1 ? "s" : ""} +{" "}
                  {result.adicionalesCreated ?? 0} adicional{(result.adicionalesCreated ?? 0) !== 1 ? "es" : ""}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { label: "Pedidos creados", value: result.ordersCreated, color: "#3F6536" },
                  { label: "Pedidos reemplazados", value: result.ordersReplaced, color: "#34201A" },
                  { label: "Nuevos trabajadores", value: result.newWorkersAdded, color: "#34201A" },
                  ...((result.adicionalesCreated ?? 0) > 0
                    ? [{ label: "Adicionales guardados", value: result.adicionalesCreated ?? 0, color: "#6B3F5C" }]
                    : []),
                  ...(result.errors.length > 0
                    ? [{ label: "Errores", value: result.errors.length, color: "#A9412A" }]
                    : []),
                ].map((t) => (
                  <div key={t.label} className="rounded-[14px] bg-[#FBF6F0] px-4 py-3.5">
                    <div className="text-[12px] text-[#8A7366]">{t.label}</div>
                    <div
                      className="mt-0.5 text-[24px] font-bold tabular-nums"
                      style={{ color: t.color }}
                    >
                      {t.value}
                    </div>
                  </div>
                ))}
              </div>
              <div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setFile(null);
                    setPreview(null);
                    setResult(null);
                  }}
                >
                  Procesar otro archivo
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Últimas cargas (derived from orders) */}
        <div className="min-w-0 rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB] px-[22px] pt-5 pb-2">
          <h2 className="mb-2 text-[16px] font-bold text-[#34201A]">Últimas cargas</h2>
          {recentUploads.length === 0 ? (
            <p className="border-t border-[#F3EAE1] py-3 text-[13px] text-[#8A7366]">
              Aún no hay cargas registradas.
            </p>
          ) : (
            recentUploads.map((u) => {
              const g = groups.find((x) => x.id === u.groupId);
              const d = new Date(u.lastUploadAt);
              return (
                <div
                  key={u.groupId}
                  className="flex items-center gap-3 border-t border-[#F3EAE1] py-3"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{ background: groupColor(g?.name ?? "") }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-semibold text-[#34201A]">
                      {g?.name ?? "Grupo"}
                    </div>
                    <div className="text-[12px] text-[#8A7366]">
                      {timeAgo(d, now)} ·{" "}
                      {d.toLocaleDateString("es-PE", { day: "numeric", month: "short" })},{" "}
                      {formatTime(d)}
                    </div>
                  </div>
                  <span className="text-[13px] tabular-nums text-[#4A342B]">
                    {u.count}
                    {u.truncated ? "+" : ""} pedidos
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Preview */}
      {preview && !result && (
        <>
          <ParsePreview
              preview={preview}
              workers={workers}
              manualAssignments={manualAssignments}
              onManualAssign={(idx, worker) => {
                setManualAssignments((prev) => {
                  const next = new Map(prev);
                  if (worker) next.set(idx, worker);
                  else next.delete(idx);
                  return next;
                });
              }}
              discardedRepeated={discardedRepeated}
              onToggleRepeated={(key) => {
                setDiscardedRepeated((prev) => {
                  const next = new Set(prev);
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  return next;
                });
              }}
              adicionalNotes={adicionalNotes}
              onChangeAdicionalNote={(key, value) =>
                setAdicionalNotes((prev) => ({ ...prev, [key]: value }))
              }
              markedAsAdicional={markedAsAdicional}
              onToggleAdicional={(idx) => {
                setMarkedAsAdicional((prev) => {
                  const next = new Set(prev);
                  if (next.has(idx)) next.delete(idx); else next.add(idx);
                  return next;
                });
              }}
            />

          <div className="flex justify-end gap-4">
            <Button
              variant="outline"
              onClick={() => {
                setPreview(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmSave}
              disabled={saving || ordersToSaveCount + adicionalesToSave === 0}
              size="lg"
            >
              {saving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Guardando...
                </>
              ) : (
                <>
                  <CheckCircle className="mr-2 h-4 w-4" />
                  Confirmar y guardar ({ordersToSaveCount} pedidos
                  {adicionalesToSave > 0 ? ` + ${adicionalesToSave} adicional${adicionalesToSave !== 1 ? "es" : ""}` : ""})
                </>
              )}
            </Button>
          </div>
        </>
      )}

      {/* Duplicate warning dialog */}
      {preview && (
        <DuplicateWarning
          duplicates={preview.duplicates}
          open={showDupWarning}
          onReplace={() => handleSave(true)}
          onCancel={() => setShowDupWarning(false)}
        />
      )}
    </div>
  );
}
