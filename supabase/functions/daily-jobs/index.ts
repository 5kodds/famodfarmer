// Runs every hour (pg_cron, see README). For each farm, on the farm's own clock:
//  - at 07:00: remind owners about vaccines coming up, due or overdue (F8, F9)
//  - at the reminder time: remind farm hands to log (F6)
//  - two hours later: alert owners about houses with no log today (F6)
//  - Monday at 08:00: the weekly summary for owners and managers (F10)
// It also asks Meta every hour whether WhatsApp can send, so an outage is caught even when nothing is due (health.ts).
/// <reference path="../_shared/edge-runtime.d.ts" />
import { farmDate } from '../_shared/core/bot.ts';
import { missedLogAlert } from '../_shared/core/alerts.ts';
import { REMIND_DAYS, VACCINE_REMINDER_HOUR, vaccineAlerts } from '../_shared/core/vaccines.ts';
import * as say from '../_shared/core/messages.ts';
import { weeklySummary, type SummaryLog } from '../_shared/core/summary.ts';
import type { AlertDraft } from '../_shared/core/types.ts';
import { serviceClient } from '../_shared/supabase-store.ts';
import { checkWhatsApp, whatsappChannel } from '../_shared/whatsapp.ts';

const MISSED_LOG_DELAY_HOURS = 2;
const WEEKLY_SUMMARY_DAY = 'Mon';
const WEEKLY_SUMMARY_HOUR = 8;

const db = serviceClient();
const channel = whatsappChannel(db, 'daily-jobs');

function localHour(now: Date, tz: string): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
}

function localWeekday(now: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short' }).format(now);
}

