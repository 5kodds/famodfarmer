// Compare (PRD F17): one figure for one pen, this period against the one before.
// Rates, not totals, so a flock that has lost birds or a short month isn't made to look worse.
// Pure functions, tested in tests/compare.test.ts. Working assumptions 16–18 in docs/assumptions.md.
import { addDays, birdsAlive } from './stats.ts';
import { addMonths, monthLabel, monthOf } from './history.ts';
import type { FlockRow, LogRow } from './types.ts';

/** Assumption 17: a period needs logs on at least this many days before we compare it. */
export const MIN_DAYS = 4;

export type Figure = 'laying' | 'deaths' | 'feedPerEgg' | 'feedPerBird';
export type Span = 'week' | 'month' | 'batch';

export const FIGURES: Record<FlockRow['kind'], Figure[]> = {
  layer: ['laying', 'deaths', 'feedPerEgg'],
  broiler: ['deaths', 'feedPerBird']
};
export const SPANS: Record<FlockRow['kind'], Span[]> = {
  layer: ['week', 'month'],
  broiler: ['week', 'month', 'batch']
};

export const FIGURE_LABEL: Record<Figure, string> = {
  laying: 'Laying rate', deaths: 'Deaths', feedPerEgg: 'Feed per egg', feedPerBird: 'Feed per bird'
};
export const SPAN_LABEL: Record<Span, string> = {
  week: 'This week vs last week', month: 'This month vs last month', batch: 'This batch vs last batch'
};

export interface Period { from: string; to: string; label: string; short: string }

/** Monday of the week the date falls in (assumption 16: a week runs Monday to Sunday). */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

/** The current period so far, and the whole one before it. Both ends inclusive. */
export function periods(span: 'week' | 'month', today: string): { now: Period; before: Period } {
  if (span === 'week') {
    const mon = mondayOf(today);
    return {
      now: { from: mon, to: today, label: 'this week', short: 'This week' },
      before: { from: addDays(mon, -7), to: addDays(mon, -1), label: 'last week', short: 'Last week' }
    };
  }
  const m = monthOf(today);
  const prev = addMonths(m, -1);
  const name = (x: string) => monthLabel(x).split(' ')[0];
  const days = Number(today.slice(8, 10));
  return {
    now: { from: `${m}-01`, to: today, label: `in ${name(m)} so far`, short: `${name(m)} (${days} ${days === 1 ? 'day' : 'days'})` },
    before: { from: `${prev}-01`, to: addDays(`${m}-01`, -1), label: `in ${name(prev)}`, short: name(prev) }
  };
}

export interface Reading {
  /** The figure for the whole period, or null with too few logs. */
  value: number | null;
  /** Days that reported what this figure needs. */
  days: number;
  /** Deaths only: birds lost in the period. */
  birds: number | null;
  daily: Map<string, number>;
}

/**
 * One figure over one period for one pen's flock. `logs` must hold every log of the pen from the period's
 * start to today, so the number of birds on each day can be worked back from today's count.
 */
export function read(figure: Figure, flock: FlockRow, logs: LogRow[], p: Period): Reading {
  const mine = logs.filter((l) => l.houseId === flock.houseId && l.date >= flock.startDate);
  // Birds at the start of a day = alive now + deaths logged that day or since.
  const birdsOn = (date: string) => birdsAlive(flock) + mine.filter((l) => l.date >= date).reduce((s, l) => s + (l.dead ?? 0), 0);
  let num = 0;
  let den = 0;
  let lost = 0;
  const daily = new Map<string, number>();
  for (const l of mine.filter((x) => x.date >= p.from && x.date <= p.to)) {
    const birds = birdsOn(l.date);
    let n: number | null = null;
    let dd: number | null = null;
    if (figure === 'laying' && l.eggs !== null) { n = l.eggs * 100; dd = birds; }
    if (figure === 'deaths' && l.dead !== null) { n = l.dead * 100; dd = birds; lost += l.dead; }
    if (figure === 'feedPerEgg' && l.feedKg !== null && l.eggs !== null && l.eggs > 0) { n = l.feedKg * 1000; dd = l.eggs; }
    if (figure === 'feedPerBird' && l.feedKg !== null) { n = l.feedKg * 1000; dd = birds; }
    if (n === null || dd === null || dd <= 0) continue;
    num += n;
    den += dd;
    daily.set(l.date, n / dd);
  }
  const days = daily.size;
  return { value: days >= MIN_DAYS && den > 0 ? num / den : null, days, birds: figure === 'deaths' ? lost : null, daily };
}

