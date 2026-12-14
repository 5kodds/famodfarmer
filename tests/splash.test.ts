import { describe, expect, it } from 'vitest';
import { decideSplash, localDay } from '../src/lib/splash.ts';

const now = new Date(2026, 11, 14, 9, 30);

describe('decideSplash', () => {
  it('plays the full intro on the first open of the day', () => {
    expect(decideSplash({ now, seenDay: null, reducedMotion: false, search: '' })).toBe('full');
    expect(decideSplash({ now, seenDay: '2026-12-13', reducedMotion: false, search: '' })).toBe('full');
  });

  it('does not replay on the same day', () => {
    expect(decideSplash({ now, seenDay: '2026-12-14', reducedMotion: false, search: '' })).toBe('off');
  });

  it('shows a still frame when the phone asks for less motion', () => {
    expect(decideSplash({ now, seenDay: null, reducedMotion: true, search: '' })).toBe('still');
  });

  it('honours ?nosplash and ?splash', () => {
    expect(decideSplash({ now, seenDay: null, reducedMotion: false, search: '?nosplash' })).toBe('off');
    expect(decideSplash({ now, seenDay: '2026-12-14', reducedMotion: false, search: '?splash' })).toBe('full');
  });

  it('uses the local calendar day', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