/** Last week's summary to owners and managers who get alerts. Returns how many it went to. */
async function sendWeeklySummary(farm: { id: string; feed_bag_kg: number }, today: string): Promise<number> {
  const weekEnd = addDays(today, -1);
  // Claim the week first: a second run for the same week stops here.
  const { data: claimed, error } = await db.from('weekly_summaries')
    .upsert({ farm_id: farm.id, week_end: weekEnd }, { onConflict: 'farm_id,week_end', ignoreDuplicates: true })
    .select('farm_id');
  if (error) throw new Error(`weekly summary claim: ${error.message}`);
  if (!claimed?.length) return 0;

  const [{ data: flocks }, { data: logs }, { data: owners }] = await Promise.all([
    db.from('flocks').select('kind, house_id, houses!inner(name)').eq('farm_id', farm.id).eq('status', 'active'),
    db.from('daily_logs').select('house_id, log_date, dead, feed_bags, feed_kg, eggs')
      .eq('farm_id', farm.id).gte('log_date', addDays(weekEnd, -13)).lte('log_date', weekEnd),
    db.from('farm_members').select('phone').eq('farm_id', farm.id).in('role', ['owner', 'manager']).eq('gets_alerts', true)
  ]);
  const houses = (flocks ?? []).map((f: any) => ({ id: f.house_id, name: f.houses.name, kind: f.kind }));
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const rows: SummaryLog[] = (logs ?? []).map((l) => ({
    houseId: l.house_id, date: l.log_date, dead: num(l.dead), feedBags: num(l.feed_bags), feedKg: num(l.feed_kg), eggs: num(l.eggs)
  }));
  const s = weeklySummary(houses, rows, weekEnd, Number(farm.feed_bag_kg));
  for (const o of owners ?? []) await channel.notify(o.phone, s.text, { name: 'ff_weekly_summary', params: s.params }, farm.id);
  await db.from('weekly_summaries').update({ sent_to: owners?.length ?? 0 }).eq('farm_id', farm.id).eq('week_end', weekEnd);
  return owners?.length ?? 0;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function alertOwners(farmId: string, logDate: string, drafts: AlertDraft[]) {
  if (!drafts.length) return 0;
  const { data: created } = await db.from('alerts').upsert(
    drafts.map((a) => ({ farm_id: farmId, house_id: a.houseId, kind: a.kind, severity: a.severity, title: a.title, body: a.body, log_date: logDate })),
    { onConflict: 'house_id,kind,log_date', ignoreDuplicates: true }
  ).select('house_id, kind');
  const fresh = drafts.filter((a) => (created ?? []).some((c) => c.house_id === a.houseId && c.kind === a.kind));
  if (!fresh.length) return 0;
  const { data: owners } = await db.from('farm_members').select('phone')
    .eq('farm_id', farmId).in('role', ['owner', 'manager']).eq('gets_alerts', true);
  for (const o of owners ?? []) for (const a of fresh) {
    await channel.notify(o.phone, say.ownerAlert(a), { name: 'ff_alert', params: [a.title, a.body] }, farmId);
  }
  return fresh.length;
}

/** Reminds owners and managers about vaccines, one message per pen. Returns how many were new. */
async function remindVaccines(farmId: string, today: string): Promise<number> {
  const { data, error } = await db.from('vaccinations')
    .select('name, due_date, flocks!inner(house_id, status, houses!inner(name))')
    .eq('farm_id', farmId).eq('flocks.status', 'active').is('done_at', null)
    .in('due_date', REMIND_DAYS.map((d) => addDays(today, d)));
  if (error) throw new Error(`vaccines due: ${error.message}`);
  const drafts = vaccineAlerts(
    (data ?? []).map((v: any) => ({ houseId: v.flocks.house_id, houseName: v.flocks.houses.name, name: v.name, dueDate: v.due_date })),
    today
  );
  if (!drafts.length) return 0;
  // Today's reminder takes the place of the pen's earlier ones, so the Alerts page shows one per pen.
  await db.from('alerts')
    .update({ status: 'handled', handled_note: 'Replaced by a newer reminder.', handled_at: new Date().toISOString() })
    .eq('farm_id', farmId).eq('kind', 'vaccination_due').eq('status', 'open').lt('log_date', today)
    .in('house_id', drafts.map((a) => a.houseId));
  return alertOwners(farmId, today, drafts);
}

async function runFarm(farm: { id: string; name: string; timezone: string; reminder_time: string; feed_bag_kg: number }, now: Date) {
  const hour = localHour(now, farm.timezone);
  const reminderHour = Number(farm.reminder_time.slice(0, 2));
  const today = farmDate(now, farm.timezone);
  const result = { farm: farm.id, reminders: 0, alerts: 0, summaries: 0 };

  if (hour === WEEKLY_SUMMARY_HOUR && localWeekday(now, farm.timezone) === WEEKLY_SUMMARY_DAY) {
    result.summaries = await sendWeeklySummary(farm, today);
  }

  if (hour === reminderHour) {
    const { data: hands } = await db.from('farm_members').select('name, phone, lang')
      .eq('farm_id', farm.id).eq('role', 'hand').eq('gets_reminders', true);
    for (const h of hands ?? []) {
      // Someone on more than one farm gets one reminder per farm, each naming its farm. The approved
      // template has one slot (the name), so the farm goes there too: "Kemi (Bello Farms)".
      const { count } = await db.from('farm_members').select('id', { count: 'exact', head: true }).eq('phone', h.phone);
      const farmName = (count ?? 1) > 1 ? farm.name : null;
      const first = h.name.split(' ')[0];
      await channel.notify(h.phone, say.reminder(h.lang, first, farmName),
        { name: 'ff_log_reminder', params: [farmName ? `${first} (${farmName})` : first] }, farm.id);
      result.reminders++;
    }
  }

  if (hour === VACCINE_REMINDER_HOUR) result.alerts += await remindVaccines(farm.id, today);

  if (hour === (reminderHour + MISSED_LOG_DELAY_HOURS) % 24) {
    const { data: flocks } = await db.from('flocks').select('house_id, houses!inner(name)')
      .eq('farm_id', farm.id).eq('status', 'active');
    const { data: logged } = await db.from('daily_logs').select('house_id').eq('farm_id', farm.id).eq('log_date', today);
    const done = new Set((logged ?? []).map((l) => l.house_id));
    const drafts = (flocks ?? [])
      .filter((f: any) => !done.has(f.house_id))
      .map((f: any) => missedLogAlert(f.house_id, f.houses.name));
    result.alerts += await alertOwners(farm.id, today, drafts);
  }
  return result;
}

Deno.serve(async (req) => {
  // The schedule sends a secret kept in the database's Vault; the database checks it.
  const given = req.headers.get('x-cron-secret') ?? '';
  const { data: ok } = given ? await db.rpc('cron_secret_ok', { given }) : { data: false };
  if (ok !== true) return new Response('forbidden', { status: 403 });

  const now = new Date();
  const whatsapp = await checkWhatsApp(db);
  const { data: farms, error } = await db.from('farms').select('id, name, timezone, reminder_time, feed_bag_kg');
  if (error) return new Response(error.message, { status: 500 });

  const results = [];
  for (const f of farms ?? []) {
    try {
      results.push(await runFarm(f, now));
    } catch (e) {
      console.error('daily jobs failed for farm', f.id, e);
      results.push({ farm: f.id, error: String(e) });
    }
  }
  return Response.json({ ran_at: now.toISOString(), whatsapp, results });
});
