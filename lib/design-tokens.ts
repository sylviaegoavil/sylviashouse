// Design tokens from design/Sylvia House Rediseño.dc.html (direction "B · Audaz").
// Purely visual; shared by the redesigned screens.

export const C = {
  pageBg: "#FAF5EF",
  ink: "#34201A",
  inkSoft: "#4A342B",
  muted: "#8A7366",
  mutedStrong: "#6E5A50",
  faint: "#A8958A",
  icon: "#9C887C",
  cardBg: "#FFFDFB",
  cardBorder: "#EEE3D8",
  inputBorder: "#E2D3C5",
  controlBorder: "#E6D8CB",
  line: "#EADDD1",
  rowLine: "#F3EAE1",
  headBg: "#FBF6F0",
  rowHover: "#FDF7F1",
  sundayHead: "#F4ECE4",
  sundayCol: "#F8F1EA",
  sundayText: "#C24E33",
  selectedHead: "#FCE9DF",
  selectedCol: "#FFF3EA",
  orderBg: "#FCE4D8",
  orderFg: "#A9412A",
  doubleBg: "#D9583C",
  dark: "#2B1A14",
  darkSelected: "#5A3A2E",
  darkBorder: "#4A3128",
  cream: "#FFF6EE",
  accent: "#C24E33",
  plum: "#6B3F5C",
  ok: "#3F6536",
  warn: "#8A5A12",
  warnBg: "#FBF0D9",
  okBg: "#E7EFE2",
  // Special-price orders (kept from the previous fix)
  special: "#C1440E",
} as const;

export const FONT = {
  sans: "var(--font-figtree), system-ui, sans-serif",
  serif: "var(--font-young-serif), Georgia, serif",
  mono: "var(--font-jetbrains-mono), ui-monospace, monospace",
} as const;

/** Swatch color per group, matched by name (same hues as the design). */
export function groupColor(name: string): string {
  const n = name.toUpperCase();
  const cena = n.includes("CENA");
  if (n.includes("STAFF")) return "oklch(0.6 0.1 345)";
  if (n.includes("PRODUC")) return "oklch(0.56 0.07 220)";
  if (n.includes("PATIO")) return cena ? "oklch(0.66 0.09 135)" : "oklch(0.76 0.13 78)";
  if (n.includes("APT")) return cena ? "oklch(0.46 0.08 40)" : "oklch(0.64 0.15 35)";
  return C.faint;
}
