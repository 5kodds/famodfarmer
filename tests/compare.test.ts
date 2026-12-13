import { describe, expect, it } from 'vitest';
import { compare, periods, read, readBatch, sentence, shortfall, show } from '../src/lib/compare.ts';
import { addDays } from '../src/lib/stats.ts';
import type { FlockRow, LogRow } from '../src/lib/types.ts';

const log = (date: string, o: Partial<LogRow> = {}): LogRow => ({
  houseId: 'p2', date, dead: null, feedBags: null, feedKg: null, waterLitres: null, eggs: null, notes: null,
  source: 'whatsapp_voice', loggedBy: 'Yusuf', updatedAt: `${date}T19:00:00Z`, ...o
});
// 1,000 layers alive today, none lost in the logs below unless a test says so.
const layers: FlockRow = { id: 'f2', houseId: 'p2', kind: 'layer', breed: null, startDate: '2026-06-01', birdsStart: 1000, deadTotal: 0 };
const TODAY = '2026-12-13'; // a Sunday

describe('compare periods', () => {
  it('the last 7 days against the 7 before, on any day of the week', () => {
    const p = periods('week', TODAY);
    expect(p.now).toMatchObject({ from: '2026-12-07', to: TODAY });
    expect(p.before).toMatchObject({ from: '2026-11-30', to: '2026-12-06' });
    // A Tuesday still gets a full 7 days on each side.
    const t = periods('week', '2026-12-15');
    expect(t.now).toMatchObject({ from: '2026-12-09', to: '2026-12-15' });
    expect(t.before).toMatchObject({ from: '2026-12-02', to: '2026-12-08' });
  });

  it('this month so far against the whole of last month, across a year end', () => {
    const p = periods('month', '2027-01-04');
    expect(p.now).toMatchObject({ from: '2027-01-01', to: '2027-01-04', short: 'January (4 days)' });
    expect(p.before).toMatchObject({ from: '2026-12-01', to: '2026-12-31', label: 'in December' });
  });
});

describe('compare figures', () => {
  const week = (from: string, eggs: number, n = 7) => Array.from({ length: n }, (_, i) => log(addDays(from, i), { eggs }));

  it('laying rate fell: a plain sentence, numbers first, no advice', () => {
    const logs = [...week('2026-12-07', 787), ...week('2026-11-30', 816)];
    const p = periods('week', TODAY);
    const c = compare('laying', 'week', read('laying', layers, logs, p.now), read('laying', layers, logs, p.before));
    expect(c.change).toMatchObject({ text: '−2.9 pts', verdict: 'worse' });
    expect(sentence(c, 'Pen 2', { now: p.now.label, before: p.before.label }))
      .toBe('Laying rate in Pen 2 fell from 81.6% in the 7 days before to 78.7% in the last 7 days.');
  });

  it('counts birds as they were on each day, so losses do not lower the rate', () => {
    // 100 birds died on the 1st of last week; 900 left. Same eggs per bird both weeks.
    const logs = [...week('2026-12-07', 720), ...week('2026-11-30', 800).map((l, i) => (i === 0 ? { ...l, dead: 100, eggs: 880 } : l))];
    const flock = { ...layers, birdsStart: 1000, deadTotal: 100 };
    const p = periods('week', TODAY);
    const before = read('laying', flock, logs, p.before);
    expect(before.daily.get('2026-11-30')).toBeCloseTo(88, 5); // 880 eggs from 1,000 birds that morning
    expect(before.daily.get('2026-12-01')).toBeCloseTo(88.89, 1); // 800 from the 900 left
    expect(read('laying', flock, logs, p.now).value).toBeCloseTo(80, 5);
  });

  it('needs logs on 4 days in each period, and says which one is short', () => {
    const logs = [...week('2026-12-07', 800), ...week('2026-11-30', 800, 2)];
    const p = periods('week', TODAY);
    const c = compare('laying', 'week', read('laying', layers, logs, p.now), read('laying', layers, logs, p.before));
    expect(c.change).toBeNull();
    expect(shortfall(c, { now: p.now.short, before: p.before.short }, 7))
      .toBe('7 days before: logs on 2 of 7 days. Compare needs at least 4 days in each.');
  });

  it('0 is a real answer; a missing figure is not counted', () => {
    const logs = [...Array.from({ length: 4 }, (_, i) => log(addDays('2026-12-07', i), { dead: 0 })), log('2026-12-11')];
    const r = read('deaths', layers, logs, periods('week', TODAY).now);
    expect(r).toMatchObject({ value: 0, days: 4, birds: 0 });
  });

  it('feed per egg going down is better; feed per broiler only goes up or down', () => {
    const fpe = (kg: number, from: string) => Array.from({ length: 5 }, (_, i) => log(addDays(from, i), { feedKg: kg, eggs: 800 }));
    const logs = [...fpe(112, '2026-12-07'), ...fpe(120, '2026-11-30')];
    const p = periods('week', TODAY);
    const c = compare('feedPerEgg', 'week', read('feedPerEgg', layers, logs, p.now), read('feedPerEgg', layers, logs, p.before));
    expect(c.change).toMatchObject({ text: '−10 g', verdict: 'better' });
    const b = compare('feedPerBird', 'week', { value: 90, days: 5, birds: null, daily: new Map() }, { value: 86, days: 5, birds: null, daily: new Map() });
    expect(b.change?.verdict).toBe('up');
  });

  it('same figure after rounding is "same"', () => {
    const r = (value: number) => ({ value, days: 7, birds: null, daily: new Map() });
    const c = compare('laying', 'week', r(81.61), r(81.64));
    expect(c.change).toMatchObject({ text: 'No change', verdict: 'same' });
    expect(sentence(c, 'Pen 3', { now: 'this week', before: 'last week' })).toBe('Laying rate in Pen 3 stayed at 81.6% this week, the same as last week.');
  });
});

describe('compare broiler batches at the same age', () => {
  const broilers: FlockRow = { id: 'b2', houseId: 'p1', kind: 'broiler', breed: null, startDate: '2026-11-19', birdsStart: 1500, deadTotal: 31 };
  const last: FlockRow = { id: 'b1', houseId: 'p1', kind: 'broiler', breed: null, startDate: '2026-09-01', birdsStart: 1500, deadTotal: 0 };
  const days = (from: string, n: number, o: Partial<LogRow>) => Array.from({ length: n }, (_, i) => log(addDays(from, i), { houseId: 'p1', ...o }));

  it('deaths up to day 24 as a share of the birds each batch started with', () => {
    const now = readBatch('deaths', broilers, days('2026-11-19', 25, { dead: 1 }).map((l, i) => (i < 6 ? { ...l, dead: 2 } : l)), 24);
    // Later logs of the last batch (day 30) are left out.
    const before = readBatch('deaths', last, days('2026-09-01', 31, { dead: 2 }), 24);
    expect(now).toMatchObject({ birds: 31, days: 25 });
    expect(before.birds).toBe(50);
    const c = compare('deaths', 'batch', now, before);
    expect(show('deaths', 'batch', now.value!)).toBe('2.1%');
    expect(c.change).toMatchObject({ text: '−1.2 pts', verdict: 'better' });
    expect(sentence(c, 'Pen 1', { now: 'this batch', before: 'for the last batch at day 24' }))
      .toBe('Deaths in Pen 1 fell from 3.3% of the flock for the last batch at day 24 to 2.1% this batch.');
  });
});
