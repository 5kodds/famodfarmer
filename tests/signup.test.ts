import { describe, expect, it } from 'vitest';
import { emptyFarm, farmProblems, newPen, signupErrorText } from '../src/lib/signup.ts';

const ok = () => ({ ...emptyFarm(), ownerName: 'Bola', farmName: 'Bola Farms', pens: [{ ...newPen(1), birds: '500', startDate: '2026-10-01' }] });

describe('farm sign-up form', () => {
  it('accepts a complete farm', () => {
    expect(farmProblems(ok(), '2026-12-09')).toEqual({});
  });

  it('needs names, and birds and a past start date for pens with birds', () => {
    const f = { ...ok(), ownerName: ' ', farmName: 'B', pens: [{ ...newPen(1), birds: '12.5', startDate: '2026-12-10' }] };
    expect(farmProblems(f, '2026-12-09')).toEqual({
      ownerName: 'Enter your name.',
      farmName: 'Enter your farm name.',
      'pen-0-birds': 'Enter how many birds went in, as a whole number.',
      'pen-0-startDate': "The date can't be in the future."
    });
  });

  it('lets an empty pen skip birds, and refuses two pens with one name', () => {
    const f = { ...ok(), pens: [{ ...newPen(1), kind: 'none' as const }, { ...newPen(1), kind: 'none' as const, name: 'pen 1' }] };
    expect(farmProblems(f, '2026-12-09')).toEqual({ 'pen-1-name': 'Two pens have this name. Give each pen its own.' });
  });

  it('turns server codes into plain words', () => {
    expect(signupErrorText(new Error('already_on_farm'))).toContain('already on a farm');
    expect(signupErrorText(new Error('boom'))).toContain('Check your signal');
  });
});
