"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FileUploader } from "@/components/FileUploader";
import { GroupSelector } from "@/components/GroupSelector";
import { UploadModeSelector } from "@/components/UploadModeSelector";
import { ParsePreview, countDroppedByDiscardedRepeated } from "@/components/ParsePreview";
import { DuplicateWarning } from "@/components/DuplicateWarning";
import { Loader2, Send, CheckCircle } from "lucide-react";
import type {
  ParsePreviewResult,
  ProcessOrdersResult,
  UploadConfig,
  ConfirmedOrder,
  ConfirmedAdicional,
  Group,
  Worker,
} from "@/lib/types";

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

  // Load groups on mount
  useEffect(() => {
    fetch("/api/groups")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setGroups(data);
      })
      .catch(() => toast.error("Error al cargar grupos"));
  }, []);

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

        // PRODUCCIÓN only: persist adicionales as orders (one row per unit).
        // Other groups keep registering adicionales by hand to avoid double counting.
        let confirmedAdicionales: ConfirmedAdicional[] | undefined;
        if (/PRODUCC/i.test(preview.groupName)) {
          confirmedAdicionales = [];
          (preview.adicionalesDetailed ?? []).forEach((rec, i) => {
            const note = adicionalNotes[`a:${i}`]?.trim() || null;
            for (let k = 0; k < rec.count; k++) {
              confirmedAdicionales!.push({ date: rec.date, rawText: rec.rawText, note });
            }
          });
          for (const idx of markedAsAdicional) {
            const m = preview.matched[idx];
            if (!m) continue;
            confirmedAdicionales.push({
              date: m.parsedOrder.date,
              rawText: m.parsedOrder.rawText,
              note: adicionalNotes[`m:${idx}`]?.trim() || null,
            });
          }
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

  // PRODUCCIÓN: adicionales that will be saved (auto-detected units + marked from Emparejados)
  const adicionalesToSave =
    preview && /PRODUCC/i.test(preview.groupName)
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Subir archivo TXT</h1>
        <p className="text-muted-foreground mt-1">
          Sube el archivo TXT exportado de un grupo de WhatsApp para procesar
          los pedidos
        </p>
      </div>

      {/* Configuration */}
      <Card>
        <CardHeader>
          <CardTitle>Configuracion</CardTitle>
          <CardDescription>
            Selecciona el grupo y el modo de procesamiento
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <GroupSelector
            groups={groups}
            value={selectedGroupId}
            onChange={setSelectedGroupId}
            label="Grupo de WhatsApp"
            placeholder="Seleccionar grupo..."
            id="upload-group"
          />

          <UploadModeSelector
            config={uploadConfig}
            onChange={setUploadConfig}
          />

          <FileUploader
            accept=".txt"
            onFileSelect={setFile}
            selectedFile={file}
            onClear={() => {
              setFile(null);
              setPreview(null);
              setResult(null);
            }}
            label="Arrastra el archivo TXT de WhatsApp aqui"
          />

          <Button
            onClick={handleProcess}
            disabled={!file || !selectedGroupId || processing}
            className="w-full"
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
        </CardContent>
      </Card>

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
              disabled={saving || ordersToSaveCount === 0}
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
                  {adicionalesToSave > 0 ? ` + ${adicionalesToSave} adicionales` : ""})
                </>
              )}
            </Button>
          </div>
        </>
      )}

      {/* Result */}
      {result && (
        <Card className="border-green-200 bg-green-50/50">
          <CardHeader>
            <CardTitle className="text-green-700">
              Pedidos guardados exitosamente
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p>Pedidos creados: <strong>{result.ordersCreated}</strong></p>
            <p>Pedidos reemplazados: <strong>{result.ordersReplaced}</strong></p>
            {(result.adicionalesCreated ?? 0) > 0 && (
              <p>Adicionales guardados: <strong>{result.adicionalesCreated}</strong></p>
            )}
            <p>
              Nuevos trabajadores: <strong>{result.newWorkersAdded}</strong>
            </p>
            {result.errors.length > 0 && (
              <p className="text-destructive">
                Errores: <strong>{result.errors.length}</strong>
              </p>
            )}
            <div className="pt-4">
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
          </CardContent>
        </Card>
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
