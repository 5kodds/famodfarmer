// Log history for the Records page: any month back to the farm's first log.
// The dashboard already holds the last 30 days; older months are fetched when opened and kept on the phone,
// so a month seen once still opens without signal.
import { supabase } from './supabase.ts';
import { LOG_COLUMNS, toLogRow } from './data.ts';
import type { LogRow } from './types.ts';

/** A calendar month, "2026-12". */
export type Month = string;

export const monthOf = (date: string): Month => date.slice(0, 7);

export function addMonths(m: Month, n: number): Month {
  const [y, mo] = m.split('-').map(Number);
  const t = y * 12 + (mo - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** First day of the month and first day of the next (exclusive). */
export function monthRange(m: Month): { from: string; to: string } {
  return { from: `${m}-01`, to: `${addMonths(m, 1)}-01` };
}

export function monthLabel(m: Month): string {
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`));
}

export interface DayGroup { date: string; logs: LogRow[] }

/** Newest day first; within a day, pens in the farm's order. */
export function groupByDay(logs: LogRow[], penOrder: string[]): DayGroup[] {
  const byDay = new Map<string, LogRow[]>();
  for (const l of logs) byDay.set(l.date, [...(byDay.get(l.date) ?? []), l]);
  const rank = (id: string) => (penOrder.indexOf(id) + 1 || penOrder.length + 1);
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, ls]) => ({ date, logs: ls.sort((a, b) => rank(a.houseId) - rank(b.houseId)) }));
}

export interface Totals { logs: number; dead: number | null; feedBags: number | null; eggs: number | null }

/** Sums of what was reported. A total stays null (shown as —) when no log in the set mentioned it. */
export function totals(logs: LogRow[]): Totals {
  const sum = (pick: (l: LogRow) => number | null) => {
    const v = logs.map(pick).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  };
  return { logs: logs.length, dead: sum((l) => l.dead), feedBags: sum((l) => l.feedBags), eggs: sum((l) => l.eggs) };
}

export function sourceLabel(s: LogRow['source']): string {
  return s === 'whatsapp_voice' ? 'Voice note' : s === 'whatsapp_text' ? 'WhatsApp text' : 'App';
}

const cacheKey = (farmId: string, m: Month) => `ff-logs-${farmId}-${m}`;

function cached(farmId: string, m: Month): LogRow[] | null {
  try {
    const raw = localStorage.getItem(cacheKey(farmId, m));
    return raw ? (JSON.parse(raw) as LogRow[]) : null;
  } catch {
    return null;
  }
}

/** One month of logs from the server, or the copy on the phone when there is no signal. */
export async function fetchMonth(farmId: string, m: Month): Promise<{ logs: LogRow[]; offline: boolean }> {
  try {
    if (!supabase) throw new Error('No backend configured');
    const { from, to } = monthRange(m);
    const { data, error } = await supabase.from('daily_logs').select(LOG_COLUMNS)
      .eq('farm_id', farmId).gte('log_date', from).lt('log_date', to).order('log_date', { ascending: false });
    if (error) throw error;
    const logs = (data ?? []).map(toLogRow);
    try {
      localStorage.setItem(cacheKey(farmId, m), JSON.stringify(logs));
    } catch {
      /* storage full: still shown, just not kept */
    }
    return { logs, offline: false };
  } catch (e) {
    const copy = cached(farmId, m);
    if (copy) return { logs: copy, offline: true };
    throw e;
  }
}

/** The farm's first logged day, so the month picker can go back exactly that far. */
export async function firstLogDate(farmId: string): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('daily_logs').select('log_date').eq('farm_id', farmId)
    .order('log_date', { ascending: true }).limit(1);
  return data?.[0]?.log_date ?? null;
}
