// Sample farm for demos, interviews and development: "Adeyemi Farms", 3 houses, 30 days of logs.
// The numbers are invented but realistic, and every date is relative to today.
import { farmDate } from '../../supabase/functions/_shared/core/bot.ts';
import { shortDate } from './stats.ts';
import type { AlertRow, Dashboard, LogRow, VaccineRow } from './types.ts';

const TZ = 'Africa/Lagos';

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Small deterministic random numbers, so the sample looks the same on every load. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function demoDashboard(now = new Date()): Dashboard {
  const today = farmDate(now, TZ);
  const r = rng(42);
  const houses = [
    { id: 'h1', name: 'Pen 1', sort: 1 },
    { id: 'h2', name: 'Pen 2', sort: 2 },
    { id: 'h3', name: 'Pen 3', sort: 3 }
  ];
  const flocks = [
    { id: 'f1', houseId: 'h1', kind: 'broiler' as const, breed: 'Cobb 500', startDate: addDays(today, -24), birdsStart: 1500 },
    { id: 'f2', houseId: 'h2', kind: 'layer' as const, breed: 'Isa Brown', startDate: addDays(today, -210), birdsStart: 1500 },
    { id: 'f3', houseId: 'h3', kind: 'layer' as const, breed: 'Lohmann Brown', startDate: addDays(today, -180), birdsStart: 1000 }
  ];

  const logs: LogRow[] = [];
  for (let back = 29; back >= 0; back--) {
    const date = addDays(today, -back);
    for (const f of flocks) {
      if (back === 0 && f.houseId === 'h3') continue; // House 3 hasn't logged yet today
      if (back > 23 && f.kind === 'broiler') continue; // broilers arrived 24 days ago
      const age = f.kind === 'broiler' ? 24 - back : 0;
      let dead = Math.round(r() * 2);
      if (back === 0 && f.houseId === 'h2') dead = 5;
      const feedKg =
        f.kind === 'broiler'
          ? Math.round((f.birdsStart * (20 + age * 4.2)) / 1000 / 25) * 25
          : f.houseId === 'h3' && back === 3
            ? 75
            : Math.round((f.birdsStart * (0.115 + r() * 0.006)) / 25) * 25;
      const eggs = f.kind === 'layer' ? Math.round(f.birdsStart * (0.84 + r() * 0.04) - (back === 0 ? 70 : 0)) : null;
      logs.push({
        houseId: f.houseId,
        date,
        dead,
        feedBags: feedKg / 25,
        feedKg,
        waterLitres: null,
        eggs,
        notes: back === 0 && f.houseId === 'h2' ? 'Some birds look weak, not eating well' : null,
        source: f.houseId === 'h1' ? 'app_form' : 'whatsapp_voice',
        loggedBy: f.houseId === 'h3' ? 'Bola' : 'Musa',
        updatedAt: `${date}T${f.houseId === 'h1' ? '16:42' : '17:02'}:00Z`
      });
    }
  }
  logs.sort((a, b) => (a.date < b.date ? 1 : -1));

  const alerts: AlertRow[] = [
    {
      id: 'a1', houseId: 'h2', kind: 'mortality_high', severity: 'danger',
      title: 'Mortality is up in Pen 2',
      body: '5 dead today. The 7-day average is 1. Check the birds and call your vet today.',
      date: today, status: 'open', handledNote: null, createdAt: `${today}T17:03:00Z`
    },
    {
      id: 'a2', houseId: 'h3', kind: 'feed_drop', severity: 'warning',
      title: 'Feed eaten is down in Pen 3',
      body: '75 kg today against a 7-day average of 115 kg. Birds eating less can be an early sign of trouble. Check feeders, water and the birds.',
      date: addDays(today, -3), status: 'handled', handledNote: 'A feeder line was blocked. Fixed the same evening.',
      createdAt: `${addDays(today, -3)}T17:10:00Z`
    },
    {
      id: 'a3', houseId: 'h1', kind: 'vaccination_due', severity: 'info',
      title: 'Vaccine due tomorrow, Pen 1',
      body: `Gumboro booster on ${shortDate(addDays(today, 1), TZ)}. Get the vaccine and the team ready.`,
      date: today, status: 'open', handledNote: null, createdAt: `${today}T17:00:00Z`
    }
  ];

  // Invented records, not a recommended schedule: real dates come from the farm's vet or hatchery.
  const vaccine = (id: string, flockId: string, houseId: string, name: string, due: number, repeatWeeks: number | null, given: Partial<VaccineRow> = {}): VaccineRow => ({
    id, flockId, houseId, name, dueDate: addDays(today, due), repeatWeeks, givenOn: null, batch: null, note: null, recordedBy: null, ...given
  });
  const vaccines = [
    vaccine('v1', 'f3', 'h3', 'Newcastle (Lasota)', -2, 6),
    vaccine('v2', 'f1', 'h1', 'Gumboro booster', 1, null),
    vaccine('v3', 'f2', 'h2', 'Newcastle (Lasota)', 11, 6),
    vaccine('v4', 'f1', 'h1', 'Gumboro', -10, null, { givenOn: addDays(today, -10), recordedBy: 'Mrs Adeyemi' }),
    vaccine('v5', 'f2', 'h2', 'Newcastle (Lasota)', -31, 6, { givenOn: addDays(today, -31), batch: 'NL-2291', recordedBy: 'Mrs Adeyemi' })
  ];

  // Deaths before the 30 days shown, for the older layer flocks.
  const earlier: Record<string, number> = { f1: 0, f2: 64, f3: 41 };
  const flocksWithTotals = flocks.map((f) => ({
    ...f,
    deadTotal: earlier[f.id] + logs.filter((l) => l.houseId === f.houseId).reduce((s, l) => s + (l.dead ?? 0), 0)
  }));

  return {
    farm: { id: 'demo', name: 'Adeyemi Farms', location: 'Ogun State', timezone: TZ, reminderTime: '18:00', feedBagKg: 25 },
    houses,
    flocks: flocksWithTotals,
    logs,
    alerts,
    vaccines,
    members: [
      { id: 'm1', name: 'Mrs Adeyemi', phone: '2348000000001', role: 'owner', lang: 'en', getsReminders: false, getsAlerts: true, isMe: true },
      { id: 'm2', name: 'Musa', phone: '2348000000002', role: 'hand', lang: 'pcm', getsReminders: true, getsAlerts: false, isMe: false },
      { id: 'm3', name: 'Bola', phone: '2348000000003', role: 'hand', lang: 'en', getsReminders: true, getsAlerts: false, isMe: false }
    ],
    myRole: 'owner',
    syncedAt: `${today}T17:02:00Z`,
    demo: true
  };
}
