import type { House } from './types.ts';

const NUMBER_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  first: '1', second: '2', third: '3', fourth: '4', fifth: '5'
};

/** Words farm hands put in front of a house number; they carry no meaning for matching. */
const HOUSE_WORDS = /\b(house|pen|pens|ppen|shed|cage|cages|block|unit|section|ile|no|number|num)\b/g;

/** Reduce a house label to a comparable key: "House Two" → "2", "Pen 3B" → "3b", "Broiler house A" → "broilera". */
export function houseKey(label: string): string {
  let s = label.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ');
  s = s.replace(/\b[a-z]+\b/g, (w) => NUMBER_WORDS[w] ?? w);
  s = s.replace(HOUSE_WORDS, ' ');
  s = s.replace(/^\s*h(?=\d)/, ''); // "h2" → "2"
  return s.replace(/\s+/g, '');
}

/**
 * Find the farm's house that a spoken or typed label refers to.
 * Returns null when nothing matches, or when the label could mean more than one house,
 * so the bot asks instead of guessing.
 */
export function matchHouse(label: string | null, houses: House[]): House | null {
  if (houses.length === 1 && (label === null || label.trim() === '')) return houses[0];
  if (!label) return null;
  const key = houseKey(label);
  if (!key) return houses.length === 1 ? houses[0] : null;

  const exact = houses.filter((h) => houseKey(h.name) === key);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;

  // "House 2" said for a house named "House 2 (layers)"
  // A prefix only counts when it doesn't split a number: "1" must not match "10".
  const extends_ = (long: string, short: string) =>
    long.startsWith(short) && !(/\d$/.test(short) && /^\d/.test(long.slice(short.length)));
  const partial = houses.filter((h) => {
    const k = houseKey(h.name);
    return extends_(k, key) || extends_(key, k);
  });
  return partial.length === 1 ? partial[0] : null;
}
