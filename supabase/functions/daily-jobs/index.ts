// Runs every hour (pg_cron, see README). For each farm, on the farm's own clock:
//  - at the reminder time: remind farm hands to log, and warn owners about vaccinations due today or tomorrow (F6, F9)
//  - two hours later: alert owners about houses with no log today (F6)
/// <reference path="../_shared/edge-runtime.d.ts" />
import { farmDate } from '../_shared/core/bot.ts';
import { missedLogAlert, vaccinationDueAlert } from '../_shared/core/alerts.ts';
import * as say from '../_shared/core/messages.ts';
import type { AlertDraft } from '../_shared/core/types.ts';
import { serviceClient } from '../_shared/supabase-store.ts';
import { whatsappChannel } from '../_shared/whatsapp.ts';

const MISSED_LOG_DELAY_HOURS = 2;

const db = serviceClient();
const channel = whatsappChannel(db);

function localHour(now: Date, tz: string): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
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
    await channel.notify(o.phone, say.ownerAlert(a), { name: 'ff_alert', params: [a.title, a.body] });
  }
  return fresh.length;
}

async function runFarm(farm: { id: string; timezone: string; reminder_time: string }, now: Date) {
  const hour = localHour(now, farm.timezone);
  const reminderHour = Number(farm.reminder_time.slice(0, 2));
  const today = farmDate(now, farm.timezone);
  const result = { farm: farm.id, reminders: 0, alerts: 0 };

  if (hour === reminderHour) {
    const { data: hands } = await db.from('farm_members').select('name, phone, lang')
      .eq('farm_id', farm.id).eq('role', 'hand').eq('gets_reminders', true);
    for (const h of hands ?? []) {
      const first = h.name.split(' ')[0];
      await channel.notify(h.phone, say.reminder(h.lang, first), { name: 'ff_log_reminder', params: [first] });
      result.reminders++;
    }

    const { data: due } = await db.from('vaccinations')
      .select('name, due_date, flocks!inner(house_id, status, houses!inner(name))')
      .eq('farm_id', farm.id).is('done_at', null).in('due_date', [today, addDays(today, 1)]);
    const drafts = (due ?? [])
      .filter((v: any) => v.flocks.status === 'active')
      .map((v: any) => vaccinationDueAlert(v.flocks.house_id, v.flocks.houses.name, v.name, v.due_date === today ? 'today' : 'tomorrow'));
    result.alerts += await alertOwners(farm.id, today, drafts);
  }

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
  const { data: farms, error } = await db.from('farms').select('id, timezone, reminder_time');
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
  return Response.json({ ran_at: now.toISOString(), results });
});
