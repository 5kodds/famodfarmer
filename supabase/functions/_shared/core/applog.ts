// Logging the day's numbers in the app (PRD F3), for days when WhatsApp won't send.
// The same checks run on the phone (before it queues the log) and on the server (before it saves).
import { farmDate, saveLogs, tellOwners, type Deps, type Member } from './bot.ts';

export interface AppLogInput {
  /** Made on the phone, so a log sent twice after a dropped connection is still one log. */
  clientId: string;
  houseId: string;
  date: string; // YYYY-MM-DD, on the farm's clock
  dead: number | null;
  feedBags: number | null;
  eggs: number | null;
  waterLitres: number | null;
  notes: string | null;
}

export type AppLogField = 'house' | 'date' | 'dead' | 'feedBags' | 'eggs' | 'waterLitres' | 'notes' | 'empty';

/** How far back a log can be entered or sent from the phone's queue. */
export const APP_LOG_MAX_DAYS_BACK = 30;

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${a}T12:00:00Z`).getTime() - new Date(`${b}T12:00:00Z`).getTime()) / 86400000);
}

const whole = (n: number | null, max: number) => n === null || (Number.isInteger(n) && n >= 0 && n <= max);
const decimal = (n: number | null, max: number) => n === null || (Number.isFinite(n) && n >= 0 && n <= max);

/** Plain-sentence problems, keyed by field. Empty when the log can be saved. */
export function appLogProblems(e: AppLogInput, today: string): Partial<Record<AppLogField, string>> {
  const p: Partial<Record<AppLogField, string>> = {};
  if (!e.houseId) p.house = 'Pick the house.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) p.date = 'Pick the day.';
  else if (daysBetween(e.date, today) > 0) p.date = "You can't log a day that hasn't happened yet.";
  else if (daysBetween(today, e.date) > APP_LOG_MAX_DAYS_BACK) p.date = `Logs can go back ${APP_LOG_MAX_DAYS_BACK} days at most.`;
  if (!whole(e.dead, 1_000_000)) p.dead = 'Enter the number of dead birds as a whole number.';
  if (!decimal(e.feedBags, 10_000)) p.feedBags = 'Enter the bags of feed as a number, like 4 or 4.5.';
  if (!whole(e.eggs, 10_000_000)) p.eggs = 'Enter the eggs as a whole number.';
  if (!decimal(e.waterLitres, 1_000_000)) p.waterLitres = 'Enter the water in litres as a number.';
  if (e.notes !== null && e.notes.length > 500) p.notes = 'Keep the note under 500 characters.';
  if ([e.dead, e.feedBags, e.eggs, e.waterLitres].every((v) => v === null) && !e.notes?.trim()) {
    p.empty = 'Enter at least one number.';
  }
  return p;
}

// ---------- Saving logs sent from the app ----------

export interface AppLogLookups {
  /** The house and its farm, or null if it doesn't exist. */
  house(houseId: string): Promise<{ farmId: string; name: string } | null>;
  /** The signed-in person's membership of that farm, or null if they aren't on it. */
  member(farmId: string): Promise<Member | null>;
}

export interface AppLogResult {
  saved: string[];
  failed: { clientId: string; reason: 'not_found' | 'not_allowed' | 'invalid'; detail?: string }[];
}

/**
 * Saves logs typed in the app, oldest first, with the same alert rules and owner messages as WhatsApp logs.
 * Typed numbers need no read-back: the person typed them and pressed Save.
 */
export async function processAppLogs(
  inputs: AppLogInput[], lookups: AppLogLookups, deps: Pick<Deps, 'store' | 'channel'>, now: Date
): Promise<AppLogResult> {
  const result: AppLogResult = { saved: [], failed: [] };
  const sorted = [...inputs].sort((a, b) => a.date.localeCompare(b.date));
  for (const input of sorted) {
    const house = await lookups.house(input.houseId);
    if (!house) {
      result.failed.push({ clientId: input.clientId, reason: 'not_found' });
      continue;
    }
    const member = await lookups.member(house.farmId);
    if (!member) {
      result.failed.push({ clientId: input.clientId, reason: 'not_allowed' });
      continue;
    }
    const farm = await deps.store.farm(house.farmId);
    const problems = appLogProblems(input, farmDate(now, farm.timezone));
    const first = Object.values(problems)[0];
    if (first) {
      result.failed.push({ clientId: input.clientId, reason: 'invalid', detail: first });
      continue;
    }
    const alerts = await saveLogs([{
      houseId: input.houseId, houseName: house.name, dead: input.dead, feedBags: input.feedBags, feedKg: null,
      waterLitres: input.waterLitres, eggs: input.eggs, notes: input.notes?.trim() || null
    }], input.date, 'app_form', null, member, farm, deps);
    await tellOwners(alerts, member, farm, deps);
    result.saved.push(input.clientId);
  }
  return result;
}
