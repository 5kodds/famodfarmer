// Turns the raw farm data into what each screen shows. Pure functions, tested in tests/stats.test.ts.
import { farmDate } from '../../supabase/functions/_shared/core/bot.ts';
import type { AlertRow, Dashboard, FlockRow, HouseRow, LogRow } from './types.ts';

export type HouseState = 'healthy' | 'alert' | 'watch' | 'late' | 'not_yet' | 'empty';

export interface HouseToday {
  house: HouseRow;
  flock: FlockRow | null;
  log: LogRow | null;
  state: HouseState;
  alert: AlertRow | null;
}

export interface Trend {
  today: number | null;
  avg7: number | null;
}

const sum = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function today(d: Dashboard, now = new Date()): string {
  return farmDate(now, d.farm.timezone);
}

/** Minutes past midnight on the farm's clock. */
function farmMinutes(now: Date, tz: string): number {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(now).split(':').map(Number);
  return h * 60 + m;
}

/** 23:59 yesterday on the farm's clock, to show yesterday's numbers with today's rules. */
export function endOfYesterday(d: Dashboard, now = new Date()): Date {
  return new Date(now.getTime() - (farmMinutes(now, d.farm.timezone) + 1) * 60000);
}

export function birdsAlive(f: FlockRow): number {
  return Math.max(f.birdsStart - f.deadTotal, 0);
}

export function flockAgeDays(f: FlockRow, onDate: string): number {
  return Math.round((Date.parse(`${onDate}T12:00:00Z`) - Date.parse(`${f.startDate}T12:00:00Z`)) / 86400000);
}

export function housesToday(d: Dashboard, now = new Date()): HouseToday[] {
  const day = today(d, now);
  const [rh, rm] = d.farm.reminderTime.split(':').map(Number);
  const pastReminder = farmMinutes(now, d.farm.timezone) >= rh * 60 + rm;
  return d.houses.map((house) => {
    const flock = d.flocks.find((f) => f.houseId === house.id) ?? null;
    const log = d.logs.find((l) => l.houseId === house.id && l.date === day) ?? null;
    const alert =
      d.alerts.find((a) => a.houseId === house.id && a.date === day && a.status === 'open' && a.severity !== 'info') ?? null;
    let state: HouseState;
    if (!flock) state = 'empty';
    else if (!log) state = pastReminder ? 'late' : 'not_yet';
    else if (alert?.severity === 'danger') state = 'alert';
    else if (alert) state = 'watch';
    else state = 'healthy';
    return { house, flock, log, state, alert };
  });
}

/**
 * One number for the farm per day, and its average over the 7 days before.
 * Like for like: only houses that have logged today count, on both sides,
 * so a house that hasn't logged yet doesn't make today look like a collapse.
 */
export function farmTrend(d: Dashboard, pick: (l: LogRow) => number | null, houseIds?: string[], now = new Date()): Trend {
  const day = today(d, now);
  const inScope = houseIds ? d.logs.filter((l) => houseIds.includes(l.houseId)) : d.logs;
  const loggedToday = new Set(inScope.filter((l) => l.date === day && pick(l) !== null).map((l) => l.houseId));
  if (loggedToday.size === 0) return { today: null, avg7: null };
  const logs = inScope.filter((l) => loggedToday.has(l.houseId));
  const onDay = (date: string) => sum(logs.filter((l) => l.date === date).map(pick));
  const past = Array.from({ length: 7 }, (_, i) => onDay(addDays(day, -(i + 1)))).filter((v): v is number => v !== null);
  return {
    today: onDay(day),
    avg7: past.length >= 3 ? past.reduce((a, b) => a + b, 0) / past.length : null
  };
}

/** Grams of feed per bird today, for one kind of flock, counting only houses that logged feed today. */
export function feedPerBird(d: Dashboard, kind: 'broiler' | 'layer', now = new Date()): Trend {
  const day = today(d, now);
  const flocks = d.flocks.filter(
    (f) => f.kind === kind && d.logs.some((l) => l.houseId === f.houseId && l.date === day && l.feedKg !== null)
  );
  const birds = flocks.reduce((s, f) => s + birdsAlive(f), 0);
  if (!birds) return { today: null, avg7: null };
  const t = farmTrend(d, (l) => l.feedKg, flocks.map((f) => f.houseId), now);
  const g = (kg: number | null) => (kg === null ? null : (kg * 1000) / birds);
  return { today: g(t.today), avg7: g(t.avg7) };
}

/** Daily values for one house over the last `days` days, oldest first; null where nothing was logged. */
export function houseSeries(d: Dashboard, houseId: string, pick: (l: LogRow) => number | null, days = 14, now = new Date()) {
  const day = today(d, now);
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(day, -(days - 1 - i));
    const log = d.logs.find((l) => l.houseId === houseId && l.date === date);
    return { date, value: log ? pick(log) : null };
  });
}

export const fmt = (n: number | null, digits = 0) =>
  n === null ? '—' : n.toLocaleString('en-NG', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export function shortDate(date: string, timezone = 'Africa/Lagos') {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: timezone })
    .format(new Date(`${date}T12:00:00Z`));
}

export function clock(iso: string, timezone: string) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(new Date(iso));
}

export const SOURCE_LABEL: Record<LogRow['source'], string> = {
  whatsapp_voice: 'Voice note',
  whatsapp_text: 'WhatsApp text',
  app_form: 'App'
};

export interface PenWeek {
  /** Eggs per logged day as a share of birds alive, %. */
  layingRate: number | null;
  /** Grams of feed per egg, over days that logged both. */
  feedPerEgg: number | null;
  /** Deaths in the last 7 days as a share of the birds at the start of the week, %. */
  weekMortality: number | null;
  weekDead: number | null;
}

/** A pen's last 7 days (today included), worked out from its logs only. "—" when nothing was reported. */
export function penWeek(d: Dashboard, houseId: string, alive: number, now = new Date()): PenWeek {
  const day = today(d, now);
  const from = addDays(day, -6);
  const week = d.logs.filter((l) => l.houseId === houseId && l.date >= from && l.date <= day);
  const eggDays = week.filter((l) => l.eggs !== null);
  const eggs = eggDays.reduce((s, l) => s + (l.eggs ?? 0), 0);
  const both = week.filter((l) => l.eggs !== null && l.eggs > 0 && l.feedKg !== null);
  const bothEggs = both.reduce((s, l) => s + (l.eggs ?? 0), 0);
  const bothFeed = both.reduce((s, l) => s + (l.feedKg ?? 0), 0);
  const deadDays = week.filter((l) => l.dead !== null);
  const weekDead = deadDays.length ? deadDays.reduce((s, l) => s + (l.dead ?? 0), 0) : null;
  return {
    layingRate: eggDays.length && alive > 0 ? (eggs / eggDays.length / alive) * 100 : null,
    feedPerEgg: bothEggs > 0 ? (bothFeed * 1000) / bothEggs : null,
    weekMortality: weekDead !== null && alive + weekDead > 0 ? (weekDead / (alive + weekDead)) * 100 : null,
    weekDead
  };
}
