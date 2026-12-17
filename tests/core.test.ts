import { describe, expect, it } from 'vitest';
import { matchHouse, houseKey } from '../supabase/functions/_shared/core/houses.ts';
import { classifyReply, readBack, saved, describeFields } from '../supabase/functions/_shared/core/messages.ts';
import { evaluateHouseDay, baseline, feedKg, type HouseDay } from '../supabase/functions/_shared/core/alerts.ts';
import { normaliseParse } from '../supabase/functions/_shared/core/parse.ts';
import type { DayLog, MatchedEntry } from '../supabase/functions/_shared/core/types.ts';
import { classifyFailure, downAlert, duration, nextHealth, recoveredAlert, type Health } from '../supabase/functions/_shared/core/ops.ts';

const houses = [
  { id: 'h1', name: 'House 1' },
  { id: 'h2', name: 'House 2' },
  { id: 'h3', name: 'House 3' },
  { id: 'h10', name: 'House 10' }
];

describe('matchHouse', () => {
  it.each([
    ['House 2', 'h2'],
    ['house two', 'h2'],
    ['H2', 'h2'],
    ['pen 3', 'h3'],
    ['2', 'h2'],
    ['House 10', 'h10'],
    ['ten', 'h10']
  ])('%s → %s', (label, id) => {
    expect(matchHouse(label, houses)?.id).toBe(id);
  });

  it('matches "house" said for a pen, and "pen two" in Pidgin', () => {
    const pens = [{ id: 'p1', name: 'Pen 1' }, { id: 'p2', name: 'Pen 2' }];
    expect(matchHouse('house 2', pens)?.id).toBe('p2');
    expect(matchHouse('pen two', pens)?.id).toBe('p2');
    expect(matchHouse('Pen 1', pens)?.id).toBe('p1');
  });

  it('does not let "1" match "House 10"', () => {
    expect(matchHouse('1', [{ id: 'h10', name: 'House 10' }])).toBeNull();
  });

  it('returns null for an unknown house instead of guessing', () => {
    expect(matchHouse('House 7', houses)).toBeNull();
    expect(matchHouse(null, houses)).toBeNull();
  });

  it('uses the only house when none is named', () => {
    expect(matchHouse(null, [houses[0]])?.id).toBe('h1');
  });

  it('matches named houses', () => {
    const named = [{ id: 'a', name: 'Broiler house A' }, { id: 'b', name: 'Layer house' }];
    expect(matchHouse('broiler house a', named)?.id).toBe('a');
    expect(houseKey('Pen Two')).toBe('2');
  });
});

describe('classifyReply', () => {
  it.each([
    ['1', 'yes'], ['Yes', 'yes'], ['na so', 'yes'], ['Yes o', 'yes'], ['ok.', 'yes'],
    ['2', 'fix'], ['fix', 'fix'], ['no be so', 'fix'],
    ['cancel', 'cancel'], ['Good evening', 'help'],
    ['House 2, 5 die', 'other'], ['12', 'other']
  ])('%s → %s', (text, intent) => {
    expect(classifyReply(text)).toBe(intent);
  });
});

describe('messages', () => {
  const entry: MatchedEntry = { houseId: 'h2', houseName: 'House 2', dead: 5, feedBags: 4, feedKg: null, waterLitres: null, eggs: 310, notes: null };

  it('reads back in English and Pidgin, as in the design', () => {
    expect(readBack([entry], 'en')).toBe('House 2: 5 dead, 4 bags feed, 310 eggs.\nCorrect? Reply 1 Yes, 2 Fix.');
    expect(readBack([entry], 'pcm')).toBe('House 2: 5 dead, 4 bags feed, 310 eggs.\nNa so? Reply 1 Yes, 2 Fix.');
  });

  it('says 0 dead but leaves out fields that were not mentioned', () => {
    expect(describeFields({ ...entry, dead: 0, eggs: null }, 'en')).toBe('0 dead, 4 bags feed');
  });

  it('tells the farm hand when the owner was alerted', () => {
    const alert = { kind: 'mortality_high' as const, severity: 'danger' as const, houseId: 'h2', houseName: 'House 2', title: 'Mortality is up in House 2', body: '' };
    expect(saved('pcm', [alert])).toBe('Saved ✅ Death for House 2 pass normal. I don tell Oga.');
    expect(saved('en', [alert])).toBe("Saved ✅ Mortality is up in House 2. I've told the owner.");
  });

  it("doesn't claim the owner was told when nobody else gets the alert", () => {
    const alert = { kind: 'feed_drop' as const, severity: 'warning' as const, houseId: 'h2', houseName: 'Pen 2', title: 'Feed eaten is down in Pen 2', body: '' };
    expect(saved('en', [alert], false)).toBe("Saved ✅ Feed eaten is down in Pen 2. It's on the Alerts page.");
    expect(saved('pcm', [alert], false)).toBe('Saved ✅ Feed for Pen 2 don drop. E dey for Alerts page.');
  });

  it('reads a note back without a doubled full stop', () => {
    expect(readBack([{ ...entry, eggs: null, notes: 'Vaccine given today.' }], 'en'))
      .toBe('House 2: 5 dead, 4 bags feed (Vaccine given today).\nCorrect? Reply 1 Yes, 2 Fix.');
  });
});

