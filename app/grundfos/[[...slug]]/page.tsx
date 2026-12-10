import { notFound, redirect } from "next/navigation";
import { Construction } from "lucide-react";
import { C, FONT } from "@/lib/design-tokens";
import { titleForIlmPath, toGrundfosPath, GRUNDFOS_BASE } from "@/lib/client-sections";

/**
 * GRUNDFOS section (phase 1): same menu as ILM, every screen is a placeholder.
 * Phase 2 replaces these with GRUNDFOS's own screens and data.
 */
export default async function GrundfosPlaceholderPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { slug } = await params;
  const ilmPath = slug && slug.length ? "/" + slug.join("/") : "/";
  // Screens that already exist (e.g. /grundfos/groups → /grundfos/grilla).
  const real = toGrundfosPath(ilmPath);
  const here = ilmPath === "/" ? GRUNDFOS_BASE : GRUNDFOS_BASE + ilmPath;
  if (real !== here) redirect(real);
  const title = titleForIlmPath(ilmPath);
  if (!title) notFound();

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-8 md:px-8" style={{ fontFamily: FONT.sans, color: C.ink }}>
      <div>
        <p className="m-0 text-xs font-semibold uppercase" style={{ letterSpacing: "0.1em", color: C.muted }}>
          GRUNDFOS
        </p>
        <h1 className="m-0 mt-1 leading-[1.1]" style={{ fontFamily: FONT.serif, fontSize: "clamp(30px, 3.4vw, 44px)" }}>
          {title}
        </h1>
      </div>

      <div
        className="mt-8 flex flex-col items-center gap-3 rounded-2xl px-6 py-16 text-center"
        style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}` }}
      >
        <span
          className="flex h-14 w-14 items-center justify-center rounded-2xl"
          style={{ background: C.warnBg, color: C.warn }}
        >
          <Construction className="h-7 w-7" />
        </span>
        <h2 className="m-0 text-[22px]" style={{ fontFamily: FONT.serif }}>En construcción</h2>
        <p className="m-0 max-w-[460px] text-[15px]" style={{ color: C.mutedStrong }}>
          Esta pantalla de GRUNDFOS se habilitará en la siguiente fase, con sus propios datos.
          Los datos de INDUSTRY &amp; LOGISTICS no se ven ni se modifican desde aquí.
        </p>
      </div>
    </div>
  );
}
