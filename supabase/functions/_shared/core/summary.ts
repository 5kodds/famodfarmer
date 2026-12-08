// The weekly owner summary (PRD F10): last week against the week before, sent on WhatsApp on Monday morning.
// Three lines at most, numbers first. Missing numbers are left out, never counted as 0.

export interface SummaryHouse {
  id: string;
  name: string;
  kind: 'broiler' | 'layer';
}

export interface SummaryLog {
  houseId: string;
  date: string; // YYYY-MM-DD
  dead: number | null;
  feedBags: number | null;
  feedKg: number | null;
  eggs: number | null;
}

export interface WeeklySummary {
  /** The WhatsApp message, for inside the 24-hour window. */
  text: string;
  /** Parameters for the ff_weekly_summary template: [week, numbers, details]. No line breaks (Meta refuses them). */
  params: [string, string, string];
}

const fmt = (n: number) => n.toLocaleString('en-NG', { maximumFractionDigits: 0 });

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "Sun 13 Dec" */
export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${date}T12:00:00Z`));
}

interface Totals {
  dead: number | null;
  bags: number | null;
  eggs: number | null;
  deadByHouse: Map<string, number>;
  daysByHouse: Map<string, number>;
}

function sum(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}

function totals(logs: SummaryLog[], from: string, to: string, bagKg: number): Totals {
  const week = logs.filter((l) => l.date >= from && l.date <= to);
  const deadByHouse = new Map<string, number>();
  const daysByHouse = new Map<string, number>();
  for (const l of week) {
    daysByHouse.set(l.houseId, (daysByHouse.get(l.houseId) ?? 0) + 1);
    if (l.dead !== null) deadByHouse.set(l.houseId, (deadByHouse.get(l.houseId) ?? 0) + l.dead);
  }
  // Feed in bags: the bags said, or kg turned into bags at the farm's bag size.
  const bags = sum(week.map((l) => l.feedBags ?? (l.feedKg !== null && bagKg > 0 ? l.feedKg / bagKg : null)));
  return { dead: sum(week.map((l) => l.dead)), bags, eggs: sum(week.map((l) => l.eggs)), deadByHouse, daysByHouse };
}

function change(now: number, before: number | null): string {
  if (before === null || before === 0) return '';
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return ' (same as the week before)';
  return pct > 0 ? ` (up ${pct}%)` : ` (down ${-pct}%)`;
}

/**
 * Summary of the 7 days ending `weekEnd` (inclusive), compared with the 7 days before.
 * `houses` are the houses with birds in them; `logs` must cover both weeks.
 */
export function weeklySummary(houses: SummaryHouse[], logs: SummaryLog[], weekEnd: string, bagKg: number): WeeklySummary {
  const start = addDays(weekEnd, -6);
  const now = totals(logs, start, weekEnd, bagKg);
  const before = totals(logs, addDays(start, -7), addDays(start, -1), bagKg);
  const week = `${dayLabel(weekEnd)}`;

  // Line 1: the numbers.
  const parts: string[] = [];
  if (now.dead !== null) {
    const prev = before.dead === null ? '' : ` (week before: ${fmt(before.dead)})`;
    parts.push(`${fmt(now.dead)} dead${prev}`);
  }
  if (now.bags !== null) parts.push(`${fmt(now.bags)} bags of feed${change(now.bags, before.bags)}`);
  if (houses.some((h) => h.kind === 'layer') && now.eggs !== null) parts.push(`${fmt(now.eggs)} eggs${change(now.eggs, before.eggs)}`);
  const numbers = parts.length ? parts.join(', ') : 'no numbers were logged';

  // Line 2: where to look.
  const details: string[] = [];
  const worst = [...now.deadByHouse.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])[0];
  const name = (id: string) => houses.find((h) => h.id === id)?.name ?? 'a house';
  if (worst && houses.length > 1) details.push(`Most deaths: ${name(worst[0])} (${fmt(worst[1])}).`);
  const expected = houses.length * 7;
  const logged = houses.reduce((s, h) => s + Math.min(now.daysByHouse.get(h.id) ?? 0, 7), 0);
  if (expected > 0) {
    const missed = houses
      .map((h) => ({ h, missed: 7 - Math.min(now.daysByHouse.get(h.id) ?? 0, 7) }))
      .filter((x) => x.missed > 0)
      .sort((a, b) => b.missed - a.missed);
    const who = missed.length
      ? ` ${missed.slice(0, 2).map((x) => `${x.h.name} missed ${x.missed} ${x.missed === 1 ? 'day' : 'days'}`).join(', ')}.`
      : ' Every house, every day.';
    details.push(`Logs: ${logged} of ${expected}.${who}`);
  }
  const detail = details.join(' ');

  const text = [`Week to ${week}: ${numbers}.`, detail, 'Full numbers in the FamodFarmer app.']
    .filter(Boolean).join('\n');
  return { text, params: [week, numbers, detail || 'No houses with birds yet.'] };
}
