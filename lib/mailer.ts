/**
 * Email sending via Resend's HTTP API (no SDK needed).
 * Env: RESEND_API_KEY, MAIL_FROM (e.g. "Vigencias MITS <alertas@tu-dominio.pe>").
 * Server-only.
 */

export interface MailInput {
  to: string[];
  subject: string;
  html: string;
  text: string;
}

export class MailConfigError extends Error {}

export async function sendMail({ to, subject, html, text }: MailInput): Promise<{ id: string }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) {
    throw new MailConfigError("Falta configurar RESEND_API_KEY y/o MAIL_FROM en las variables de entorno.");
  }
  if (to.length === 0) throw new MailConfigError("No hay destinatarios.");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, html, text }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    // Resend returns { name, message, statusCode } on errors.
    throw new Error(`Resend ${res.status}: ${body?.message ?? "error desconocido"}`);
  }
  return { id: body?.id ?? "" };
}

/** Escape text for the HTML email body. */
export function esc(s: string | null | undefined): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
