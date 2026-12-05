"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Info, Loader2, MailX, Send, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/AuthProvider";
import {
  BUCKETS, DEFAULT_ALERTAS, DIAS_AVISO_OPCIONES, FALLBACK_RECIPIENT, startOfToday, toView,
  type AlertasConfig, type Documento, type RecordatorioVencido,
} from "@/lib/documentos";
import { Segmented, sectionLabelCls, serif } from "@/components/vigencias/shared";

const REC_OPTS: { value: RecordatorioVencido; label: string }[] = [
  { value: "diario", label: "Diario" },
  { value: "semanal", label: "Semanal" },
  { value: "no", label: "No" },
];

/**
 * "Alertas por correo" — configuration only. Nothing is sent from here yet:
 * the real sending and the cron job are the next phase (Paso B).
 */
export default function AlertasPage() {
  const { profile, loading: authLoading } = useAuth();
  const isAdmin = profile?.role === "super_admin" || profile?.role === "client_admin";

  const [cfg, setCfg] = useState<AlertasConfig | null>(null);
  const [saved, setSaved] = useState<AlertasConfig | null>(null);
  const [docs, setDocs] = useState<Documento[]>([]);
  const [mailIn, setMailIn] = useState("");
  const [saving, setSaving] = useState(false);
  const [missingTable, setMissingTable] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (authLoading || !isAdmin) return;
    fetch("/api/documentos/alertas")
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!r.ok) { setMissingTable(!!body?.missingTable); return DEFAULT_ALERTAS; }
        return body as AlertasConfig;
      })
      .catch(() => DEFAULT_ALERTAS)
      .then((c) => { setCfg(c); setSaved(c); });
    fetch("/api/documentos")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setDocs(Array.isArray(d) ? d : []))
      .catch(() => setDocs([]));
  }, [authLoading, isAdmin]);

  const today = useMemo(() => startOfToday(), []);
  const views = useMemo(() => (cfg ? docs.map((d) => toView(d, today, cfg)) : []), [docs, today, cfg]);

  if (authLoading || (isAdmin && !cfg)) {
    return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-[#C24E33]" /></div>;
  }
  if (!isAdmin || !cfg) {
    return (
      <div className="mx-auto flex max-w-[600px] flex-col items-center gap-3 px-4 py-24 text-center">
        <ShieldAlert className="h-10 w-10 text-[#B8A395]" />
        <h1 className="text-[28px]">Solo administradores</h1>
        <p className="text-[#6E5A50]">Esta sección es visible solo para administradores.</p>
      </div>
    );
  }

  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved);
  const recipients = cfg.destinatarios.length ? cfg.destinatarios : [FALLBACK_RECIPIENT];
  const days = [...cfg.dias_aviso].sort((a, b) => b - a);
  const summary = days.length ? `Avisos a ${days.join(", ")} días y el día del vencimiento` : "Solo el día del vencimiento";

  const addMail = () => {
    const v = mailIn.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(v)) { toast.error("Escribe un correo válido"); return; }
    if (!cfg.destinatarios.includes(v)) setCfg({ ...cfg, destinatarios: [...cfg.destinatarios, v] });
    setMailIn("");
  };
  const toggleDay = (n: number) =>
    setCfg({ ...cfg, dias_aviso: cfg.dias_aviso.includes(n) ? cfg.dias_aviso.filter((x) => x !== n) : [...cfg.dias_aviso, n] });

  // Real test email through Resend, to the saved recipients (or the fallback).
  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/documentos/alertas/test", { method: "POST" });
      const body = await res.json().catch(() => null);
      if (!res.ok) { toast.error(body?.error ?? `Error ${res.status}`); return; }
      const n = body.to?.length ?? 0;
      toast.success(`Correo de prueba enviado a ${n} ${n === 1 ? "destinatario" : "destinatarios"}`);
    } catch {
      toast.error("Error de conexión");
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    setSaving(true);
    const res = await fetch("/api/documentos/alertas", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cfg),
    });
    const body = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) { toast.error(body?.error ?? `Error ${res.status}`); return; }
    setCfg(body);
    setSaved(body);
    toast.success("Configuración guardada");
  };

  // Email preview: overdue + due within 30 days (what the alert would list).
  const venc = views.filter((d) => d.days < 0).length;
  const pronto = views.filter((d) => d.days >= 0 && d.days <= 30).length;
  const mailDocs = views.filter((d) => d.days <= 30).sort((a, b) => a.days - b.days);
  const subject = mailDocs.length
    ? `${mailDocs.length} ${mailDocs.length === 1 ? "documento requiere" : "documentos requieren"} tu atención`
    : "Todos los documentos están al día";
  const intro = venc
    ? `${venc} vencido${venc > 1 ? "s" : ""} y ${pronto} por vencer en los próximos 30 días.`
    : `${pronto} ${pronto === 1 ? "documento vence" : "documentos vencen"} en los próximos 30 días.`;

  const card = "flex flex-col rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB] p-5";

  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-5 px-4 py-8 sm:px-12 sm:pt-10 sm:pb-24">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="m-0 leading-[1.1]" style={{ ...serif, fontSize: "clamp(30px, 3.4vw, 44px)" }}>Alertas por correo</h1>
          <p className="mt-1.5 text-[15px] text-[#6E5A50]">{summary}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={sendTest}
            disabled={testing || missingTable || dirty}
            title={dirty ? "Guarda la configuración antes de enviar la prueba" : `Se envía a ${recipients.join(", ")}`}
            className="flex h-10 items-center gap-2 rounded-xl border border-[#E2D3C5] bg-[#FFFDFB] px-4 text-[14px] font-semibold text-[#34201A] hover:bg-[#FBF2EA] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {testing ? <Loader2 className="h-[19px] w-[19px] animate-spin" /> : <Send className="h-[19px] w-[19px]" />} Enviar correo de prueba
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving || missingTable}
            className="flex h-10 items-center gap-2 rounded-xl bg-[#C24E33] px-4 text-[14px] font-semibold text-white hover:bg-[#A9412A] disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar configuración
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-[16px] border border-[#EEE3D8] bg-[#FBF6F0] px-4 py-3 text-[13px] text-[#6E5A50]">
        <Info className="mt-px h-[18px] w-[18px] shrink-0 text-[#9C887C]" />
        {missingTable
          ? "Falta crear la tabla de configuración: corre supabase-documentos.sql en Supabase para poder guardar."
          : `El aviso diario se envía cada mañana (8:00 a. m. aprox., hora de Perú) solo si ese día hay documentos que avisar. Destinatarios: ${recipients.join(", ")}${cfg.destinatarios.length ? "" : " (por defecto, mientras no agregues otros)"}.`}
      </div>

      <div className="grid items-start gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr))]">
        <div className="flex flex-col gap-4">
          {/* Recipients */}
          <div className={`${card} gap-3`}>
            <div>
              <div className="text-[15px] font-bold">Destinatarios</div>
              <div className="mt-0.5 text-[13px] text-[#8A7366]">Reciben los avisos de todos los documentos.</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {cfg.destinatarios.length === 0 && <span className="text-[13px] text-[#A8958A]">Aún no hay destinatarios: se envía a {FALLBACK_RECIPIENT}.</span>}
              {cfg.destinatarios.map((m) => (
                <span key={m} className="flex h-8 items-center gap-1.5 rounded-full bg-[#F4ECE4] pr-1.5 pl-3 text-[13px] text-[#34201A]">
                  {m}
                  <button
                    type="button"
                    title="Quitar"
                    onClick={() => setCfg({ ...cfg, destinatarios: cfg.destinatarios.filter((x) => x !== m) })}
                    className="flex h-[22px] w-[22px] items-center justify-center rounded-full text-[#8A7366] hover:bg-[#E9DCD0]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </span>
              ))}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addMail(); }}>
              <input
                value={mailIn}
                onChange={(e) => setMailIn(e.target.value)}
                placeholder="correo@empresa.pe"
                className="h-10 min-w-0 flex-1 rounded-xl border border-[#E2D3C5] bg-white px-3 text-[14px] text-[#34201A] outline-none focus:border-[#D9583C]"
              />
              <button type="submit" className="h-10 rounded-xl bg-[#34201A] px-4 text-[14px] font-semibold text-[#FFF6EE]">Agregar</button>
            </form>
          </div>

          {/* Schedule */}
          <div className={`${card} gap-[18px]`}>
            <div className="flex flex-col gap-2.5">
              <div>
                <div className="text-[15px] font-bold">Avisar con anticipación</div>
                <div className="mt-0.5 text-[13px] text-[#8A7366]">Elige uno o varios. El día del vencimiento siempre se avisa.</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {DIAS_AVISO_OPCIONES.map((n) => {
                  const on = cfg.dias_aviso.includes(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => toggleDay(n)}
                      className="h-[34px] rounded-full px-3.5 text-[13px] font-semibold"
                      style={{ border: `1px solid ${on ? "#34201A" : "#E2D3C5"}`, background: on ? "#34201A" : "#FFFDFB", color: on ? "#FFF6EE" : "#4A342B" }}
                    >
                      {n === 1 ? "1 día" : `${n} días`}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F3EAE1] pt-4">
              <div>
                <div className="text-[14px] font-semibold">Si ya venció, recordar</div>
                <div className="text-[12px] text-[#8A7366]">Hasta que se registre la renovación</div>
              </div>
              <Segmented<RecordatorioVencido>
                value={cfg.recordatorio_vencido}
                onChange={(v) => setCfg({ ...cfg, recordatorio_vencido: v })}
                options={REC_OPTS}
              />
            </div>
            <button
              type="button"
              onClick={() => setCfg({ ...cfg, resumen_semanal: !cfg.resumen_semanal })}
              className="flex items-center gap-3 border-t border-[#F3EAE1] pt-4 text-left"
              role="switch"
              aria-checked={cfg.resumen_semanal}
            >
              <span className="flex-1">
                <span className="block text-[14px] font-semibold text-[#34201A]">Resumen semanal</span>
                <span className="block text-[12px] text-[#8A7366]">Lunes 8:00 · todo lo que vence en los próximos 30 días</span>
              </span>
              <span className="relative h-5 w-9 shrink-0 rounded-full transition-colors" style={{ background: cfg.resumen_semanal ? "#5F8A55" : "#D9CBBE" }}>
                <span className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-all" style={{ left: cfg.resumen_semanal ? 18 : 2 }} />
              </span>
            </button>
          </div>

          {/* Log */}
          <div className="overflow-hidden rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB]">
            <div className="px-5 pt-[18px] pb-3 text-[15px] font-bold">Últimos envíos</div>
            <div className="flex items-center gap-3 border-t border-[#F3EAE1] px-5 py-4 text-[13px] text-[#8A7366]">
              <MailX className="h-[18px] w-[18px] shrink-0" />
              Los envíos (diarios, semanales y de prueba) quedan registrados en el panel de Resend.
            </div>
          </div>
        </div>

        {/* Email preview */}
        <div className="sticky top-6 flex flex-col gap-2.5">
          <div className={sectionLabelCls}>Vista previa del correo</div>
          <div className="overflow-hidden rounded-[20px] border border-[#EEE3D8] bg-white shadow-[0_20px_50px_-30px_rgba(43,26,20,0.4)]">
            <div className="flex flex-col gap-1 border-b border-[#F3EAE1] px-[22px] py-4 text-[13px] text-[#6E5A50]">
              <div><span className="text-[#8A7366]">De:</span> Sylvia&apos;s House</div>
              <div className="[overflow-wrap:anywhere]"><span className="text-[#8A7366]">Para:</span> {recipients.join(", ")}</div>
              <div className="mt-1.5 text-[16px] font-bold text-[#34201A]">{subject}</div>
            </div>
            <div className="flex flex-col gap-4 bg-[#FBF6F0] p-[22px]">
              <div className="flex items-center gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" alt="" className="h-10 w-10 object-contain mix-blend-multiply" />
                <span className="text-[17px] text-[#2B1A14]" style={serif}>Sylvia&apos;s House</span>
              </div>
              <div className="text-[14px] leading-normal text-[#34201A]">Hola, tienes {intro}</div>
              {mailDocs.length > 0 && (
                <div className="overflow-hidden rounded-[14px] border border-[#EEE3D8] bg-white">
                  {mailDocs.slice(0, 8).map((d) => (
                    <div key={d.id} className="flex items-center gap-3 border-b border-[#F3EAE1] px-3.5 py-3 last:border-b-0">
                      <span className="w-1.5 self-stretch rounded-[3px]" style={{ background: BUCKETS[d.bucket].bar }} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-semibold text-[#34201A]">{d.label}</div>
                        <div className="truncate text-[12px] text-[#6E5A50]">{d.asegurado}</div>
                      </div>
                      <span className="text-right text-[12px] font-bold whitespace-nowrap" style={{ color: BUCKETS[d.bucket].fg }}>
                        {d.days < 0 ? `Venció hace ${-d.days} ${d.days === -1 ? "día" : "días"}` : d.days === 0 ? "Vence hoy" : `Vence en ${d.days} ${d.days === 1 ? "día" : "días"} · ${d.finShort}`}
                      </span>
                    </div>
                  ))}
                  {mailDocs.length > 8 && <div className="px-3.5 py-2.5 text-[12px] text-[#8A7366]">… y {mailDocs.length - 8} más</div>}
                </div>
              )}
              <span className="flex h-10 items-center self-start rounded-xl bg-[#C24E33] px-[18px] text-[14px] font-semibold text-white">Ver documentos</span>
              <div className="text-[11px] text-[#8A7366]">Recibes este aviso porque estás en la lista de alertas de Sylvia&apos;s House.</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
