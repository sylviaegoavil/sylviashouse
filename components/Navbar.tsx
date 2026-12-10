"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Upload, Users, LayoutGrid, BarChart2, Package, Home, AlertTriangle, ArrowLeftRight,
  DollarSign, FileSpreadsheet, ClipboardList, History, FilePlus2, BookOpen, Tag, BadgeCheck,
  Store, Menu, X, LogOut, User, Building2, UserCog, RefreshCcw, ChevronsUpDown, Receipt, UserCheck,
  CalendarClock, BellRing, Loader2,
} from "lucide-react";
import { useAuth } from "./AuthProvider";
import { SiteFooter } from "./SiteFooter";
import { C, FONT } from "@/lib/design-tokens";
import {
  sectionForClient, sectionHome, isClientScopedIlmPath, isGrundfosPath, toGrundfosPath, toIlmPath,
  type ClientSection,
} from "@/lib/client-sections";

type Role = "readonly" | "client_admin" | "super_admin";
const ROLE_RANK: Record<Role, number> = { readonly: 0, client_admin: 1, super_admin: 2 };
function hasAccess(userRole: Role, minRole: Role): boolean {
  return ROLE_RANK[userRole] >= ROLE_RANK[minRole];
}

// ─── Navigation model ─────────────────────────────────────────────────────────
// Same routes and role rules as the previous top navbar, regrouped into the
// redesign's sidebar sections. `minRole` = minimum role to see the item;
// `onlyReadonly` = items that only the readonly navbar showed.

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  minRole?: Role;
  adminOnly?: boolean;     // shown to client_admin / super_admin only
  onlyReadonly?: boolean;  // shown to readonly only
  badge?: "requests";
  /** Only shown while ILM is the active client (GRUNDFOS has no such screen). */
  ilmOnly?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
  /** Per-client screens: under GRUNDFOS they point to /grundfos/... */
  clientScoped?: boolean;
  /** Only shown while ILM is the active client (hidden for GRUNDFOS). */
  ilmOnly?: boolean;
}

const SECTIONS: NavSection[] = [
  {
    title: "Operación",
    clientScoped: true,
    items: [
      { href: "/", label: "Inicio", icon: Home, ilmOnly: true },
      { href: "/dashboard", label: "Dashboard", icon: BarChart2 },
      { href: "/workers", label: "Trabajadores", icon: Users, minRole: "client_admin" },
      { href: "/groups", label: "Grilla de pedidos", icon: LayoutGrid },
      { href: "/upload", label: "Subir TXT", icon: Upload, minRole: "client_admin" },
      { href: "/personal", label: "Personal", icon: UserCog, onlyReadonly: true },
    ],
  },
  {
    title: "Reportes",
    clientScoped: true,
    items: [
      { href: "/reports", label: "Reportes Excel", icon: FileSpreadsheet, ilmOnly: true },
      { href: "/reports/errors", label: "Errores", icon: AlertTriangle, adminOnly: true, ilmOnly: true },
      { href: "/reports/compare", label: "Comparador", icon: ArrowLeftRight, adminOnly: true, ilmOnly: true },
    ],
  },
  {
    title: "Cotizaciones",
    items: [
      { href: "/cotizaciones", label: "Nueva cotización", icon: FilePlus2, minRole: "client_admin" },
      { href: "/cotizaciones/historial", label: "Historial", icon: History, minRole: "client_admin" },
      { href: "/cotizaciones/clientes", label: "Clientes", icon: Store, minRole: "client_admin" },
      { href: "/cotizaciones/productos", label: "Catálogo", icon: BookOpen, minRole: "client_admin" },
      { href: "/cotizaciones/marcas", label: "Marcas", icon: Tag, minRole: "client_admin" },
      { href: "/cotizaciones/configuracion", label: "Emisor", icon: BadgeCheck, minRole: "super_admin" },
    ],
  },
  {
    // Company staff documents (not the client workers). Admins only.
    title: "Documentos",
    ilmOnly: true,
    items: [
      { href: "/vigencias", label: "Vigencias", icon: CalendarClock, adminOnly: true },
      { href: "/vigencias/alertas", label: "Alertas por correo", icon: BellRing, adminOnly: true },
    ],
  },
  {
    title: "Admin",
    clientScoped: true,
    items: [
      { href: "/billing", label: "Facturación", icon: Receipt, minRole: "client_admin" },
      { href: "/settings/prices", label: "Precios por mes", icon: DollarSign, minRole: "client_admin", ilmOnly: true },
      { href: "/products", label: "Productos manuales", icon: Package, minRole: "client_admin" },
      { href: "/orders/manual", label: "Pedidos manuales", icon: ClipboardList, minRole: "client_admin" },
      { href: "/requests", label: "Solicitudes", icon: UserCheck, minRole: "client_admin", badge: "requests", ilmOnly: true },
      { href: "/audit", label: "Historial de cambios", icon: History, minRole: "super_admin", ilmOnly: true },
    ],
  },
  {
    title: "Sistema",
    items: [
      { href: "/admin/clients", label: "Clientes del sistema", icon: Building2, minRole: "super_admin" },
      { href: "/admin/users", label: "Usuarios", icon: Users, minRole: "super_admin" },
    ],
  },
];

