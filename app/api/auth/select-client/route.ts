import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getAuthContext } from "@/lib/auth";
import { sectionForClient, SECTION_COOKIE } from "@/lib/client-sections";

export async function POST(request: NextRequest) {
  const { clientId } = await request.json();
  const ctx = await getAuthContext();
  if (!ctx) return Response.json({ error: "No autorizado" }, { status: 401 });
  const client = ctx.clients.find((c) => c.id === clientId);
  if (!client) {
    return Response.json({ error: "Cliente no autorizado" }, { status: 403 });
  }
  const section = sectionForClient(client);
  const cookieStore = await cookies();
  const opts = {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  };
  cookieStore.set("sh_client_id", clientId, opts);
  // Lets the middleware send each client to its own section before rendering.
  cookieStore.set(SECTION_COOKIE, section, opts);
  return Response.json({ success: true, section });
}
