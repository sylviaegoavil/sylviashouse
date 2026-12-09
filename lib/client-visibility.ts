/**
 * Which clients users can pick, and which one is selected by default.
 *
 * - DEFAULT_CLIENT_ID: INDUSTRY & LOGISTICS MANAGEMENT ("overall"), the client
 *   with the APT / PRODUCCION / PATIO groups. Used when the user has no saved
 *   selection (or the saved one is no longer available).
 * - Hidden clients are kept in the database (and in /admin/clients) but are
 *   left out of the client selector and cannot be selected. No client is hidden
 *   right now: GRUNDFOS DE PERÚ is selectable again and has its own section
 *   (see lib/client-sections.ts). Add a pattern here to hide a client.
 */

export const DEFAULT_CLIENT_ID = "1ced733a-8557-4bbf-a87f-5ebf469223b1";

const HIDDEN_CLIENT_NAME_PATTERNS: RegExp[] = [];

export function isHiddenClient(client: { name: string }): boolean {
  return HIDDEN_CLIENT_NAME_PATTERNS.some((re) => re.test(client.name));
}