/** Menu for the active client's section (ILM keeps the original routes). */
function sectionsFor(section: ClientSection): NavSection[] {
  if (section === "ilm") return SECTIONS;
  return SECTIONS.filter((s) => !s.ilmOnly)
    .map((s) => ({ ...s, items: s.items.filter((i) => !i.ilmOnly) }))
    .filter((s) => s.items.length > 0)
    .map((s) =>
      s.clientScoped ? { ...s, items: s.items.map((i) => ({ ...i, href: toGrundfosPath(i.href) })) } : s,
    );
}

function isVisible(item: NavItem, role: Role): boolean {
  const isAdmin = role !== "readonly";
  if (item.onlyReadonly) return !isAdmin;
  if (item.adminOnly) return isAdmin;
  return item.minRole ? hasAccess(role, item.minRole) : true;
}

/** Active = exact match, or the longest nav href that prefixes the path. */
function isActive(href: string, pathname: string, allHrefs: string[]): boolean {
  if (pathname === href) return true;
  if (href === "/" || href === "/grundfos") return false;
  if (!pathname.startsWith(href + "/")) return false;
  // Don't mark "/reports" active on "/reports/errors" when that has its own entry
  return !allHrefs.some((h) => h !== href && h.startsWith(href + "/") && (pathname === h || pathname.startsWith(h + "/")));
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super administrador",
  client_admin: "Administrador",
  readonly: "Solo lectura",
};

// ─── App shell ────────────────────────────────────────────────────────────────
// Sidebar layout (row) when there is a profile; plain column otherwise
// (login / no-profile bar), so the minimal top bar keeps working as before.

// Bare routes render full screen with only the footer (no sidebar, no menu):
// the login, and the client selector (no client chosen yet; it still needs a
// session, which the middleware enforces).
const PUBLIC_PATHS = ["/login", "/select-client"];

export function isPublicPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/**
 * Keeps each client inside its own section: with GRUNDFOS active, ILM screens
 * redirect to their /grundfos twin; with ILM active, /grundfos redirects back.
 * Returns the path to go to, or null when the current path is fine.
 */
