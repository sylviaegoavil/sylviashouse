/**
 * GRUNDFOS — WhatsApp chat parser (one TXT per settlement period).
 *
 * Rules (validated with the client):
 * - Service day = "ALMUERZO dd/mm" header posted by Sylvia Egoavil Maldonado
 *   ("You" when the chat is exported from her phone).
 *   Messages starting with "ALMUERZO" from anyone else are ORDERS; when they
 *   carry a date ("Almuerzo 26/11", a "menú único" day without Sylvia's header)
 *   they also set that service day for the following orders.
 * - A message = its "[fecha, hora] Remitente:" line plus every following line
 *   without that prefix; the WHOLE message is classified.
 * - Each order goes to the current service day; valid window = that day or the
 *   business day before. Outside the window (e.g. the menu was deleted, so no
 *   header) the order goes to the day of the message itself.
 * - Header dates that are mistyped (not a real day / outside the period / far
 *   from the message) are inferred from the message date.
 * - 1 ration per person and day (2 when a message says "invitado", typos like
 *   "INVIDADO" included); extra messages of the same sender that day do not add
 *   rations (see carga.ts).
 * - An order = a message naming a dish (from Sylvia's menus in the chat or a
 *   list of common dishes) or saying "menú" / "dieta" / "asistencia"…, even if
 *   it starts with a greeting or ends with "gracias".
 * - Ignored: deleted messages, feedback ("muy rico"), "se agotó", media, and
 *   greetings/comments without any dish. Only explicit cancellations
 *   ("cancelar mi pedido", "anular", "no considerar") withdraw that sender's
 *   order for that day; "no trajo / no llegó mi almuerzo" is a complaint and
 *   the order is still charged.
 * - Senders are returned as identifiers (phone / handle); mapping them to
 *   people (and listing unknown ones) happens on the server.
 *
 * Pure: no I/O, safe to unit-test.
 */

import {
  type Identificador, senderIdentifier, idKey, isValidDate, isoOf, isBusinessDay, prevBusinessDay,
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
  const s = plain(sender).trim();
  // "You"/"Tú"/"Yo": the chat was exported from Sylvia's own phone.
  if (/^(you|tu|yo)$/.test(s)) return true;
  return s.includes("sylvia") || s.includes("concesionario") || s.includes("consecionario");
}

const DELETED = /(this message was deleted|you deleted this message|se elimino este mensaje|eliminaste este mensaje|mensaje eliminado)/;
const MEDIA = /^<?\s*(media omitted|multimedia omitido|imagen omitida|image omitted|sticker omitted|sticker omitido|audio omitted|audio omitido|video omitted|video omitido|gif omitted|gif omitido|documento omitido|document omitted)\s*>?$/;
const CANCEL = /\b(cancel(ar|o|a|en|ado|ada|ame)?|anul(ar|o|a|en|ado|ada|ame)|no (me |lo |la )?consider[ea]n?r?|ya no (quiero|voy|vengo|almuerzo))\b/;
/** A complaint ("no trajo mi almuerzo"): the order stands and IS charged. */
const NO_TRAJO = /\bno (me |le |nos )?(trajo|trajeron|llego|llegaron)\b/;
const AGOTO = /\bse agot(o|aron)\b/;
const FEEDBACK = /\b(delicios[oa]s?|deli todo|muy ric[oa]s?|riquisim[oa]s?|le gusto|les gusto|me gusto|(estuvo|estaba) (muy )?(buen|ric|delicios)\w*)\b/;
/** Words that make a message an order even without a dish name. */
const ORDER_WORDS = /\b(menu|dieta|almuerzo|almuerzos|asistencia|considera|considerar|considere|anota|anotame|anotar|apunta|apuntame|me apunto|invitad[oa]s?|separa|separame|reserva|reservame|uno|una|opcion|plato|segundo|quiero|pedido|para mi)\b/;

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** "invitado" and typos of it ("INVIDADO", "imvitado", "invtado", "invitada:"). */
export function mentionsInvitado(body: string): boolean {
  return core(body).split(" ").some((w) => {
    const s = w.replace(/s$/, "");
    if (s.length < 6 || s.length > 10 || !/^[ie]/.test(s)) return false;
    const d = Math.min(editDistance(s, "invitado"), editDistance(s, "invitada"));
    // 2 edits only for noun-like endings, so verbs ("invitar", "invito") don't count.
    return d <= 1 || (d === 2 && /d[oa]$/.test(s));
  });
}

