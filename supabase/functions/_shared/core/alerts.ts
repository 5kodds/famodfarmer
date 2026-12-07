// Rule-based alerts (PRD F8). Machine learning comes later, once there is enough logged data.
// Every rule compares a house with its own recent normal, so a big farm and a small farm
// are judged fairly. The numbers below are starting points to tune after the pilot interviews.
import type { AlertDraft, DayLog } from './types.ts';

export const ALERT_RULES = {
  /** Days of history that make up a house's "normal". */
  baselineDays: 7,
  /** Fewer logged days than this and there is no baseline yet. */
  minHistoryDays: 3,
  mortality: {
    /** Alert when today's deaths reach this multiple of the daily average… */
    multiple: 2,
    /** …and are at least this many birds above it, so 0 → 1 dead doesn't alert. */
    minExtraBirds: 3,
    /** With or without history: this share of the flock dying in one day always alerts. */
    dailyShareOfFlock: 0.005,
    minBirds: 3
  },
  /** Alert when feed eaten falls below this share of the house's average. */
  feedDropRatio: 0.8,
  /** Alert when eggs fall below this share of the house's average (layers only). */
  eggsDropRatio: 0.9
} as const;

export interface HouseDay {
  houseId: string;
  houseName: string;
  flockKind: 'broiler' | 'layer';
  birdsAlive: number | null;
  today: DayLog;
  /** Logs from the days before today, newest first. Today must not be in here. */
  history: DayLog[];
}

const round = (n: number, places = 0) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};
const fmt = (n: number) => n.toLocaleString('en-NG', { maximumFractionDigits: 1 });

/** Average of the non-null values among the last `days` entries, or null when there are too few. */
export function baseline(history: DayLog[], pick: (d: DayLog) => number | null, days = ALERT_RULES.baselineDays): number | null {
  const values = history
    .slice(0, days)
    .map(pick)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  if (values.length < ALERT_RULES.minHistoryDays) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** All alerts that today's log for one house sets off, most serious first. */
export function evaluateHouseDay(h: HouseDay): AlertDraft[] {
  const out: AlertDraft[] = [];
  const base = { houseId: h.houseId, houseName: h.houseName };
  const m = ALERT_RULES.mortality;

  const dead = h.today.dead;
  if (dead !== null && dead > 0) {
    const avg = baseline(h.history, (d) => d.dead);
    const aboveNormal = avg !== null && dead >= Math.max(avg * m.multiple, avg + m.minExtraBirds);
    const share = h.birdsAlive && h.birdsAlive > 0 ? dead / h.birdsAlive : null;
    const bigShare = share !== null && share >= m.dailyShareOfFlock && dead >= m.minBirds;
    if (aboveNormal || bigShare) {
      const context =
        avg !== null
          ? `The 7-day average is ${fmt(round(avg, 1))}.`
          : `That is ${fmt(round((share ?? 0) * 100, 1))}% of the flock in one day.`;
      out.push({
        ...base,
        kind: 'mortality_high',
        severity: 'danger',
        title: `Mortality is up in ${h.houseName}`,
        body: `${fmt(dead)} dead today. ${context} Check the birds and call your vet today.`
      });
    }
  }

  const feed = h.today.feedKg;
  if (feed !== null) {
    const avg = baseline(h.history, (d) => d.feedKg);
    if (avg !== null && avg > 0 && feed < avg * ALERT_RULES.feedDropRatio) {
      out.push({
        ...base,
        kind: 'feed_drop',
        severity: 'warning',
        title: `Feed eaten is down in ${h.houseName}`,
        body: `${fmt(round(feed, 1))} kg today against a 7-day average of ${fmt(round(avg, 1))} kg. Birds eating less can be an early sign of trouble. Check feeders, water and the birds.`
      });
    }
  }

  const eggs = h.today.eggs;
  if (h.flockKind === 'layer' && eggs !== null) {
    const avg = baseline(h.history, (d) => d.eggs);
    if (avg !== null && avg > 0 && eggs < avg * ALERT_RULES.eggsDropRatio) {
      out.push({
        ...base,
        kind: 'eggs_drop',
        severity: 'warning',
        title: `Eggs are down in ${h.houseName}`,
        body: `${fmt(eggs)} eggs today against a 7-day average of ${fmt(round(avg))}. Check feed, water, light and the birds.`
      });
    }
  }

  return out;
}

export function missedLogAlert(houseId: string, houseName: string): AlertDraft {
  return {
    kind: 'missed_log',
    severity: 'warning',
    houseId,
    houseName,
    title: `No log from ${houseName} today`,
    body: `The reminder went out but nothing came back. Call the farm hand to get today's numbers.`
  };
}

export function vaccinationDueAlert(houseId: string, houseName: string, vaccine: string, when: 'today' | 'tomorrow'): AlertDraft {
  return {
    kind: 'vaccination_due',
    severity: 'info',
    houseId,
    houseName,
    title: `${vaccine} due ${when}`,
    body: `${houseName}: ${vaccine} is due ${when}. Make sure the vaccine and the team are ready.`
  };
}

/** Feed in kg from what the farm hand said: kg if given, else bags × the farm's bag size. */
export function feedKg(feedKgSaid: number | null, feedBags: number | null, bagKg: number): number | null {
  if (feedKgSaid !== null) return feedKgSaid;
  if (feedBags !== null) return feedBags * bagKg;
  return null;
}