const day = (date: string, dead: number | null, feed: number | null = 100, eggs: number | null = null): DayLog => ({ date, dead, feedKg: feed, eggs });
const week = (dead: number, feed = 100, eggs: number | null = null) =>
  ['2026-12-06', '2026-12-05', '2026-12-04', '2026-12-03', '2026-12-02', '2026-12-01', '2026-11-30'].map((d) => day(d, dead, feed, eggs));

const houseDay = (over: Partial<HouseDay>): HouseDay => ({
  houseId: 'h2', houseName: 'House 2', flockKind: 'broiler', birdsAlive: 2000,
  today: day('2026-12-07', 1), history: week(1), ...over
});

describe('alert rules', () => {
  it('stays quiet on a normal day', () => {
    expect(evaluateHouseDay(houseDay({}))).toEqual([]);
  });

  it('alerts when deaths jump well above the house normal', () => {
    const alerts = evaluateHouseDay(houseDay({ today: day('2026-12-07', 5) }));
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ kind: 'mortality_high', severity: 'danger', title: 'Mortality is up in House 2' });
    expect(alerts[0].body).toBe('5 dead today. The 7-day average is 1. Check the birds and call your vet today.');
    expect(alerts[0].title.length).toBeLessThanOrEqual(40);
  });

  it('does not alert on small changes from a low normal', () => {
    expect(evaluateHouseDay(houseDay({ today: day('2026-12-07', 3) }))).toEqual([]);
  });

  it('alerts on a big share of the flock even with no history', () => {
    const alerts = evaluateHouseDay(houseDay({ history: [], today: day('2026-12-07', 12) }));
    expect(alerts[0].kind).toBe('mortality_high');
    expect(alerts[0].body).toContain('0.6% of the flock');
  });

  it('alerts when feed drops and when layers lay fewer eggs', () => {
    const kinds = evaluateHouseDay(
      houseDay({ flockKind: 'layer', today: day('2026-12-07', 1, 70, 1400), history: week(1, 100, 1640) })
    ).map((a) => a.kind);
    expect(kinds).toEqual(['feed_drop', 'eggs_drop']);
  });

  it('ignores eggs for broilers and needs 3 days of history for a baseline', () => {
    expect(evaluateHouseDay(houseDay({ today: day('2026-12-07', 1, 100, 0), history: week(1, 100, 1000) }))).toEqual([]);
    expect(baseline([day('a', 1), day('b', 1)], (d) => d.dead)).toBeNull();
  });

  it('works out feed in kg from bags', () => {
    expect(feedKg(null, 4, 25)).toBe(100);
    expect(feedKg(90, 4, 25)).toBe(90);
    expect(feedKg(null, null, 25)).toBeNull();
  });
});

describe('normaliseParse', () => {
  it('keeps what was said and turns junk into "not mentioned"', () => {
    const r = normaliseParse({
      language: 'pcm',
      unclear: ['the water number'],
      entries: [
        { house: 'House 2', dead: 5, feed_bags: '4', feed_kg: null, water_litres: -3, eggs: '1,240', notes: '' },
        { house: 'House 9', dead: null, feed_bags: null, feed_kg: null, water_litres: null, eggs: null, notes: null }
      ]
    });
    expect(r.lang).toBe('pcm');
    expect(r.unclear).toEqual(['the water number']);
    expect(r.entries).toEqual([
      { houseLabel: 'House 2', dead: 5, feedBags: 4, feedKg: null, waterLitres: null, eggs: 1240, notes: null }
    ]);
  });

  it('survives a broken response', () => {
    expect(normaliseParse(null)).toEqual({ entries: [], lang: 'en', unclear: [] });
  });
});