/** Broilers: deaths or feed for a whole batch up to the given age, as a share of the birds it started with. */
export function readBatch(figure: 'deaths' | 'feedPerBird', flock: FlockRow, logs: LogRow[], age: number): Reading {
  const to = addDays(flock.startDate, age);
  const mine = logs.filter((l) => l.houseId === flock.houseId && l.date >= flock.startDate && l.date <= to);
  const pick = (l: LogRow) => (figure === 'deaths' ? l.dead : l.feedKg);
  const counted = mine.filter((l) => pick(l) !== null);
  const total = counted.reduce((s, l) => s + (pick(l) ?? 0), 0);
  const days = new Set(counted.map((l) => l.date)).size;
  // Deaths as % of the flock; feed as kg per bird started.
  const value = figure === 'deaths' ? (total * 100) / flock.birdsStart : total / flock.birdsStart;
  return { value: days >= MIN_DAYS ? value : null, days, birds: figure === 'deaths' ? total : null, daily: new Map() };
}

export type Verdict = 'better' | 'worse' | 'same' | 'up' | 'down';

/** Which way is good: more eggs per bird is better, more deaths or feed per egg worse. Feed per broiler has no good way. */
const GOOD: Record<Figure, 1 | -1 | 0> = { laying: 1, deaths: -1, feedPerEgg: -1, feedPerBird: 0 };

/** Shown digits: laying 81.6%, deaths 0.09%, feed per egg 145 g, feed per bird 86 g (a day) or 1.85 kg (a batch). */
export function digits(figure: Figure, span: Span): number {
  if (figure === 'laying') return 1;
  if (figure === 'deaths') return span === 'batch' ? 1 : 2;
  return figure === 'feedPerBird' && span === 'batch' ? 2 : 0;
}

export function unit(figure: Figure, span: Span): string {
  if (figure === 'laying' || figure === 'deaths') return '%';
  return figure === 'feedPerBird' && span === 'batch' ? ' kg' : ' g';
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export function show(figure: Figure, span: Span, n: number): string {
  const d = digits(figure, span);
  return `${round(n, d).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })}${unit(figure, span)}`;
}

export interface Comparison {
  figure: Figure;
  span: Span;
  now: Reading;
  before: Reading;
  /** Null until both periods have enough logs. */
  change: { delta: number; text: string; verdict: Verdict } | null;
}

export function compare(figure: Figure, span: Span, now: Reading, before: Reading): Comparison {
  if (now.value === null || before.value === null) return { figure, span, now, before, change: null };
  const d = digits(figure, span);
  const delta = round(now.value, d) - round(before.value, d);
  const flat = round(delta, d) === 0;
  const good = GOOD[figure];
  const verdict: Verdict = flat ? 'same' : good === 0 ? (delta > 0 ? 'up' : 'down') : delta * good > 0 ? 'better' : 'worse';
  const pct = unit(figure, span) === '%';
  const size = Math.abs(round(delta, d)).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
  const text = flat ? 'No change' : `${delta > 0 ? '+' : '−'}${size}${pct ? ' pts' : unit(figure, span)}`;
  return { figure, span, now, before, change: { delta, text, verdict } };
}

/** Plain words, numbers first, no advice (assumption 18). */
export function sentence(c: Comparison, pen: string, labels: { now: string; before: string }): string {
  if (!c.change || c.now.value === null || c.before.value === null) return '';
  const what = c.figure === 'deaths' && c.span !== 'batch' ? 'Deaths a day' : FIGURE_LABEL[c.figure];
  const a = show(c.figure, c.span, c.now.value);
  const b = show(c.figure, c.span, c.before.value);
  const ofFlock = c.figure === 'deaths' ? ' of the flock' : '';
  if (c.change.verdict === 'same') return `${what} in ${pen} stayed at ${a}${ofFlock} ${labels.now}, the same as ${labels.before}.`;
  const moved = c.change.delta > 0 ? 'rose' : 'fell';
  return `${what} in ${pen} ${moved} from ${b}${ofFlock} ${labels.before} to ${a} ${labels.now}.`;
}

/** Why there's nothing to compare yet, in one line. */
export function shortfall(c: Comparison, labels: { now: string; before: string }, beforeDays: number | null): string {
  const lines: string[] = [];
  const say = (r: Reading, label: string, of: number | null) =>
    `${label[0].toUpperCase()}${label.slice(1)} has logs on ${r.days}${of ? ` of ${of}` : ''} ${r.days === 1 && !of ? 'day' : 'days'}.`;
  if (c.before.value === null) lines.push(say(c.before, labels.before, beforeDays));
  if (c.now.value === null) lines.push(say(c.now, labels.now, null));
  return `${lines.join(' ')} Compare needs at least ${MIN_DAYS} days in each.`;
}

/** Days from a to b, both included. */
export function daysIn(p: Period): number {
  return Math.round((Date.parse(`${p.to}T12:00:00Z`) - Date.parse(`${p.from}T12:00:00Z`)) / 86400000) + 1;
}
