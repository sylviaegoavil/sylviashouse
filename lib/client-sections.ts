/**
 * Per-client sections of the app.
 *
 * - ILM (INDUSTRY & LOGISTICS MANAGEMENT, and any other client) uses the
 *   existing routes exactly as before: "/", "/dashboard", "/groups", ...
 * - GRUNDFOS has its own section under "/grundfos" with the same menu. In
 *   phase 1 those screens are "En construcción" placeholders; phase 2 fills
 *   them with GRUNDFOS's own tables/data.
 *
 * Company-wide areas (Cotizaciones, Documentos, Sistema, Mi perfil, selector)
 * don't depend on the client and keep the same routes for both.
 */

export type ClientSection = "ilm" | "grundfos";

export const GRUNDFOS_BASE = "/grundfos";

/** Cookie with the active client's section ("ilm" | "grundfos"), set on selection. */
export const SECTION_COOKIE = "sh_client_section";

export function sectionForClient(client: { name: string } | null | undefined): ClientSection {
  return client && /GRUNDFOS/i.test(client.name) ? "grundfos" : "ilm";
}

/** Client-scoped ILM screens (each one has a GRUNDFOS twin) and their titles. */
export const CLIENT_SCOPED_TITLES: Record<string, string> = {
  "/": "Inicio",
  "/dashboard": "Dashboard",
  "/workers": "Trabajadores",
  "/groups": "Grilla de pedidos",
  "/upload": "Subir TXT",
  "/personal": "Personal",
  "/reports": "Reportes Excel",
  "/reports/errors": "Errores",
  "/reports/compare": "Comparador",
  "/billing": "Facturación",
  "/settings/prices": "Precios por mes",
  "/products": "Productos manuales",
  "/orders": "Pedidos",
  "/orders/manual": "Pedidos manuales",
  "/requests": "Solicitudes",
  "/audit": "Historial de cambios",
};

const SCOPED_BASES = Object.keys(CLIENT_SCOPED_TITLES).filter((p) => p !== "/");

/** True for ILM routes that belong to the selected client (not company-wide ones). */
export function isClientScopedIlmPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return SCOPED_BASES.some((b) => pathname === b || pathname.startsWith(b + "/"));
}

export function isGrundfosPath(pathname: string): boolean {
  return pathname === GRUNDFOS_BASE || pathname.startsWith(GRUNDFOS_BASE + "/");
}

/**
 * GRUNDFOS screens that already exist (phase 2) and the ILM screen they stand
 * for. Everything else under /grundfos is still a placeholder.
 */
export const GRUNDFOS_SCREENS: Record<string, string> = {
  "/groups": "/grundfos/grilla",
  "/upload": "/grundfos/cargar-txt",
  "/workers": "/grundfos/padron",
  "/products": "/grundfos/productos",
  "/dashboard": "/grundfos/dashboard",
  "/orders/manual": "/grundfos/pedidos-manuales",
  "/billing": "/grundfos/facturacion",
  "/personal": "/grundfos/personal",
};

/** Where GRUNDFOS starts (the selector and "/grundfos" land here). */
export const GRUNDFOS_HOME = "/grundfos/dashboard";

/**
 * ILM screens GRUNDFOS doesn't have (hidden from its menu): Inicio, Reportes
 * Excel / Errores / Comparador, Precios por mes (the price lives in the
 * grilla's config), Solicitudes and Historial. Going there lands on GRUNDFOS_HOME.
 */
export const GRUNDFOS_HIDDEN = ["/", "/reports", "/settings/prices", "/requests", "/audit"];

function isHiddenForGrundfos(ilmPath: string): boolean {
  return GRUNDFOS_HIDDEN.some((b) => ilmPath === b || (b !== "/" && ilmPath.startsWith(b + "/")));
}

/** "/groups" → "/grundfos/grilla", "/billing" → "/grundfos/facturacion", "/" → GRUNDFOS_HOME. */
export function toGrundfosPath(ilmPath: string): string {
  if (isHiddenForGrundfos(ilmPath)) return GRUNDFOS_HOME;
  const base = Object.keys(GRUNDFOS_SCREENS).find((b) => ilmPath === b || ilmPath.startsWith(b + "/"));
  if (base) return GRUNDFOS_SCREENS[base];
  return GRUNDFOS_BASE + ilmPath;
}

/** "/grundfos/grilla" → "/groups", "/grundfos/dashboard" → "/dashboard", "/grundfos" → "/". */
export function toIlmPath(grundfosPath: string): string {
  const screen = Object.entries(GRUNDFOS_SCREENS)
    .find(([, g]) => grundfosPath === g || grundfosPath.startsWith(g + "/"));
  if (screen) return screen[0];
  const rest = grundfosPath.slice(GRUNDFOS_BASE.length);
  return rest === "" ? "/" : rest;
}

/** Home of a section (where the selector sends you). */
export function sectionHome(section: ClientSection): string {
  return section === "grundfos" ? GRUNDFOS_HOME : "/";
}

/** Title for a client-scoped path: exact match, else the longest matching prefix. */
export function titleForIlmPath(ilmPath: string): string | null {
  if (CLIENT_SCOPED_TITLES[ilmPath]) return CLIENT_SCOPED_TITLES[ilmPath];
  const base = SCOPED_BASES
    .filter((b) => ilmPath.startsWith(b + "/"))
    .sort((a, b) => b.length - a.length)[0];
  return base ? CLIENT_SCOPED_TITLES[base] : null;
}