/**
 * Common dishes / components (accent-free, lowercase). The menus Sylvia posts in
 * the chat are added on top of this list (see menuVocabulary), so new dishes are
 * recognized too.
 */
const FOOD = new Set(`
sopa sopas crema cremas chupe caldo menestron shambar ensalada ensaladas causa papa papas rellena relleno
tequenos tekenos tequeno alitas alita pollo carne res cerdo chancho pescado pescados trucha seco lomo arroz
chaufa tallarin tallarines fideos frejol frejoles lenteja lentejas pallares payares alberjita arverjita garbanzo
estofado adobo aji carapulcra escabeche picante saltado ceviche chicharron olluco guiso caucau pure camote
milanesa filete pechuga pierna entrepierna pecho asado sudado sancochado sancochada plancha vapor grill gril
broaster apanado apanada chiclayana chorrillana norteno nortena tortilla quinua locro pachamanca rocoto
chanfainita tamal humita salchipapa hamburguesa sanguche tacu tacutacu cabrito cordero pavo higado molleja
mondonguito patita sangrecita cebiche tiradito jalea chicken pasta lasagna lasana pizza
`.trim().split(/\s+/));

/** Words of a menu that never identify a dish on their own. */
const MENU_STOP = new Set(`
entrada entradas plato platos fondo fondos refresco refrescos postre postres dieta almuerzo almuerzos
para con sin los las del una uno estimados manana hoy menu
`.trim().split(/\s+/));

function tokens(s: string): string[] {
  return core(s).split(" ").filter((w) => w.length >= 3);
}

/** Dish words taken from the menus Sylvia posted (header + DIETA messages). */
export function menuVocabulary(menus: string[]): Set<string> {
  const v = new Set<string>();
  for (const m of menus) for (const w of tokens(m)) if (w.length >= 4 && !MENU_STOP.has(w)) v.add(w);
  return v;
}

/** Whether the text names a dish (common dishes + the chat's menus). */
export function hasDish(body: string, vocab: Set<string> = new Set()): boolean {
  return tokens(body).some((w) => FOOD.has(w) || vocab.has(w));
}

/** Whether the whole message names a dish or reads as an order ("menú", "dieta", …). */
export function hasOrder(body: string, vocab: Set<string> = new Set()): boolean {
  return ORDER_WORDS.test(core(body)) || hasDish(body, vocab);
}

const GREETING_WORDS =
  /\b(hola|holas|buenos|buenas|buen|buendia|dias|dia|tardes|tarde|noches|saludos|estimad[oa]s?|sra|srta|senora|senorita|senor|sr|sylvia|silvia|por|favor|porfa|porfavor|ok|okey|okay|listo|si|gracias|muchas|mil|bendiciones|feliz|igualmente|atte)\b/g;

/** Something besides greetings / thanks (e.g. a name answering a roll call). */
function hasWordsBeyondGreeting(body: string): boolean {
  return core(body).replace(GREETING_WORDS, " ").replace(/[^a-z0-9ñ]/g, "").length >= 2;
}

const SIN_PLATO = "saludo / comentario sin plato";

/**
 * Why a client message is not an order (or null when it is one). Classifies the
 * WHOLE message (every line): a greeting or a "gracias" around a dish is still an
 * order; only a message without any dish / order word is a greeting/comment.
 */
export function ignoreReason(body: string, vocab: Set<string> = new Set()): string | null {
  const p = plain(body).trim();
  if (!p) return "vacío";
  if (DELETED.test(p)) return "mensaje eliminado";
  if (MEDIA.test(p)) return "multimedia";
  if (CANCEL.test(p)) return "cancelación";
  if (NO_TRAJO.test(p)) return "reclamo (no trajo, se cobra)";
  if (AGOTO.test(p)) return "se agotó";
  if (FEEDBACK.test(p)) return "agradecimiento / comentario";
  if (!hasOrder(body, vocab)) return SIN_PLATO;
  return null;
}