function sectionRedirect(pathname: string, section: ClientSection): string | null {
  if (section === "grundfos" && isClientScopedIlmPath(pathname)) return toGrundfosPath(pathname);
  if (section === "ilm" && isGrundfosPath(pathname)) return toIlmPath(pathname);
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, loading, clients, selectedClientId } = useAuth();
  const ready = !loading && !!profile && !!selectedClientId;
  const section = sectionForClient(clients.find((c) => c.id === selectedClientId));
  const redirectTo = ready && pathname && !isPublicPath(pathname) ? sectionRedirect(pathname, section) : null;
  useEffect(() => {
    if (redirectTo) router.replace(redirectTo);
  }, [redirectTo, router]);
  // The footer sits at the end of the content column: below the page on short
  // screens, after the content on long ones, never under the sticky sidebar.
  if (isPublicPath(pathname)) {
    return (
      <main className="flex min-h-screen flex-1 flex-col">
        <div className="flex flex-1 flex-col">{children}</div>
        <SiteFooter />
      </main>
    );
  }
  const withSidebar = !loading && !!profile;
  return (
    <div className={`flex min-h-screen flex-1 flex-col ${withSidebar ? "md:flex-row" : ""}`}>
      <Navbar />
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1">
          {/* Don't mount the other client's screen while redirecting */}
          {redirectTo ? (
            <div className="flex min-h-[60vh] items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin" style={{ color: C.muted }} />
            </div>
          ) : children}
        </div>
        <SiteFooter />
      </main>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export function Navbar() {
  const pathname = usePathname();
  const { profile, clients, selectedClientId, selectClient, signOut, loading } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  const role = (profile?.role ?? "readonly") as Role;
  const isAdmin = role === "super_admin" || role === "client_admin";

  useEffect(() => {
    if (!isAdmin || !profile) return;
    fetch("/api/worker-requests?count=true")
      .then((r) => r.json())
      .then((d) => setPendingCount(d.count ?? 0))
      .catch(() => {});
  }, [isAdmin, profile]);

  if (loading || isPublicPath(pathname)) return null;

  // Auth loaded but no profile — minimal bar so the user can always sign out
  if (!profile) {
    return (
      <header
        className="sticky top-0 z-50 flex h-14 w-full items-center justify-between px-4"
        style={{ background: C.dark, fontFamily: FONT.sans }}
      >
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full" style={{ background: "#FBEFE6" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" className="h-8 w-8 object-contain mix-blend-multiply" />
          </span>
          <span className="text-base" style={{ fontFamily: FONT.serif, color: C.cream }}>Sylvia&apos;s House</span>
        </Link>
        <button
          onClick={() => signOut()}
          className="flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-sm hover:bg-[#3A251D]"
          style={{ color: "#DCCABE" }}
        >
          <LogOut className="h-4 w-4" />
          Cerrar sesión
        </button>
      </header>
    );
  }

  const selectedClient = clients.find((c) => c.id === selectedClientId) ?? null;
  const section = sectionForClient(selectedClient);
  const home = sectionHome(section);
  const menu = sectionsFor(section);
  const allHrefs = menu.flatMap((s) => s.items.map((i) => i.href));
  const sections = menu
    .map((s) => ({ ...s, items: s.items.filter((i) => isVisible(i, role)) }))
    .filter((s) => s.items.length > 0);

  // Anyone with more than one client can switch (GRUNDFOS is selectable again).
  const canSwitchClient = clients.length > 1;

  const closeMobile = () => { setMobileOpen(false); setUserOpen(false); };

  const sidebarBody = (
    <>
      {/* Brand */}
      <Link
        href={home}
        onClick={closeMobile}
        className="flex items-center gap-3 px-5 pt-[22px] pb-[18px] hover:no-underline"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ background: "#FBEFE6" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" className="h-11 w-11 object-contain mix-blend-multiply" />
        </span>
        <span>
          <span className="block text-lg leading-[1.1]" style={{ fontFamily: FONT.serif, color: C.cream }}>
            Sylvia&apos;s House
          </span>
          <span className="mt-[3px] block text-[11px] uppercase" style={{ letterSpacing: "0.08em", color: "#C9B3A5" }}>
            Concesionario
          </span>
        </span>
      </Link>

      {/* Client */}
      {selectedClient && (
        <div className="px-3.5 pb-3.5">
          <div
            className="relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5"
            style={{ border: `1px solid ${C.darkBorder}`, background: "#35221B", color: "#F4E8DF" }}
          >
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
              style={{ background: "#5F8A55" }}
            >
              {initials(selectedClient.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11px]" style={{ color: "#C9B3A5" }}>Cliente</span>
              <span className="block truncate text-[13px] font-semibold">{selectedClient.name}</span>
            </span>
            {canSwitchClient && (
              <>
                <ChevronsUpDown className="h-4 w-4 shrink-0" style={{ color: "#C9B3A5" }} />
                {/* Native select overlaid on the card: same behavior as before (selectClient) */}
                <select
                  value={selectedClientId ?? ""}
                  onChange={(e) => { selectClient(e.target.value); closeMobile(); }}
                  aria-label="Cambiar cliente"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                >
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </>
            )}
          </div>
        </div>
      )}

      {/* Sections */}
      <nav className="flex flex-1 flex-col gap-[18px] px-2.5 pt-1 pb-4">
        {sections.map((sec) => (
          <div key={sec.title} className="flex flex-col gap-0.5">
            <div
              className="px-3 pb-1.5 text-[11px] font-semibold uppercase"
              style={{ letterSpacing: "0.1em", color: "#B39C8E" }}
            >
              {sec.title}
            </div>
            {sec.items.map((item) => {
              const active = isActive(item.href, pathname, allHrefs);
              const Icon = item.icon;
              const showBadge = item.badge === "requests" && section === "ilm" && pendingCount > 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={closeMobile}
                  className="flex h-[38px] items-center gap-3 rounded-[10px] px-3 text-sm transition-colors hover:bg-[#3A251D] hover:no-underline"
                  style={{
                    background: active ? "#45291F" : undefined,
                    color: active ? C.cream : "#DCCABE",
                    fontWeight: active ? 700 : 500,
                  }}
                >
                  <Icon className="h-5 w-5 shrink-0" style={{ color: active ? "#F08A6E" : "#B39C8E" }} />
                  <span className="flex-1 truncate">{item.label}</span>
                  {showBadge && (
                    <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: "#E2654A" }}>
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* User */}
      <div className="relative" style={{ borderTop: "1px solid #3F2A22" }}>
        {userOpen && (
          <div
            className="absolute bottom-full left-3 right-3 mb-2 overflow-hidden rounded-xl shadow-lg"
            style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, color: C.ink }}
          >
            <div className="px-3 py-2.5" style={{ borderBottom: `1px solid ${C.cardBorder}`, background: C.headBg }}>
              <p className="truncate text-xs font-semibold">{profile.full_name}</p>
              <p className="truncate text-xs" style={{ color: C.muted }}>{profile.email}</p>
            </div>
            <Link href="/profile" onClick={closeMobile} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-[#FBF6F0] hover:no-underline" style={{ color: C.ink }}>
              <User className="h-3.5 w-3.5" style={{ color: C.muted }} /> Mi perfil
            </Link>
            {canSwitchClient && (
              <Link href="/select-client" onClick={closeMobile} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-[#FBF6F0] hover:no-underline" style={{ color: C.ink }}>
                <RefreshCcw className="h-3.5 w-3.5" style={{ color: C.muted }} /> Cambiar cliente
              </Link>
            )}
          </div>
        )}
        <div className="flex items-center gap-2.5 px-5 py-3.5">
          <button
            onClick={() => setUserOpen((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            title="Menú de usuario"
          >
            <span
              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white"
              style={{ background: "#E2654A" }}
            >
              {initials(profile.full_name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold" style={{ color: C.cream }}>{profile.full_name}</span>
              <span className="block truncate text-xs" style={{ color: "#B39C8E" }}>{ROLE_LABEL[role]}</span>
            </span>
          </button>
          <button
            onClick={() => { closeMobile(); signOut(); }}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="rounded-lg p-1.5 hover:bg-[#3A251D]"
            style={{ color: "#B39C8E" }}
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </div>
    </>
  );

  const asideStyle: React.CSSProperties = { background: C.dark, color: "#E9DCD3", fontFamily: FONT.sans };

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className="sticky top-0 z-50 hidden h-screen w-[252px] shrink-0 flex-col overflow-y-auto md:flex print:hidden"
        style={asideStyle}
      >
        {sidebarBody}
      </aside>

      {/* Mobile top bar */}
      <header
        className="sticky top-0 z-50 flex h-14 items-center justify-between px-4 md:hidden print:hidden"
        style={{ background: C.dark, fontFamily: FONT.sans }}
      >
        <Link href={home} className="flex items-center gap-2.5 hover:no-underline">
          <span className="flex h-9 w-9 items-center justify-center rounded-full" style={{ background: "#FBEFE6" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" className="h-8 w-8 object-contain mix-blend-multiply" />
          </span>
          <span className="text-base" style={{ fontFamily: FONT.serif, color: C.cream }}>Sylvia&apos;s House</span>
        </Link>
        <button
          className="rounded-lg p-2 hover:bg-[#3A251D]"
          style={{ color: "#DCCABE" }}
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Menú"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden print:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={closeMobile} />
          <aside className="absolute inset-y-0 left-0 flex w-[272px] flex-col overflow-y-auto shadow-xl" style={asideStyle}>
            {sidebarBody}
          </aside>
        </div>
      )}

      {/* Click-away for the user menu (desktop) */}
      {userOpen && !mobileOpen && <div className="fixed inset-0 z-40 hidden md:block" onClick={() => setUserOpen(false)} />}
    </>
  );
}
