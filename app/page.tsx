"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Upload, Users, LayoutGrid, FileSpreadsheet, FileText, UserCog, ChevronRight, ArrowRight } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { createBrowserSupabaseClient } from "@/lib/supabase";

interface NavCard {
  href: string;
  title: string;
  description: string;
  icon: React.ElementType;
  color: "primary" | "gold";
}

const ADMIN_CARDS: NavCard[] = [
  {
    href: "/upload",
    title: "Subir TXT",
    description: "Sube los archivos TXT exportados de WhatsApp para procesar los pedidos del día",
    icon: Upload,
    color: "primary",
  },
  {
    href: "/workers",
    title: "Trabajadores",
    description: "Gestiona el listado de trabajadores por grupo, importa desde Excel o agrega manualmente",
    icon: Users,
    color: "gold",
  },
  {
    href: "/groups",
    title: "Pedidos",
    description: "Consulta la grilla de pedidos mensual por grupo con totales diarios",
    icon: LayoutGrid,
    color: "primary",
  },
  {
    href: "/reports",
    title: "Reportes",
    description: "Exporta los reportes mensuales en Excel para APT, Producción y Patio",
    icon: FileSpreadsheet,
    color: "gold",
  },
  {
    href: "/cotizaciones",
    title: "Cotizaciones",
    description: "Genera y gestiona cotizaciones para clientes con PDF descargable",
    icon: FileText,
    color: "primary",
  },
];

const READONLY_CARDS: NavCard[] = [
  {
    href: "/personal",
    title: "Personal",
    description: "Consulta tu información personal y el estado de tus pedidos",
    icon: UserCog,
    color: "gold",
  },
  {
    href: "/groups",
    title: "Pedidos",
    description: "Consulta la grilla de pedidos mensual por grupo con totales diarios",
    icon: LayoutGrid,
    color: "primary",
  },
  {
    href: "/reports",
    title: "Reportes",
    description: "Descarga los reportes mensuales de pedidos",
    icon: FileSpreadsheet,
    color: "gold",
  },
];

export default function HomePage() {
  const { profile, loading } = useAuth();
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    supabase
      .from("company_settings")
      .select("logo_url")
      .limit(1)
      .single()
      .then(({ data }) => { setLogoUrl(data?.logo_url ?? null); }, () => {});
  }, []);

  const role = profile?.role ?? "readonly";
  const isAdmin = role === "super_admin" || role === "client_admin";
  const cards = isAdmin ? ADMIN_CARDS : READONLY_CARDS;

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] ?? "";
  const dateLabel = now.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Cargando...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-8 sm:px-12 sm:pt-10 sm:pb-24 flex flex-col gap-7">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex items-end gap-5">
          {logoUrl && (
            <Image
              src={logoUrl}
              alt="Sylvia's House"
              height={88}
              width={88}
              className="hidden sm:block h-[88px] w-auto object-contain"
              priority
              unoptimized
            />
          )}
          <div>
            <div className="text-[13px] font-semibold tracking-[0.04em] text-[#B4472F] first-letter:uppercase">{dateLabel}</div>
            <h1 className="mt-2" style={{ fontSize: "clamp(34px, 4vw, 52px)", lineHeight: 1.05 }}>
              {greeting}{firstName ? `, ${firstName}` : ""}.
            </h1>
            <p className="mt-2.5 text-[17px] text-[#6E5A50]">
              Sistema de gestión de pedidos de Sylvia&apos;s House.
            </p>
          </div>
        </div>
        {isAdmin && (
          <div className="flex gap-2.5">
            <Link
              href="/cotizaciones"
              className="flex h-11 items-center gap-2 rounded-xl border border-[#E2D3C5] bg-[#FFFDFB] px-[18px] text-sm font-semibold text-[#34201A] hover:bg-[#FBF2EA] hover:no-underline"
            >
              <FileText className="h-5 w-5" /> Nueva cotización
            </Link>
            <Link
              href="/upload"
              className="flex h-11 items-center gap-2 rounded-xl bg-[#C24E33] px-[18px] text-sm font-semibold text-white hover:bg-[#A9412A] hover:text-white hover:no-underline"
            >
              <Upload className="h-5 w-5" /> Subir TXT
            </Link>
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* Modules */}
        <div className="rounded-[20px] border border-[#EEE3D8] bg-[#FFFDFB] p-6">
          <h2 className="mb-3 text-[17px] font-bold">Accesos</h2>
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="group flex items-center gap-3.5 border-t border-[#F3EAE1] py-3.5 hover:no-underline"
              >
                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] bg-[#FCE9DF] text-[#C24E33]">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-[#34201A]">{card.title}</span>
                  <span className="block text-[13px] text-[#6E5A50]">{card.description}</span>
                </span>
                <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[#B8A395] transition-transform group-hover:translate-x-0.5" />
              </Link>
            );
          })}
        </div>

        {/* Dashboard card */}
        <Link
          href="/dashboard"
          className="flex flex-col rounded-[20px] bg-[#2B1A14] p-6 text-[#FFF6EE] hover:no-underline hover:text-[#FFF6EE]"
        >
          <div className="text-[13px] text-[#D9C4B6]">Dashboard</div>
          <div className="mt-1.5 text-[30px] leading-tight" style={{ fontFamily: "var(--font-young-serif), serif" }}>
            Pedidos del mes
          </div>
          <p className="mt-2 text-[13px] text-[#E9DCD3]">
            Avance de carga por grupo, pedidos por día y trabajadores sin actividad.
          </p>
          <div className="mt-auto flex items-center gap-1 pt-6 text-[13px] font-semibold">
            Ver dashboard <ArrowRight className="h-4 w-4" />
          </div>
        </Link>
      </div>
    </div>
  );
}
