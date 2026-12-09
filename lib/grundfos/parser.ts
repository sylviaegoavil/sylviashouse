/**
 * GRUNDFOS — WhatsApp chat parser (one TXT per settlement period).
 *
 * Rules (validated with the client):
 * - Service day = "ALMUERZO dd/mm" header posted by Sylvia Egoavil Maldonado.
 *   Messages starting with "ALMUERZO" from anyone else are ORDERS, not headers.
 * - Each order goes to the current service day; valid window = that day or the
 *   business day before. Outside the window (e.g. the menu was deleted, so no
 *   header) the order goes to the day of the message itself.
 * - Header dates that are mistyped (not a real day / outside the period / far
 *   from the message) are inferred from the message date.
 * - 1 ration per order, +1 when the message says "invitado".
 * - Ignored: deleted messages, "cancelar", "no trajo", thanks/feedback,
 *   "se agotó", greetings without a dish, media placeholders.
 * - Senders are returned as identifiers (phone / handle); mapping them to
 *   people (and listing unknown ones) happens on the server.
 *
 * Pure: no I/O, safe to unit-test.
 */

import {
  type Identificador, senderIdentifier, isValidDate, isoOf, isBusinessDay, prevBusinessDay,
  nextBusinessDay, addDays, parseISO,
} from "./core";

export interface WaMessage {
  date: string;      // YYYY-MM-DD of the message
  time: string;      // HH:MM (24h)
  sender: string;    // as written in the export
  body: string;
}

export interface ParsedHeader {
  fecha: string;          // service day
  msgDate: string;
  raw: string;            // first line of the header
  corrected: boolean;     // date inferred (typo / outside period)
}

export interface ParsedPedido {
  fecha: string;          // service day assigned
  msgDate: string;
  time: string;
  sender: string;
  id: Identificador;
  cantidad: number;       // 1, or 2 with "invitado"
  invitado: boolean;
  text: string;
  sinEncabezado: boolean; // assigned by message date (menu deleted / no header)
}

export interface IgnoredMsg { sender: string; date: string; text: string; reason: string }

export interface ParseOutput {
  dateOrder: "DMY" | "MDY";
  messages: number;
  headers: ParsedHeader[];
  pedidos: ParsedPedido[];      // all orders (inside and outside the period)
  ignored: IgnoredMsg[];
}

// ─── Splitting the export into messages ──────────────────────────────────────

const INVISIBLE = /[‎‏‪-‮﻿]/g;

