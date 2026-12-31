// Loads the owner's farm from Supabase and keeps the last copy on the phone,
// so the dashboard still opens with the last numbers when there is no signal.
import { supabase } from './supabase.ts';
import type { AlertRow, Dashboard, FlockRow, LogRow, MemberRow, Role, VaccineRow } from './types.ts';

const CACHE_KEY = 'ff-dashboard';
const DAYS = 30;

export function cachedDashboard(): Dashboard | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    // Copies saved before vaccines existed don't have the list.
    return raw ? ({ vaccines: [], ...JSON.parse(raw) } as Dashboard) : null;
  } catch {
    return null;
  }
}

function cache(d: Dashboard) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(d));
  } catch {
    /* storage full or blocked: the app still works, just without the offline copy */
  }
}

export function clearCache() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* nothing to clear */
  }
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** The columns a log row needs, with who logged it. */
export const LOG_COLUMNS = 'house_id, log_date, dead, feed_bags, feed_kg, water_litres, eggs, notes, source, updated_at, farm_members(name)';

const VACCINE_COLUMNS =
  'id, flock_id, name, due_date, repeat_weeks, given_on, batch, note, flocks!inner(house_id, status), farm_members(name)';

// deno-lint-ignore no-explicit-any
export function toLogRow(x: any): LogRow {
  return {
    houseId: x.house_id, date: x.log_date, dead: num(x.dead), feedBags: num(x.feed_bags), feedKg: num(x.feed_kg),
    waterLitres: num(x.water_litres), eggs: num(x.eggs), notes: x.notes, source: x.source,
    loggedBy: x.farm_members?.name ?? null, updatedAt: x.updated_at
  };
}

/** First day the dashboard loads logs for; older ones are fetched month by month on the Records page. */
export function loadedSince(now = Date.now()): string {
  return new Date(now - DAYS * 86400000).toISOString().slice(0, 10);
}

/** Null when the signed-in person isn't on any farm yet. */
export async function loadDashboard(): Promise<Dashboard | null> {
  if (!supabase) throw new Error('No backend configured');
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error('Not signed in');

  // Link this phone number to any farm that lists it (first sign-in, or a farm added later).
  await supabase.rpc('claim_memberships');

  const { data: mine, error: e1 } = await supabase
    .from('farm_members').select('farm_id, role').eq('user_id', userId).order('created_at').limit(1);
  if (e1) throw e1;
  if (!mine?.length) return null;
  const farmId = mine[0].farm_id as string;
  const myRole = mine[0].role as Role;

  const since = loadedSince();
  const [farm, houses, flocks, logs, alerts, members, totals, toGive, given] = await Promise.all([
    supabase.from('farms').select('*').eq('id', farmId).single(),
    supabase.from('houses').select('id, name, sort').eq('farm_id', farmId).order('sort').order('name'),
    supabase.from('flocks').select('id, house_id, kind, breed, start_date, birds_start').eq('farm_id', farmId).eq('status', 'active'),
    supabase.from('daily_logs')
      .select(LOG_COLUMNS)
      .eq('farm_id', farmId).gte('log_date', since).order('log_date', { ascending: false }),
    supabase.from('alerts').select('*').eq('farm_id', farmId).order('created_at', { ascending: false }).limit(100),
    supabase.from('farm_members').select('id, name, phone, role, lang, gets_reminders, gets_alerts, user_id').eq('farm_id', farmId).order('role').order('name'),
    supabase.from('flock_totals').select('flock_id, dead_total'),
    // Everything still to give, apart from the history, so a long history can never push out an overdue one.
    supabase.from('vaccinations').select(VACCINE_COLUMNS)
      .eq('farm_id', farmId).eq('flocks.status', 'active').is('given_on', null),
    supabase.from('vaccinations').select(VACCINE_COLUMNS)
      .eq('farm_id', farmId).not('given_on', 'is', null).order('given_on', { ascending: false }).limit(300)
  ]);
  for (const r of [farm, houses, flocks, logs, alerts, members, totals, toGive, given]) if (r.error) throw r.error;
  const deadTotal = new Map((totals.data ?? []).map((t) => [t.flock_id as string, Number(t.dead_total)]));

  const f = farm.data!;
  const d: Dashboard = {
    farm: {
      id: f.id, name: f.name, location: f.location, timezone: f.timezone,
      reminderTime: String(f.reminder_time).slice(0, 5), feedBagKg: Number(f.feed_bag_kg)
    },
    houses: houses.data ?? [],
    flocks: (flocks.data ?? []).map((x): FlockRow => ({
      id: x.id, houseId: x.house_id, kind: x.kind, breed: x.breed, startDate: x.start_date, birdsStart: x.birds_start,
      deadTotal: deadTotal.get(x.id) ?? 0
    })),
    logs: (logs.data ?? []).map(toLogRow),
    alerts: (alerts.data ?? []).map((x): AlertRow => ({
      id: x.id, houseId: x.house_id, kind: x.kind, severity: x.severity, title: x.title, body: x.body,
      date: x.log_date, status: x.status, handledNote: x.handled_note, createdAt: x.created_at
    })),
    // deno-lint-ignore no-explicit-any
    vaccines: [...(toGive.data ?? []), ...(given.data ?? [])].map((x: any): VaccineRow => ({
      id: x.id, flockId: x.flock_id, houseId: x.flocks.house_id, name: x.name, dueDate: x.due_date, repeatWeeks: x.repeat_weeks,
      givenOn: x.given_on, batch: x.batch, note: x.note, recordedBy: x.farm_members?.name ?? null
    })),
    members: (members.data ?? []).map((x): MemberRow => ({
      id: x.id, name: x.name, phone: x.phone, role: x.role, lang: x.lang,
      getsReminders: x.gets_reminders, getsAlerts: x.gets_alerts, isMe: x.user_id === userId
    })),
    myRole,
    syncedAt: new Date().toISOString(),
    demo: false
  };
  cache(d);
  return d;
}

export async function markAlertHandled(alertId: string, note: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('handle_alert', { alert_id: alertId, note });
  if (error) throw error;
}
