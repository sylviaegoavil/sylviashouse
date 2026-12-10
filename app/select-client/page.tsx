"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Loader2, ArrowRight } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { C, FONT } from "@/lib/design-tokens";
import { sectionForClient, sectionHome } from "@/lib/client-sections";

interface ClientStats {
  groups: number;
  workers: number;
}

/** GRUNDFOS card: active people of its padrón, by group. */
interface GrundfosStats {
  activos: number;
  porGrupo: { gpe: number; externo: number; lider: number };
}

/** Full name exactly as in the profile (no truncation); no name → by role ("admin") or generic. */
function greetingName(fullName: string | null | undefined, role: string): string | null {
  const name = (fullName ?? "").trim().replace(/\s+/g, " ");
  if (name) return name;
  return role === "super_admin" || role === "client_admin" ? "admin" : null;
}

/** The client saved in the cookie (the user's last choice), if any. */
function lastChosenClientId(): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(/(?:^|;\s*)sh_client_id=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export default function SelectClientPage() {
  const router = useRouter();
  const { profile, clients, selectClient, loading } = useAuth();
  const [stats, setStats] = useState<Record<string, ClientStats> | null>(null);
  const [gfStats, setGfStats] = useState<GrundfosStats | null>(null);
  const [selecting, setSelecting] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);

  const activeClients = clients.filter((c) => c.is_active);
  const name = greetingName(profile?.full_name, profile?.role ?? "");

  useEffect(() => {
    if (loading) return;
    if (!profile) return;
    setLastId(lastChosenClientId());
    // Only one client → nothing to choose: select it and go to its section.
    if (activeClients.length <= 1) {
      const only = activeClients[0];
      if (only) selectClient(only.id).then(() => router.replace(sectionHome(sectionForClient(only))));
      else router.replace("/");
      return;
    }
    if (profile.role === "super_admin") {
      fetch("/api/admin/clients/stats")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setStats(d))
        .catch(() => {});
    }
    // GRUNDFOS's tables are admin-only (same rule as its section).
    if (profile.role !== "readonly" && activeClients.some((c) => sectionForClient(c) === "grundfos")) {
      fetch("/api/grundfos/resumen")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setGfStats(d))
        .catch(() => {});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, profile, clients]);

  async function handleSelect(clientId: string) {
    const client = activeClients.find((c) => c.id === clientId);
    setSelecting(clientId);
    await selectClient(clientId);
    router.push(sectionHome(sectionForClient(client)));
  }

  if (loading || !profile || activeClients.length <= 1) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" style={{ color: C.muted }} />
      </div>
    );
  }

  return (
    // Full screen (no sidebar), content centered both ways; footer below.
    <div className="flex flex-1 items-center justify-center px-4 py-12" style={{ fontFamily: FONT.sans, color: C.ink }}>
    <div className="w-full max-w-3xl">
      <div className="mb-10 text-center">
        <span
          className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
          style={{ background: C.selectedHead, color: C.accent }}
        >
          <Building2 className="h-7 w-7" />
        </span>
        <h1 className="m-0 leading-[1.1]" style={{ fontFamily: FONT.serif, fontSize: "clamp(28px, 3.2vw, 40px)" }}>
          {name ? `Hola ${name}, ¿Con quién trabajamos hoy?` : "Hola, ¿Con quién trabajamos hoy?"}
        </h1>
        <p className="mt-1.5 text-[15px]" style={{ color: C.mutedStrong }}>
          Puedes cambiarlo cuando quieras desde el menú, sin volver a iniciar sesión.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {activeClients.map((client) => {
          const s = stats?.[client.id];
          const isLast = client.id === lastId;
          const isLoading = selecting === client.id;
          const isGrundfos = sectionForClient(client) === "grundfos";

          return (
            <button
              key={client.id}
              onClick={() => handleSelect(client.id)}
              disabled={selecting !== null}
              className={`group w-full rounded-2xl p-6 text-left transition-all hover:-translate-y-0.5 hover:shadow-md ${
                selecting !== null && !isLoading ? "opacity-50" : ""
              }`}
              style={{
                background: C.cardBg,
                border: `1.5px solid ${isLast ? C.accent : C.cardBorder}`,
                boxShadow: isLast ? `0 0 0 3px ${C.selectedHead}` : undefined,
              }}
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-lg font-bold leading-tight">{client.name}</p>
                  {client.ruc && (
                    <p className="mt-0.5 text-xs" style={{ color: C.muted, fontFamily: FONT.mono }}>RUC {client.ruc}</p>
                  )}
                </div>
                {isLoading ? (
                  <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin" style={{ color: C.accent }} />
                ) : isLast ? (
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold"
                    style={{ background: C.selectedHead, color: C.orderFg }}
                  >
                    Última elección
                  </span>
                ) : null}
              </div>
              <div className="flex items-end justify-between gap-3">
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm" style={{ color: C.muted }}>
                  {isGrundfos ? (
                    gfStats ? (
                      <>
                        <span>
                          <span className="font-semibold" style={{ color: C.ink }}>{gfStats.activos}</span>{" "}
                          {gfStats.activos === 1 ? "persona activa" : "personas activas"}
                        </span>
                        <span>
                          GPE <span className="font-semibold" style={{ color: C.ink }}>{gfStats.porGrupo.gpe}</span>
                          {" · "}Externo <span className="font-semibold" style={{ color: C.ink }}>{gfStats.porGrupo.externo}</span>
                          {" · "}Líderes <span className="font-semibold" style={{ color: C.ink }}>{gfStats.porGrupo.lider}</span>
                        </span>
                      </>
                    ) : null
                  ) : s ? (
                    <>
                      <span>
                        <span className="font-semibold" style={{ color: C.ink }}>{s.groups}</span>{" "}
                        {s.groups === 1 ? "grupo" : "grupos"}
                      </span>
                      <span>
                        <span className="font-semibold" style={{ color: C.ink }}>{s.workers}</span>{" "}
                        {s.workers === 1 ? "trabajador activo" : "trabajadores activos"}
                      </span>
                    </>
                  ) : null}
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-0.5" style={{ color: C.accent }} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
    </div>
  );
}
