import { describe, expect, it } from 'vitest';
import { demoDashboard } from '../src/lib/demo.ts';
import { birdsAlive, farmTrend, feedPerBird, housesToday } from '../src/lib/stats.ts';

// 13:30 UTC = 14:30 in Lagos: before the 18:00 reminder, House 3 hasn't logged.
const now = new Date('2026-12-07T13:30:00Z');
const d = demoDashboard(now);

describe('dashboard numbers', () => {
  it('compares today with the same houses on earlier days', () => {
    const layers = d.flocks.filter((f) => f.kind === 'layer').map((f) => f.houseId);
    const eggs = farmTrend(d, (l) => l.eggs, layers, now);
    // Only House 2 has logged today, so the average is House 2's own, not House 2 + House 3.
    expect(eggs.today).toBeGreaterThan(1100);
    expect(eggs.avg7! / eggs.today!).toBeLessThan(1.15);
  });

  it('gives a sensible feed per layer', () => {
    const feed = feedPerBird(d, 'layer', now);
    expect(feed.today).toBeGreaterThan(100);
    expect(feed.today).toBeLessThan(140);
  });

  it('marks houses as alert, healthy or not yet', () => {
    expect(housesToday(d, now).map((h) => h.state)).toEqual(['healthy', 'alert', 'not_yet']);
    expect(housesToday(d, new Date('2026-12-07T19:30:00Z')).map((h) => h.state)[2]).toBe('late');
  });

  it('counts birds alive from all deaths since the flock started', () => {
    const f2 = d.flocks.find((f) => f.id === 'f2')!;
    expect(birdsAlive(f2)).toBe(f2.birdsStart - f2.deadTotal);
    expect(f2.deadTotal).toBeGreaterThan(64);
  });
});
