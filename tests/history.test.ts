import { describe, expect, it } from 'vitest';
import { endOfYesterday, today } from '../src/lib/stats.ts';
import { demoDashboard } from '../src/lib/demo.ts';
import { addMonths, groupByDay, monthLabel, monthRange, sourceLabel, totals } from '../src/lib/history.ts';
import type { LogRow } from '../src/lib/types.ts';

const log = (houseId: string, date: string, o: Partial<LogRow> = {}): LogRow => ({
  houseId, date, dead: null, feedBags: null, feedKg: null, waterLitres: null, eggs: null, notes: null,
  source: 'whatsapp_voice', loggedBy: 'Yusuf', updatedAt: `${date}T21:45:00Z`, ...o
});

describe('log history', () => {
  it('steps months across a year boundary', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2027-01-01' });
    expect(monthLabel('2026-12')).toBe('December 2026');
  });

  it('groups newest day first, pens in farm order', () => {
    const days = groupByDay([log('p2', '2026-12-07'), log('p3', '2026-12-08'), log('p1', '2026-12-08')], ['p1', 'p2', 'p3']);
    expect(days.map((d) => d.date)).toEqual(['2026-12-08', '2026-12-07']);
    expect(days[0].logs.map((l) => l.houseId)).toEqual(['p1', 'p3']);
  });

  it('totals only what was reported: 0 counts, missing stays a dash', () => {
    const t = totals([log('p1', '2026-12-08', { dead: 0, feedBags: 2 }), log('p2', '2026-12-08', { dead: 2, feedBags: 8 })]);
    expect(t).toEqual({ logs: 2, dead: 2, feedBags: 10, eggs: null });
    expect(totals([]).dead).toBeNull();
  });

  it('names where a log came from', () => {
    expect(sourceLabel('whatsapp_voice')).toBe('Voice note');
    expect(sourceLabel('app_form')).toBe('App');
  });
});

describe('home day', () => {
  it('shows the last minute of yesterday on the farm clock', () => {
    const d = demoDashboard();
    const now = new Date('2026-12-09T00:08:00+01:00'); // 00:08 in Lagos
    expect(today(d, now)).toBe('2026-12-09');
    expect(today(d, endOfYesterday(d, now))).toBe('2026-12-08');
  });
});

describe('pen week numbers', () => {
  it('laying rate, feed per egg and weekly deaths come only from logged days', async () => {
    const { penWeek } = await import('../src/lib/stats.ts');
    const d = demoDashboard(new Date('2026-12-08T20:00:00Z'));
    d.logs = [
      { houseId: 'x', date: '2026-12-08', dead: 2, feedBags: 4, feedKg: 100, waterLitres: null, eggs: 800, notes: null, source: 'app_form', loggedBy: null, updatedAt: '' },
      { houseId: 'x', date: '2026-12-07', dead: 0, feedBags: 4, feedKg: 100, waterLitres: null, eggs: null, notes: null, source: 'app_form', loggedBy: null, updatedAt: '' },
      { houseId: 'x', date: '2026-11-30', dead: 9, feedBags: 4, feedKg: 100, waterLitres: null, eggs: 900, notes: null, source: 'app_form', loggedBy: null, updatedAt: '' }
    ];
    const w = penWeek(d, 'x', 1000, new Date('2026-12-08T20:00:00Z'));
    expect(w.layingRate).toBe(80); // 800 eggs on the one day with eggs, 1,000 birds
    expect(w.feedPerEgg).toBe(125); // 100 kg over 800 eggs; the day without eggs is left out
    expect(w.weekDead).toBe(2); // 30 Nov is outside the 7 days
    expect(penWeek(d, 'none', 1000).layingRate).toBeNull();
  });
});
