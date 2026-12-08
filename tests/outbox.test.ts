import { describe, expect, it } from 'vitest';
import { demoDashboard } from '../src/lib/demo.ts';
import { withQueued, type QueuedLog } from '../src/lib/outbox.ts';

const d = demoDashboard(new Date('2026-12-07T13:30:00Z'));
const house = d.houses[2].id;

const q = (over: Partial<QueuedLog> = {}): QueuedLog => ({
  clientId: 'c1', houseId: house, date: '2026-12-07', dead: 4, feedBags: 3, eggs: null, waterLitres: null, notes: null,
  queuedAt: '2026-12-07T13:00:00Z', ...over
});

describe('logs waiting on the phone', () => {
  it("show in today's numbers, marked as waiting, with feed in kg at the farm's bag size", () => {
    const x = withQueued(d, [q()], 'Musa');
    const row = x.logs.find((l) => l.houseId === house && l.date === '2026-12-07');
    expect(row).toMatchObject({ dead: 4, feedKg: 75, pending: true, loggedBy: 'Musa', source: 'app_form' });
  });

  it('replace a saved log for the same house and day', () => {
    const saved = d.logs.find((l) => l.houseId === d.houses[0].id)!;
    const x = withQueued(d, [q({ houseId: saved.houseId, date: saved.date, dead: 99 })], null);
    const rows = x.logs.filter((l) => l.houseId === saved.houseId && l.date === saved.date);
    expect(rows).toHaveLength(1);
    expect(rows[0].dead).toBe(99);
  });

  it('leave out logs the server refused', () => {
    expect(withQueued(d, [q({ error: 'This house was removed.' })], null)).toBe(d);
  });
});