describe('WhatsApp health (outage rules)', () => {
  const ok: Health = { status: 'ok', consecutiveFailures: 0, downSince: null, alertedAt: null };
  const t = (h: number) => new Date(Date.UTC(2026, 11, 10, h)).toISOString();

  it('sorts Meta errors into blocking, service and recipient', () => {
    expect(classifyFailure(200)).toBe('blocking'); // "API access blocked", 10 Dec 2026
    expect(classifyFailure(190)).toBe('blocking');
    expect(classifyFailure(368)).toBe('blocking');
    expect(classifyFailure(131026)).toBe('recipient');
    expect(classifyFailure(131056)).toBe('recipient');
    expect(classifyFailure(131000)).toBe('service');
    expect(classifyFailure(null)).toBe('service');
  });

  it('goes down at once on a blocking error, and says what Meta said', () => {
    const r = nextHealth(ok, { ok: false, kind: 'blocking', at: t(17) });
    expect(r.transition).toBe('went_down');
    expect(r.health).toMatchObject({ status: 'down', downSince: t(17) });
    const text = downAlert({ code: 200, subcode: 5258005, message: 'API access blocked.' }, t(17));
    expect(text).toContain('DOWN');
    expect(text).toContain('API access blocked. (code 200, 5258005)');
    expect(text).toContain('Business Support Home');
  });

  it('needs 3 service failures in a row, and a success resets the count', () => {
    let h = ok;
    for (let i = 0; i < 2; i++) h = nextHealth(h, { ok: false, kind: 'service', at: t(9) }).health;
    expect(h.status).toBe('ok');
    h = nextHealth(h, { ok: true, via: 'send', at: t(9) }).health;
    expect(h.consecutiveFailures).toBe(0);
    for (let i = 0; i < 2; i++) h = nextHealth(h, { ok: false, kind: 'service', at: t(10) }).health;
    const third = nextHealth(h, { ok: false, kind: 'service', at: t(10) });
    expect(third.transition).toBe('went_down');
  });

  it('ignores problems with one person', () => {
    let h = ok;
    for (let i = 0; i < 5; i++) h = nextHealth(h, { ok: false, kind: 'recipient', at: t(9) }).health;
    expect(h).toEqual(ok);
  });

  it('reminds every 6 hours while down, and only once per window', () => {
    const down = nextHealth(ok, { ok: false, kind: 'blocking', at: t(0) }).health;
    expect(nextHealth(down, { ok: false, kind: 'blocking', at: t(5) }).transition).toBe(null);
    const r = nextHealth(down, { ok: false, kind: 'blocking', at: t(6) });
    expect(r.transition).toBe('still_down_remind');
    expect(nextHealth(r.health, { ok: false, kind: 'blocking', at: t(7) }).transition).toBe(null);
  });

  it('recovers on a successful send, but not on a health check while sends still fail', () => {
    const down = nextHealth(ok, { ok: false, kind: 'blocking', at: t(0) }).health;
    expect(nextHealth(down, { ok: true, via: 'health_check', at: t(1), failedSendInLastHour: true }).transition).toBe(null);
    expect(nextHealth(down, { ok: true, via: 'health_check', at: t(1), failedSendInLastHour: false }).transition).toBe('recovered');
    const back = nextHealth(down, { ok: true, via: 'send', at: t(3) });
    expect(back).toEqual({ health: ok, transition: 'recovered' });
    expect(recoveredAlert(t(0), t(3), 12)).toBe('✅ FamodFarmer WhatsApp is back after 3 h. 12 messages were not sent while it was down.');
    expect(recoveredAlert(t(0), t(0), 1)).toBe('✅ FamodFarmer WhatsApp is back after 0 min. 1 message was not sent while it was down.');
  });

  it('writes durations plainly', () => {
    expect(duration(t(0), t(0))).toBe('0 min');
    expect(duration('2026-12-10T17:05:00Z', '2026-12-16T15:45:00Z')).toBe('5 days 22 h');
  });
});
