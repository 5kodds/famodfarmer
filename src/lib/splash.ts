// When the brand intro plays. It runs once a day per phone, never on internal navigation,
// and shows a still frame instead when the phone asks for less motion.

export type SplashMode = 'full' | 'still' | 'off';

export const SPLASH_KEY = 'ff:splash-day';

/** Local calendar day, e.g. 2026-12-14 (never toISOString, which is UTC). */
export function localDay(now: Date): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

/** Pure decision, so it can be tested: `seenDay` is what storage holds, `search` is location.search. */
export function decideSplash(opts: { now: Date; seenDay: string | null; reducedMotion: boolean; search: string }): SplashMode {
  const q = new URLSearchParams(opts.search);
  if (q.has('nosplash')) return 'off';
  const forced = q.has('splash');
  if (!forced && opts.seenDay === localDay(opts.now)) return 'off';
  return opts.reducedMotion ? 'still' : 'full';
}

function readSeen(): string | null {
  try {
    return localStorage.getItem(SPLASH_KEY);
  } catch {
    return null;
  }
}

export function splashMode(): SplashMode {
  if (typeof window === 'undefined') return 'off';
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  return decideSplash({ now: new Date(), seenDay: readSeen(), reducedMotion, search: window.location.search });
}

export function markSplashSeen(now = new Date()): void {
  try {
    localStorage.setItem(SPLASH_KEY, localDay(now));
  } catch {
    // Private mode or storage full: the intro may play again, which is harmless.
  }
}
