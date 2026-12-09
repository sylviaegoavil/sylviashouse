import { cookies } from "next/headers";
import { getAuthContext } from "@/lib/auth";
import { sectionForClient, SECTION_COOKIE } from "@/lib/client-sections";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return Response.json({ error: "No autorizado" }, { status: 401 });

  // Keep the section cookie (used by the middleware) in sync with the client
  // actually selected, e.g. if the saved client is no longer available.
  const section = sectionForClient(ctx.clients.find((c) => c.id === ctx.selectedClientId));
  const cookieStore = await cookies();
  if ((cookieStore.get(SECTION_COOKIE)?.value ?? "ilm") !== section) {
    cookieStore.set(SECTION_COOKIE, section, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
  }

  return Response.json({
    profile: ctx.profile,
    clients: ctx.clients,
    selectedClientId: ctx.selectedClientId,
  });
}
