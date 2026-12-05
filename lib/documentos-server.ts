import { getAuthContext, canEdit, type AuthContext } from "@/lib/auth";
import { createServerSupabaseClientSSR } from "@/lib/supabase-server";

/**
 * Admin gate for the Documentos API. Uses the user's own session (not the
 * service role), so the table's RLS (is_staff_admin) applies as well.
 */
export async function requireDocumentosAdmin(): Promise<
  | { ok: true; ctx: AuthContext; supabase: Awaited<ReturnType<typeof createServerSupabaseClientSSR>> }
  | { ok: false; response: Response }
> {
  const ctx = await getAuthContext();
  if (!ctx || !canEdit(ctx.profile.role)) {
    return { ok: false, response: Response.json({ error: "No autorizado" }, { status: 403 }) };
  }
  return { ok: true, ctx, supabase: await createServerSupabaseClientSSR() };
}

/** Friendlier message when the SQL hasn't been run yet. */
export function dbError(error: { message: string; code?: string }): Response {
  const missing = error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message);
  return Response.json(
    { error: missing ? "Falta crear la tabla en Supabase (corre supabase-documentos.sql)." : error.message, missingTable: missing },
    { status: missing ? 503 : 500 }
  );
}
