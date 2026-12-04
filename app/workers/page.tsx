"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GroupSelector } from "@/components/GroupSelector";
import { InactiveWorkersPanel } from "@/components/InactiveWorkersPanel";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Search,
  Plus,
  Upload,
  Edit,
  UserCheck,
  UserX,
  Trash2,
  Loader2,
} from "lucide-react";
import type { Group, Worker } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

export default function WorkersPage() {
  const { profile } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";

  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<"list" | "inactive">("list");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  // Delete modal: worker + optional orderCount (set when API returns 409)
  const [deleteModal, setDeleteModal] = useState<{ worker: Worker; orderCount?: number } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Add/edit dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
  const [formData, setFormData] = useState({
    full_name: "",
    doc_number: "",
    doc_type: "DNI" as "DNI" | "CE",
  });
  const [dniLookupLoading, setDniLookupLoading] = useState(false);

  // Load groups
  useEffect(() => {
    fetch("/api/groups")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setGroups(data);
      })
      .catch(() => toast.error("Error al cargar grupos"));
  }, []);

  // Load workers
  const loadWorkers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedGroupId) params.set("groupId", selectedGroupId);
      if (search) params.set("search", search);

      const response = await fetch(`/api/workers?${params}`);
      const data = await response.json();

      if (Array.isArray(data)) {
        setWorkers(data);
      }
    } catch {
      toast.error("Error al cargar trabajadores");
    } finally {
      setLoading(false);
    }
  }, [selectedGroupId, search]);

  useEffect(() => {
    loadWorkers();
  }, [loadWorkers]);

  const visibleWorkers = workers.filter((w) =>
    statusFilter === "all" ? true : statusFilter === "active" ? w.is_active : !w.is_active
  );

  // Open add dialog
  const handleAdd = () => {
    setEditingWorker(null);
    setFormData({
      full_name: "",
      doc_number: "",
      doc_type: "DNI",
    });
    setDialogOpen(true);
  };

  // Open edit dialog
  const handleEdit = (worker: Worker) => {
    setEditingWorker(worker);
    setFormData({
      full_name: worker.full_name,
      doc_number: worker.doc_number,
      doc_type: worker.doc_type,
    });
    setDialogOpen(true);
  };

  // Look up full name by DNI
  const lookupDni = async () => {
    const dni = formData.doc_number.trim();
    if (!/^\d{8}$/.test(dni)) {
      toast.error("El DNI debe tener 8 dígitos");
      return;
    }
    setDniLookupLoading(true);
    try {
      const res = await fetch(`/api/workers/consultar-dni?dni=${dni}`);
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Error al consultar DNI");
        return;
      }
      setFormData((prev) => ({ ...prev, full_name: (data.fullName ?? "").toUpperCase() }));
      toast.success("Nombre completado automáticamente");
    } catch {
      toast.error("Error de conexión al consultar DNI");
    } finally {
      setDniLookupLoading(false);
    }
  };

  // Save worker
  const handleSave = async () => {
    if (!selectedGroupId && !editingWorker) {
      toast.error("Selecciona un grupo primero");
      return;
    }

    try {
      if (editingWorker) {
        // Update
        const response = await fetch("/api/workers", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editingWorker.id,
            ...formData,
          }),
        });
        if (!response.ok) {
          const data = await response.json();
          toast.error(data.error || "Error al actualizar");
          return;
        }
        toast.success("Trabajador actualizado");
      } else {
        // Create
        const response = await fetch("/api/workers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            group_id: selectedGroupId,
            ...formData,
          }),
        });
        if (!response.ok) {
          const data = await response.json();
          toast.error(data.error || "Error al crear");
          return;
        }
        toast.success("Trabajador creado");
      }

      setDialogOpen(false);
      loadWorkers();
    } catch {
      toast.error("Error de conexion");
    }
  };

  // Delete worker
  const handleDeleteConfirm = async () => {
    if (!deleteModal) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/workers?id=${deleteModal.worker.id}`, { method: "DELETE" });
      const data = await res.json();
      if (res.status === 409) {
        setDeleteModal({ ...deleteModal, orderCount: data.orderCount });
      } else if (res.ok) {
        toast.success(`${deleteModal.worker.full_name} eliminado`);
        setDeleteModal(null);
        loadWorkers();
      } else {
        toast.error(data.error ?? "Error al eliminar");
      }
    } catch {
      toast.error("Error de conexión");
    } finally {
      setDeleting(false);
    }
  };

  // Toggle active
  const handleToggleActive = async (worker: Worker) => {
    try {
      // super_admin goes through the guarded, audited endpoint; other roles keep the
      // previous behaviour (unchanged permissions).
      const response = isSuperAdmin
        ? await fetch("/api/workers/bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: worker.is_active ? "deactivate" : "activate",
              ids: [worker.id],
            }),
          })
        : await fetch("/api/workers", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: worker.id,
              is_active: !worker.is_active,
            }),
          });
      if (response.ok) {
        toast.success(
          worker.is_active
            ? "Trabajador desactivado"
            : "Trabajador activado"
        );
        loadWorkers();
      } else {
        const data = await response.json().catch(() => ({}));
        toast.error(data.error ?? "Error al cambiar estado");
      }
    } catch {
      toast.error("Error al cambiar estado");
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-12 sm:pt-10 sm:pb-24 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Trabajadores</h1>
          <p className="mt-1.5 text-[15px] text-[#6E5A50]">
            Gestiona los trabajadores de cada grupo
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/workers/import">
            <Button variant="outline">
              <Upload className="mr-2 h-4 w-4" />
              Importar Excel
            </Button>
          </Link>
          <Button onClick={handleAdd} disabled={!selectedGroupId}>
            <Plus className="mr-2 h-4 w-4" />
            Agregar
          </Button>
        </div>
      </div>

      {/* View toggle */}
      <div className="flex gap-1 border-b border-[#EADDD1]">
        {([["list", "Lista"], ["inactive", "Sin actividad"]] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setView(key)}
            className="-mb-px h-11 border-b-2 px-3.5 text-sm font-semibold transition-colors"
            style={{
              borderColor: view === key ? "#C24E33" : "transparent",
              color: view === key ? "#34201A" : "#8A7366",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "inactive" && <InactiveWorkersPanel groups={groups} />}

      {/* Filters */}
      {view === "list" && (<>
      <Card className="py-3.5">
        <CardContent>
          <div className="flex flex-wrap gap-3">
            <div className="w-[250px]">
              <GroupSelector
                groups={groups}
                value={selectedGroupId}
                onChange={setSelectedGroupId}
                label=""
                includeAll
                allLabel="Todos los grupos"
                id="workers-group"
              />
            </div>
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Buscar por nombre o DNI (separar con comas para varios)"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}
              className="h-9 rounded-[10px] border border-input bg-white px-3 text-sm"
              aria-label="Estado"
            >
              <option value="all">Todos</option>
              <option value="active">Activos</option>
              <option value="inactive">Desactivados</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Workers table */}
      <Card>
        <CardHeader>
          <CardTitle>
            {visibleWorkers.length} trabajador{visibleWorkers.length !== 1 ? "es" : ""}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="max-h-[600px] overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>DNI</TableHead>
                  <TableHead>Nombre completo</TableHead>
                  <TableHead>Grupo</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleWorkers.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-center py-8 text-muted-foreground"
                    >
                      {loading
                        ? "Cargando..."
                        : "No se encontraron trabajadores"}
                    </TableCell>
                  </TableRow>
                )}
                {visibleWorkers.map((w) => (
                  <TableRow
                    key={w.id}
                    className={!w.is_active ? "opacity-50" : ""}
                  >
                    <TableCell className="font-mono text-xs text-[#6E5A50]">{w.doc_number}</TableCell>
                    <TableCell className="font-semibold">{w.full_name}</TableCell>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                      {groups.find((g) => g.id === w.group_id)?.name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{w.doc_type}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={w.is_active ? "bg-[#E7F0E1] text-[#3F6536]" : "bg-[#FCE9DF] text-[#A9412A]"}
                      >
                        {w.is_active ? "Activo" : "Inactivo"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleEdit(w)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        {w.is_active ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Desactivar"
                            onClick={() => handleToggleActive(w)}
                          >
                            <UserX className="h-4 w-4" />
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-green-700 border-green-300 hover:bg-green-50"
                            onClick={() => handleToggleActive(w)}
                          >
                            <UserCheck className="h-4 w-4 mr-1" />
                            Activar
                          </Button>
                        )}
                        {isSuperAdmin && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-500 hover:text-red-700 hover:bg-red-50"
                            onClick={() => setDeleteModal({ worker: w })}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      </>)}

      {/* Delete confirmation modal */}
      {deleteModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-[20px] border border-[#EEE3D8] shadow-lg w-full max-w-sm p-6 space-y-4">
            {deleteModal.orderCount !== undefined ? (
              <>
                <h2 className="font-semibold text-base">No se puede eliminar</h2>
                <p className="text-sm text-muted-foreground">
                  <strong>{deleteModal.worker.full_name}</strong> tiene{" "}
                  <strong>{deleteModal.orderCount} pedido{deleteModal.orderCount !== 1 ? "s" : ""}</strong> registrados.
                  No se puede eliminar, solo desactivar.
                </p>
                <div className="flex justify-end">
                  <Button variant="outline" onClick={() => setDeleteModal(null)}>Cerrar</Button>
                </div>
              </>
            ) : (
              <>
                <h2 className="font-semibold text-base flex items-center gap-2 text-red-700">
                  <Trash2 className="h-4 w-4" /> Eliminar trabajador
                </h2>
                <p className="text-sm">
                  ¿Eliminar a <strong>{deleteModal.worker.full_name}</strong>?{" "}
                  Esta acción no se puede deshacer.
                </p>
                <div className="flex gap-2 justify-end">
                  <Button variant="outline" onClick={() => setDeleteModal(null)} disabled={deleting}>
                    Cancelar
                  </Button>
                  <Button
                    className="bg-[#B4472F] hover:bg-[#8E3420] text-white"
                    onClick={handleDeleteConfirm}
                    disabled={deleting}
                  >
                    {deleting ? "Eliminando..." : "Eliminar"}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add/Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingWorker ? "Editar trabajador" : "Agregar trabajador"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="full-name">Nombre completo</Label>
              <Input
                id="full-name"
                className="mt-1"
                value={formData.full_name}
                onChange={(e) =>
                  setFormData({ ...formData, full_name: e.target.value.toUpperCase() })
                }
                placeholder="NOMBRE APELLIDO"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Numero de documento</Label>
                <div className="mt-1 flex gap-1">
                  <Input
                    value={formData.doc_number}
                    onChange={(e) =>
                      setFormData({ ...formData, doc_number: e.target.value })
                    }
                    onKeyDown={(e) =>
                      e.key === "Enter" && formData.doc_type === "DNI" && lookupDni()
                    }
                    placeholder="12345678"
                    maxLength={9}
                  />
                  {formData.doc_type === "DNI" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="shrink-0"
                      disabled={!/^\d{8}$/.test(formData.doc_number) || dniLookupLoading}
                      onClick={lookupDni}
                    >
                      {dniLookupLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        "Buscar"
                      )}
                    </Button>
                  )}
                </div>
              </div>
              <div>
                <Label htmlFor="doc-type">Tipo de documento</Label>
                <select
                  id="doc-type"
                  value={formData.doc_type}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      doc_type: e.target.value as "DNI" | "CE",
                    })
                  }
                  className="mt-1 w-full h-9 rounded-[10px] border border-input bg-white px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                >
                  <option value="DNI">DNI</option>
                  <option value="CE">CE</option>
                </select>
              </div>
            </div>

          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSave}>
              {editingWorker ? "Guardar cambios" : "Agregar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
