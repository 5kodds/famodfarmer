import { describe, expect, it } from 'vitest';
import { vaccineAlerts, type DueVaccine } from '../supabase/functions/_shared/core/vaccines.ts';
import { demoDashboard } from '../src/lib/demo.ts';
import { applyLocal, check, type Change } from '../src/lib/setup.ts';

const TODAY = '2026-12-31';
const v = (name: string, dueDate: string, pen = 'Pen 1'): DueVaccine => ({ houseId: pen, houseName: pen, name, dueDate });

describe('vaccine reminders', () => {
  it.each([
    ['2027-01-03', 'info', 'Vaccine due in 3 days, Pen 1', 'Gumboro on Sun, 3 Jan. Buy the vaccine and keep it cold.'],
    ['2027-01-01', 'info', 'Vaccine due tomorrow, Pen 1', 'Gumboro on Fri, 1 Jan. Get the vaccine and the team ready.'],
    ['2026-12-31', 'info', 'Vaccine due today, Pen 1', "Gumboro. When it's done, mark it as given in the app."],
    ['2026-12-30', 'warning', 'Vaccine overdue in Pen 1', 'Gumboro was due Wed, 30 Dec. If it was given, mark it in the app. If not, ask your vet what to do now.']
  ])('due %s → %s', (due, severity, title, body) => {
    const [a] = vaccineAlerts([v('Gumboro', due)], TODAY);
    expect(a).toMatchObject({ kind: 'vaccination_due', severity, title, houseId: 'Pen 1' });
    expect(a.body.replace(/,(?= \d)/g, '')).toBe(body.replace(/,(?= \d)/g, ''));
    expect(a.title.length).toBeLessThanOrEqual(40);
  });

  it('reminds again 3 and 7 days late, then goes quiet', () => {
    const sent = (due: string) => vaccineAlerts([v('Gumboro', due)], TODAY).length;
    expect(['2026-12-28', '2026-12-24'].map(sent)).toEqual([1, 1]);
    expect(['2027-01-02', '2026-12-29', '2026-12-23', '2027-01-20'].map(sent)).toEqual([0, 0, 0, 0]);
  });

  it('puts two vaccines for one pen in one message, most urgent first, and keeps pens apart', () => {
    const alerts = vaccineAlerts([v('Fowl pox', '2027-01-01'), v('Lasota', '2026-12-30'), v('Gumboro', '2026-12-31', 'Pen 2')], TODAY);
    expect(alerts.map((a) => a.title)).toEqual(['Vaccine overdue in Pen 1', 'Vaccine due today, Pen 2']);
    expect(alerts[0].body).toMatch(/^Lasota: was due Wed,? 30 Dec; Fowl pox: due tomorrow\. Mark each one/);
  });
});

describe('vaccine records', () => {
  const d = demoDashboard(new Date('2026-12-31T13:30:00Z'));
  const give = (over: Partial<Extract<Change, { type: 'giveVaccine' }>>): Change => ({
    type: 'giveVaccine', vaccineId: 'v1', flockId: 'f3', name: 'Newcastle (Lasota)', repeatWeeks: 6, givenOn: TODAY, batch: ' B1 ', note: '', ...over
  });

  it('marks a repeating vaccine as given and plans the next from the day it was given', () => {
    const after = applyLocal(d, give({}));
    expect(after.vaccines.find((x) => x.id === 'v1')).toMatchObject({ givenOn: TODAY, batch: 'B1', note: null, recordedBy: 'Mrs Adeyemi' });
    expect(after.vaccines.filter((x) => x.houseId === 'h3' && !x.givenOn)).toMatchObject([{ dueDate: '2027-02-11', repeatWeeks: 6 }]);
  });

  it('correcting a record does not plan a second next one', () => {
    const once = applyLocal(d, give({}));
    const twice = applyLocal(once, give({ givenOn: '2026-12-30' }));
    expect(twice.vaccines).toHaveLength(once.vaccines.length);
    expect(twice.vaccines.find((x) => x.id === 'v1')?.givenOn).toBe('2026-12-30');
  });

  it('checks the name and the dates', () => {
    expect(check(give({ name: ' ' }), d, TODAY).name).toBe('Enter the vaccine name.');
    expect(check(give({ givenOn: '2027-01-01' }), d, TODAY).date).toBe("The date given can't be in the future.");
    expect(check(give({ givenOn: '' }), d, TODAY).date).toBe('Pick a date.');
    expect(check({ type: 'planVaccine', vaccineId: null, flockId: 'f1', name: 'Gumboro', dueDate: '2027-01-08', repeatWeeks: null }, d, TODAY)).toEqual({});
  });
});
