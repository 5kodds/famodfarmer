// "Ask your farm": an owner or manager asks a question on WhatsApp ("did pen 3 log yet?").
// Code works out every number from the records here; the AI only reads these facts and words a short answer.
// It never sees anything it could guess a diagnosis or a drug dose from beyond what the farm hands wrote.
import { addDays } from './summary.ts';
import type { Lang } from './types.ts';

export interface FactsInput {
  farmName: string;
  today: string; // YYYY-MM-DD on the farm's clock
  pens: { id: string; name: string }[];
  flocks: { houseId: string; kind: 'layer' | 'broiler'; birdsStart: number; startDate: string; deadTotal: number }[];
  /** Logs from at least the start of last month, any order. */
  logs: { houseId: string; date: string; dead: number | null; feedBags: number | null; eggs: number | null; loggedBy: string | null }[];
  openAlerts: { penName: string | null; title: string; date: string }[];
}

const QUESTION_START =
  /^(did|has|have|is|are|was|were|do|does|how|what|which|when|who|why|where|any|show|tell|give|list|compare|can|could|abeg|wetin|which pen|na which)\b/;

/** A question rather than a report. Only asked of owners and managers; farm hands send numbers. */
export function isQuestion(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t) return false;
  return t.endsWith('?') || QUESTION_START.test(t);
}

/** Eggs as a share of birds alive, in %. */
export function layingRate(eggs: number | null, birds: number): number | null {
  return eggs === null || birds <= 0 ? null : (eggs / birds) * 100;
}

const n = (v: number | null, digits = 0) => (v === null ? '—' : Number(v.toFixed(digits)).toLocaleString('en-NG'));

function sum(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}

/** The facts the AI may use, as plain lines. "—" means not reported. */
export function farmFacts(f: FactsInput): string {
  const yesterday = addDays(f.today, -1);
  const weekFrom = addDays(f.today, -6);
  const prevFrom = addDays(f.today, -13);
  const prevTo = addDays(f.today, -7);
  const month = f.today.slice(0, 7);
  const lastMonthDate = addDays(`${month}-01`, -1);
  const lastMonth = lastMonthDate.slice(0, 7);
  const logsOf = (id: string) => f.logs.filter((l) => l.houseId === id);
  const flockOf = (id: string) => f.flocks.find((x) => x.houseId === id) ?? null;
  const between = (id: string, from: string, to: string) => logsOf(id).filter((l) => l.date >= from && l.date <= to);
  const totalsLine = (ls: FactsInput['logs']) =>
    `${ls.length} logs, dead ${n(sum(ls.map((l) => l.dead)))}, feed ${n(sum(ls.map((l) => l.feedBags)), 1)} bags, eggs ${n(sum(ls.map((l) => l.eggs)))}`;

  const lines: string[] = [];
  lines.push(`Farm: ${f.farmName}. Today is ${f.today}; yesterday was ${yesterday}. "—" means not reported.`);

  lines.push('', 'Pens:');
  for (const p of f.pens) {
    const fl = flockOf(p.id);
    lines.push(fl
      ? `- ${p.name}: ${fl.kind === 'layer' ? 'layers' : 'broilers'}, ${n(fl.birdsStart)} birds put in on ${fl.startDate}, ${n(fl.deadTotal)} dead since, ${n(fl.birdsStart - fl.deadTotal)} alive (mortality to date ${n((fl.deadTotal / fl.birdsStart) * 100, 1)}%)`
      : `- ${p.name}: no flock now`);
  }

  const withFlock = f.pens.filter((p) => flockOf(p.id));
  for (const [label, day] of [['Today', f.today], ['Yesterday', yesterday]] as const) {
    const done = withFlock.filter((p) => logsOf(p.id).some((l) => l.date === day));
    const missing = withFlock.filter((p) => !done.includes(p));
    lines.push('', `${label} (${day}): logged ${done.map((p) => p.name).join(', ') || 'none'}; not logged ${missing.map((p) => p.name).join(', ') || 'none'}.`);
  }

  lines.push('', `Last 7 days (${weekFrom} to ${f.today}) against the 7 days before (${prevFrom} to ${prevTo}):`);
  for (const p of withFlock) {
    const week = between(p.id, weekFrom, f.today);
    const prev = between(p.id, prevFrom, prevTo);
    const fl = flockOf(p.id)!;
    const eggDays = week.filter((l) => l.eggs !== null);
    const rate = fl.kind === 'layer' && eggDays.length
      ? `, laying rate ${n(layingRate((sum(eggDays.map((l) => l.eggs)) ?? 0) / eggDays.length, fl.birdsStart - fl.deadTotal), 1)}%`
      : '';
    lines.push(`- ${p.name}: ${totalsLine(week)}${rate} | before: ${totalsLine(prev)}`);
  }

  lines.push('', `This month (${month}) so far, and last month (${lastMonth}):`);
  for (const p of withFlock) {
    lines.push(`- ${p.name}: ${totalsLine(between(p.id, `${month}-01`, f.today))} | last month: ${totalsLine(between(p.id, `${lastMonth}-01`, lastMonthDate))}`);
  }

  lines.push('', 'Daily logs, last 14 days:');
  const recent = f.logs.filter((l) => l.date >= prevFrom).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const penName = new Map(f.pens.map((p) => [p.id, p.name]));
  for (const l of recent) {
    lines.push(`- ${l.date} ${penName.get(l.houseId) ?? 'removed pen'}: dead ${n(l.dead)}, feed ${n(l.feedBags, 1)} bags, eggs ${n(l.eggs)}${l.loggedBy ? ` (by ${l.loggedBy})` : ''}`);
  }
  if (!recent.length) lines.push('- none');

  lines.push('', 'Open alerts:');
  for (const a of f.openAlerts) lines.push(`- ${a.date}${a.penName ? ` ${a.penName}` : ''}: ${a.title}`);
  if (!f.openAlerts.length) lines.push('- none');

  return lines.join('\n');
}

/** How the AI must answer. */
export function answerRules(lang: Lang): string {
  return [
    'You answer a poultry farm owner or manager on WhatsApp, using ONLY the farm facts below.',
    '- At most 3 short lines, numbers first. Plain words, no headings, no lists unless they asked for one.',
    `- Answer in Nigerian Pidgin if the question is in Pidgin, otherwise English${lang === 'pcm' ? ' (this person often writes Pidgin)' : ''}.`,
    '- Use the numbers exactly as given. You may compare two given numbers; do not estimate or invent any.',
    '- Pens may be named loosely ("pen3", "ido camp"): match them to the pen list.',
    '- If the facts do not answer the question, say so in one line and say the Records page in the app has the full history.',
    '- Never diagnose a disease and never name a medicine or a dose. If birds sound sick, say to check them and call the vet.',
    '- At most one emoji, and only ✅ or ⚠️.'
  ].join('\n');
}
