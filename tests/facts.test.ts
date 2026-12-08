import { describe, expect, it } from 'vitest';
import { farmFacts, isQuestion, layingRate } from '../supabase/functions/_shared/core/facts.ts';

describe('ask your farm', () => {
  it('tells questions from reports', () => {
    for (const q of ['did pen3 log yet', 'How many eggs this week?', 'wetin happen for ido camp', 'Which pens logged today', 'abeg how many die this month'])
      expect(isQuestion(q), q).toBe(true);
    for (const r of ['Pen 2, 5 dead, 4 bags feed', 'pen three two birds die today', '1', ''])
      expect(isQuestion(r), r).toBe(false);
  });

  it('works out laying rate as a share of birds alive', () => {
    expect(layingRate(400, 500)).toBe(80);
    expect(layingRate(null, 500)).toBeNull();
  });

  it('gives the AI only computed facts: who logged, weekly and monthly totals, dashes for missing', () => {
    const facts = farmFacts({
      farmName: 'Test Farm',
      today: '2026-12-08',
      pens: [{ id: 'a', name: 'eruwa pen' }, { id: 'b', name: 'Pen 3' }, { id: 'c', name: 'Pen 4' }],
      flocks: [
        { houseId: 'a', kind: 'layer', birdsStart: 500, startDate: '2026-10-01', deadTotal: 20 },
        { houseId: 'b', kind: 'layer', birdsStart: 3200, startDate: '2026-09-01', deadTotal: 200 }
      ],
      logs: [
        { houseId: 'b', date: '2026-12-08', dead: 2, feedBags: 8, eggs: 3000, loggedBy: 'Yusuf' },
        { houseId: 'a', date: '2026-12-07', dead: 0, feedBags: 2, eggs: null, loggedBy: 'Seni' },
        { houseId: 'b', date: '2026-11-20', dead: 5, feedBags: 8, eggs: 2800, loggedBy: 'Yusuf' }
      ],
      openAlerts: [{ penName: 'Pen 3', title: 'No log from Pen 3 today', date: '2026-12-08' }]
    });
    expect(facts).toContain('Today (2026-12-08): logged Pen 3; not logged eruwa pen.');
    expect(facts).toContain('Yesterday (2026-12-07): logged eruwa pen; not logged Pen 3.');
    expect(facts).toContain('- Pen 4: no flock now');
    expect(facts).toContain('- Pen 3: 1 logs, dead 2, feed 8 bags, eggs 3,000, laying rate 100%');
    expect(facts).toContain('last month: 1 logs, dead 5, feed 8 bags, eggs 2,800');
    expect(facts).toContain('- 2026-12-07 eruwa pen: dead 0, feed 2 bags, eggs — (by Seni)');
    expect(facts).toContain('- 2026-12-08 Pen 3: No log from Pen 3 today');
  });
});