/** Cancellation-type reasons: they withdraw the sender's order for that day. */
/** Only explicit cancellations: a "no trajo" complaint keeps the order (it is charged). */
export const WITHDRAWS = new Set(["cancelación"]);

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
  let rollCall = false;
  // sender identifier + service day withdrawn by "cancelar" / "anular" / "no considerar"
  const withdrawn = new Set<string>();
  const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " / ").replace(/\s+/g, " ").trim();

  // Dishes of every menu Sylvia posted (header and DIETA messages), so a client
  // message naming one of them is recognized as an order.
  const vocab = menuVocabulary(
    messages
      .filter((m) => isSylvia(m.sender))
      .map((m) => m.body)
      .filter((b) => { const p = plain(b); return HEADER_START.test(p) || /^\s*dieta\b/.test(p) || /\bfondo\b/.test(p); }),
  );

  for (const msg of messages) {
    const firstLine = msg.body.split("\n")[0].slice(0, 120);

    if (isSylvia(msg.sender)) {
      const h = headerDay(msg.body, msg.date, msg.time);
      if (h) {
        service = h.fecha;
        // "ALMUERZO 30/07 — se anotan los que vienen mañana": a header without
        // a menu is a roll call, where replying with just a name is an order.
        rollCall = !hasDish(msg.body.split("\n").slice(1).join("\n"));
        headers.push({ fecha: h.fecha, msgDate: msg.date, raw: firstLine, corrected: h.corrected });
      }
      continue; // menus, notices, etc. from Sylvia are never orders
    }

    // A client order opening with "Almuerzo dd/mm" (e.g. a "menú único" day Sylvia
    // announced without posting a header) sets that service day for the orders
    // that follow, until the next header. Only a well-typed date (not inferred),
    // not earlier than the message, counts; the message itself is still an order.
    const clientDay = headerDay(msg.body, msg.date, msg.time);
    if (clientDay && !clientDay.corrected && clientDay.fecha >= msg.date && clientDay.fecha !== service) {
      service = clientDay.fecha;
      rollCall = false;
      headers.push({ fecha: clientDay.fecha, msgDate: msg.date, raw: firstLine, corrected: false });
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

    // The WHOLE message (all its lines) is classified, not only the first line.
    let reason = ignoreReason(msg.body, vocab);
    if (reason === SIN_PLATO && rollCall && !sinEncabezado && hasWordsBeyondGreeting(msg.body)) reason = null;
    if (reason) {
      ignored.push({ sender: msg.sender, date: msg.date, text: oneLine(msg.body).slice(0, 200), reason });
      if (WITHDRAWS.has(reason)) {
        // "Cancela lo de ayer" refers to the previous business day, not the current menu.
        const day = /\bayer\b/.test(plain(msg.body)) ? prevBusinessDay(msg.date) : fecha;
        withdrawn.add(`${idKey(senderIdentifier(msg.sender))}|${day}`);
      }
      continue;
    }

    const invitado = mentionsInvitado(msg.body);
    pedidos.push({
      fecha,
      msgDate: msg.date,
      time: msg.time,
      sender: msg.sender,
      id: senderIdentifier(msg.sender),
      cantidad: invitado ? 2 : 1,
      invitado,
      text: oneLine(msg.body).slice(0, 200),
      sinEncabezado,
    });
  }

  // An explicit cancellation withdraws that sender's order(s) for that day.
  const kept = pedidos.filter((p) => {
    if (!withdrawn.has(`${idKey(p.id)}|${p.fecha}`)) return true;
    ignored.push({ sender: p.sender, date: p.msgDate, text: p.text, reason: "retirado (canceló)" });
    return false;
  });

  return { dateOrder, messages: messages.length, headers, pedidos: kept, ignored };
}