// [dd/mm/yyyy, hh:mm:ss] Sender: text   |   dd/mm/yy, hh:mm - Sender: text
// (time may carry "a. m." / "p. m." / AM / PM, sometimes with narrow spaces)
const LINE_RE =
  /^\[?(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?[\s ]+(\d{1,2}):(\d{2})(?::\d{2})?[\s ]*([ap]\.?[\s ]*m\.?)?\]?[\s ]*(?:[-–][\s ]*)?([^:]+?):[\s ]([\s\S]*)$/i;
const STAMP_ONLY_RE = /^\[?\d{1,2}\/\d{1,2}\/\d{2,4},?[\s ]+\d{1,2}:\d{2}/;
const EDIT_TAG = /<\s*(?:Se edit[oó] este mensaje|This message was edited)\.?\s*>/i;
const EDIT_TAG_ALL = new RegExp(EDIT_TAG.source, "gi");

interface RawMsg { a: number; b: number; y: number; hh: number; mm: number; ampm: string | null; sender: string; body: string }

export function splitMessages(content: string): { messages: WaMessage[]; dateOrder: "DMY" | "MDY" } {
  const raw: RawMsg[] = [];
  let cur: RawMsg | null = null;
  for (const lineRaw of content.split(/\r?\n/)) {
    const line = lineRaw.replace(INVISIBLE, "");
    const m = LINE_RE.exec(line);
    if (m) {
      if (cur) raw.push(cur);
      let y = Number(m[3]);
      if (y < 100) y += 2000;
      cur = {
        a: Number(m[1]), b: Number(m[2]), y,
        hh: Number(m[4]), mm: Number(m[5]),
        ampm: m[6] ? m[6].replace(/[\s .]/g, "").toLowerCase() : null,
        sender: m[7].trim(), body: m[8] ?? "",
      };
    } else if (STAMP_ONLY_RE.test(line)) {
      if (cur) raw.push(cur);
      cur = null; // system message (no sender)
    } else if (cur) {
      cur.body += "\n" + line;
    }
  }
  if (cur) raw.push(cur);

  // Day/month order: Spanish exports are D/M; English Android ones are M/D.
  const dateOrder: "DMY" | "MDY" =
    raw.some((r) => r.a > 12) ? "DMY" : raw.some((r) => r.b > 12) ? "MDY" : "DMY";

  const messages: WaMessage[] = [];
  const seen = new Map<string, number>();
  for (const r of raw) {
    const [d, mo] = dateOrder === "DMY" ? [r.a, r.b] : [r.b, r.a];
    if (!isValidDate(r.y, mo, d)) continue;
    let hh = r.hh;
    if (r.ampm?.startsWith("p") && hh < 12) hh += 12;
    if (r.ampm?.startsWith("a") && hh === 12) hh = 0;
    const msg: WaMessage = {
      date: isoOf(r.y, mo, d),
      time: `${String(hh).padStart(2, "0")}:${String(r.mm).padStart(2, "0")}`,
      sender: r.sender,
      body: r.body.replace(EDIT_TAG_ALL, "").trim(),
    };
    // Edited messages are exported twice (same sender + timestamp): keep the last.
    const key = `${msg.sender}\u0000${msg.date} ${msg.time}`;
    const prev = seen.get(key);
    if (prev !== undefined && (EDIT_TAG.test(r.body) || messages[prev].body === msg.body)) {
      messages[prev] = msg;
      continue;
    }
    seen.set(key, messages.length);
    messages.push(msg);
  }
  return { messages, dateOrder };
}

// ─── Classification ──────────────────────────────────────────────────────────

function plain(s: string): string {
  return s
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[*_~`]/g, "")
    .toLowerCase();
}

/** Letters/digits only (emojis, punctuation removed). */
function core(s: string): string {
  return plain(s).replace(/[^a-z0-9ñ\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function isSylvia(sender: string): boolean {
  const s = plain(sender);
  return s.includes("sylvia") || s.includes("concesionario") || s.includes("consecionario");
}

const DELETED = /(this message was deleted|you deleted this message|se elimino este mensaje|eliminaste este mensaje|mensaje eliminado)/;
const MEDIA = /^<?\s*(media omitted|multimedia omitido|imagen omitida|image omitted|sticker omitted|sticker omitido|audio omitted|audio omitido|video omitted|video omitido|gif omitted|gif omitido|documento omitido|document omitted)\s*>?$/;
const CANCEL = /\bcancel(ar|o|a|en|ado|ada|ame)?\b/;
const NO_TRAJO = /\bno (me |le |nos )?(trajo|trajeron|llego|llegaron)\b/;
const AGOTO = /\bse agot(o|aron)\b/;
const FEEDBACK = /\b(delicios[oa]s?|muy ric[oa]s?|riquisim[oa]s?|le gusto|les gusto|me gusto|estuvo (muy )?(buen|ric|delicios)\w*)\b/;
const THANKS = /\b(gracias|muchas gracias|mil gracias|agradezco|agradecid[oa])\b/;
const ORDERISH = /\b(almuerzo|almuerzos|menu|plato|opcion|segundo|entrada|dieta|separa|separar|reserva|reservar|quiero|pedido|para mi|me apunto|apuntame|anota|anotame|uno|una|1|2)\b/;
const GREETING_WORDS =
  /\b(hola|holas|buenos|buenas|buen|dias|dia|tardes|tarde|noches|saludos|estimad[oa]s?|sra|senora|senor|sr|sylvia|por favor|porfa|porfavor|ok|okey|okay|listo|si|gracias|bendiciones|feliz|igualmente)\b/g;
const INVITADO = /\binvitad[oa]s?\b/;

/** Why a client message is not an order (or null when it is one). */
export function ignoreReason(body: string): string | null {
  const p = plain(body).trim();
  if (!p) return "vacío";
  if (DELETED.test(p)) return "mensaje eliminado";
  if (MEDIA.test(p)) return "multimedia";
  if (CANCEL.test(p)) return "cancelación";
  if (NO_TRAJO.test(p)) return "no trajo";
  if (AGOTO.test(p)) return "se agotó";
  if (FEEDBACK.test(p)) return "agradecimiento / comentario";
  if (THANKS.test(p) && !ORDERISH.test(core(body))) return "agradecimiento / comentario";
  const leftover = core(body).replace(GREETING_WORDS, " ").replace(/\s+/g, " ").trim();
  if (leftover.replace(/[^a-z0-9ñ]/g, "").length < 2) return "saludo sin plato";
  return null;
}

// ─── Headers ─────────────────────────────────────────────────────────────────

const HEADER_START = /^\s*almuerzo\b/;
const HEADER_DATE = /^\s*almuerzo[^\d\n]{0,30}?(\d{1,2})\s*[/\-.]\s*(\d{1,2})(?:\s*[/\-.]\s*(\d{2,4}))?/;

/**
 * Sylvia's "ALMUERZO dd/mm" header → service day (null if not a header).
 * A well-typed date close to the message (±7 days) is kept as is, even if it
 * belongs to the next period (e.g. "16/11" posted on 15/11). Otherwise the day
 * is inferred from the message: the same day or the next business day,
 * matching the typed day (or its swapped digits, "91" → 19); failing that,
 * the next business day when posted from noon on, else the message day.
 */
export function headerDay(body: string, msgDate: string, msgTime = "08:00"): { fecha: string; corrected: boolean } | null {
  const first = plain(body).split("\n").find((l) => l.trim()) ?? "";
  if (!HEADER_START.test(first)) return null;

  const m = HEADER_DATE.exec(first);
  const msgY = Number(msgDate.slice(0, 4)), msgM = Number(msgDate.slice(5, 7));
  let typed: string | null = null;
  let typedDay: number | null = null;
  if (m) {
    const dd = Number(m[1]), mm = Number(m[2]);
    typedDay = dd;
    let y = m[3] ? Number(m[3]) : msgY;
    if (y < 100) y += 2000;
    if (!m[3] && mm === 1 && msgM === 12) y = msgY + 1;
    if (isValidDate(y, mm, dd)) typed = isoOf(y, mm, dd);
  }

  const near = (d: string) => Math.abs(parseISO(d).getTime() - parseISO(msgDate).getTime()) <= 7 * 86400000;
  if (typed && near(typed)) return { fecha: typed, corrected: false };

  // Mistyped / missing date → infer from the message date.
  const next = nextBusinessDay(msgDate);
  const candidates = isBusinessDay(msgDate) ? [msgDate, next] : [next];
  const typedDays = typedDay === null ? [] : [typedDay, Number(String(typedDay).padStart(2, "0").split("").reverse().join(""))];
  const byDay = candidates.find((c) => typedDays.includes(Number(c.slice(8, 10))));
  const afternoon = Number(msgTime.slice(0, 2)) >= 12;
  const fecha = byDay ?? (afternoon || !isBusinessDay(msgDate) ? next : msgDate);
  return { fecha, corrected: true };
}

// ─── Main ────────────────────────────────────────────────────────────────────

export function parseGrundfosTxt(content: string): ParseOutput {
  const { messages, dateOrder } = splitMessages(content);
  const headers: ParsedHeader[] = [];
  const pedidos: ParsedPedido[] = [];
  const ignored: IgnoredMsg[] = [];
  let service: string | null = null;

  for (const msg of messages) {
    const firstLine = msg.body.split("\n")[0].slice(0, 120);

    if (isSylvia(msg.sender)) {
      const h = headerDay(msg.body, msg.date, msg.time);
      if (h) {
        service = h.fecha;
        headers.push({ fecha: h.fecha, msgDate: msg.date, raw: firstLine, corrected: h.corrected });
      }
      continue; // menus, notices, etc. from Sylvia are never orders
    }

    const reason = ignoreReason(msg.body);
    if (reason) {
      ignored.push({ sender: msg.sender, date: msg.date, text: firstLine, reason });
      continue;
    }

    // Window: the service day itself or the business day before it.
    let fecha: string;
    let sinEncabezado = false;
    if (service && (msg.date === service || msg.date === prevBusinessDay(service) || msg.date === addDays(service, -1))) {
      fecha = service;
    } else {
      // No header for this day (menu deleted) → the day of the message.
      fecha = isBusinessDay(msg.date) ? msg.date : nextBusinessDay(msg.date);
      sinEncabezado = true;
    }

    const invitado = INVITADO.test(plain(msg.body));
    pedidos.push({
      fecha,
      msgDate: msg.date,
      time: msg.time,
      sender: msg.sender,
      id: senderIdentifier(msg.sender),
      cantidad: invitado ? 2 : 1,
      invitado,
      text: msg.body.replace(/\s+/g, " ").slice(0, 160),
      sinEncabezado,
    });
  }

  return { dateOrder, messages: messages.length, headers, pedidos, ignored };
}
