// Shared types for the WhatsApp bot, the alert rules and the web app.
// Everything under core/ is plain TypeScript with no imports outside core/,
// so it runs in Supabase Edge Functions (Deno), in the browser and in tests (Node).

/** Languages the bot speaks in Phase 1: English and Nigerian Pidgin. */
export type Lang = 'en' | 'pcm';

/** The fixed daily log fields (PRD F3 to F5). `null` means "not mentioned", which is different from 0. */
export interface LogFields {
  dead: number | null;
  feedBags: number | null;
  feedKg: number | null;
  waterLitres: number | null;
  eggs: number | null;
  notes: string | null;
}

/** One house's numbers as read from a voice note or message, before a person confirms them. */
export interface ParsedEntry extends LogFields {
  /** The house as the farm hand named it ("House 2", "pen two", "H2"). */
  houseLabel: string | null;
}

/** What the language model returns for one message. */
export interface ParseResult {
  entries: ParsedEntry[];
  /** Language the farm hand used, so the bot can answer the same way. */
  lang: Lang;
  /** Anything the model could not read with confidence, said back to the farm hand. */
  unclear: string[];
}

export interface House {
  id: string;
  name: string;
}

/** A parsed entry matched to a real house on the farm. */
export interface MatchedEntry extends LogFields {
  houseId: string;
  houseName: string;
}

export type AlertKind = 'mortality_high' | 'feed_drop' | 'eggs_drop' | 'missed_log' | 'vaccination_due';
export type AlertSeverity = 'danger' | 'warning' | 'info';

export interface AlertDraft {
  kind: AlertKind;
  severity: AlertSeverity;
  houseId: string;
  houseName: string;
  /** Under 40 characters: it is also the first line of the WhatsApp message. */
  title: string;
  body: string;
}

/** One day's saved log for one house, as the alert rules and dashboards read it. */
export interface DayLog {
  date: string; // YYYY-MM-DD
  dead: number | null;
  feedKg: number | null;
  eggs: number | null;
}
