import { describe, expect, it } from 'vitest';
import { addDays, weeklySummary, type SummaryHouse, type SummaryLog } from '../supabase/functions/_shared/core/summary.ts';

const houses: SummaryHouse[] = [
  { id: 'h1', name: 'House 1', kind: 'layer' },
  { id: 'h2', name: 'House 2', kind: 'broiler' }
];
const WEEK_END = '2026-12-13'; // a Sunday

function days(from: string, n: number, make: (date: string) => Omit<SummaryLog, 'date'>): SummaryLog[] {
  return Array.from({ length: n }, (_, i) => ({ ...make(addDays(from, i)), date: addDays(from, i) }));
}

const lastWeek = [
  ...days('2026-12-07', 7, () => ({ houseId: 'h1', dead: 1, feedBags: 4, feedKg: null, eggs: 900 })),
  ...days('2026-12-07', 5, () => ({ houseId: 'h2', dead: 2, feedBags: 3, feedKg: null, eggs: null }))
];
const weekBefore = [
  ...days('2026-11-30', 7, () => ({ houseId: 'h1', dead: 1, feedBags: 4, feedKg: null, eggs: 1000 })),
  ...days('2026-11-30', 7, () => ({ houseId: 'h2', dead: 1, feedBags: 3, feedKg: null, eggs: null }))
];

describe('weekly owner summary', () => {
  it('puts the numbers first and compares them with the week before', () => {
    const s = weeklySummary(houses, [...lastWeek, ...weekBefore], WEEK_END, 25);
    expect(s.text).toBe([
      'Week to Sun 13 Dec: 17 dead (week before: 14), 43 bags of feed (down 12%), 6,300 eggs (down 10%).',
      'Most deaths: House 2 (10). Logs: 12 of 14. House 2 missed 2 days.',
      'Full numbers in the FamodFarmer app.'
    ].join('\n'));
    expect(s.text.split('\n').length).toBeLessThanOrEqual(3);
  });

  it('gives Meta template parameters without line breaks', () => {
    const s = weeklySummary(houses, [...lastWeek, ...weekBefore], WEEK_END, 25);
    expect(s.params[0]).toBe('Sun 13 Dec');
    for (const p of s.params) expect(p).not.toMatch(/[\n\t]| {4}/);
  });

  it('counts feed given in kg as bags, at the farm bag size', () => {
    const logs = days('2026-12-07', 7, () => ({ houseId: 'h2', dead: 0, feedBags: null, feedKg: 100, eggs: null }));
    const s = weeklySummary([houses[1]], logs, WEEK_END, 25);
    expect(s.text.split('\n')[0]).toBe('Week to Sun 13 Dec: 0 dead, 28 bags of feed.');
  });

  it('never counts a number nobody said as 0', () => {
    const logs = days('2026-12-07', 7, () => ({ houseId: 'h1', dead: null, feedBags: null, feedKg: null, eggs: 500 }));
    const s = weeklySummary([houses[0]], logs, WEEK_END, 25);
    expect(s.text.split('\n')[0]).toBe('Week to Sun 13 Dec: 3,500 eggs.');
    expect(s.text).toContain('Every house, every day.');
  });

  it('says so when nothing was logged', () => {
    const s = weeklySummary(houses, [], WEEK_END, 25);
    expect(s.text).toContain('no numbers were logged');
    expect(s.text).toContain('Logs: 0 of 14. House 1 missed 7 days, House 2 missed 7 days.');
  });
});
