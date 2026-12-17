// Keeps the WhatsApp health row up to date and tells the team (Telegram and email) when WhatsApp goes down, stays down,
// or comes back. Rules live in core/ops.ts. Nothing here may throw into the caller: a broken monitor must never
// stop a farm hand's message from being handled.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  classifyFailure, downAlert, nextHealth, recoveredAlert, stillDownAlert,
  type FailureDetail, type Health, type Observation, type Transition
} from './core/ops.ts';

export type HealthSource = 'whatsapp-webhook' | 'daily-jobs' | 'auth-whatsapp-code' | 'app-log';

export type WhatsAppResult =
  | { ok: true; via: 'send' | 'health_check' }
  | ({ ok: false; via: 'send' | 'health_check' } & FailureDetail);

interface Row {
  status: 'ok' | 'down';
  consecutive_failures: number;
  down_since: string | null;
  alerted_at: string | null;
  version: number;
}

const toHealth = (r: Row): Health => ({
  status: r.status, consecutiveFailures: r.consecutive_failures, downSince: r.down_since, alertedAt: r.alerted_at
});

/** Record one WhatsApp call's outcome. Safe to call after every send. */
export async function reportWhatsApp(db: SupabaseClient, result: WhatsAppResult, source: HealthSource): Promise<void> {
  try {
    await record(db, result, source);
  } catch (e) {
    console.error('health report failed', (e as Error).message);
  }
}

async function record(db: SupabaseClient, result: WhatsAppResult, source: HealthSource) {
  const at = new Date().toISOString();
  if (!result.ok) {
    await db.from('service_events').insert({
      kind: result.via === 'send' ? 'send_failed' : 'health_check_failed', source,
      failure_kind: classifyFailure(result.code), code: result.code, subcode: result.subcode,
      detail: result.message?.slice(0, 300) ?? null
    });
  }

  // Two sends can fail at the same moment: the version check makes sure only one of them moves the state.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row, error } = await db.from('service_health')
      .select('status, consecutive_failures, down_since, alerted_at, version').eq('service', 'whatsapp').single<Row>();
    if (error || !row) throw new Error(`read health: ${error?.message ?? 'no row'}`);

    // The usual case: a send worked and all is well. No write.
    if (result.ok && row.status === 'ok' && row.consecutive_failures === 0) return;

    const obs: Observation = result.ok
      ? { ok: true, via: result.via, at, failedSendInLastHour: result.via === 'health_check' ? await failedSendInLastHour(db) : false }
      : { ok: false, kind: classifyFailure(result.code), at };
    const { health, transition } = nextHealth(toHealth(row), obs);

    const update: Record<string, unknown> = {
      status: health.status, consecutive_failures: health.consecutiveFailures, down_since: health.downSince,
      alerted_at: transition === 'still_down_remind' ? at : health.alertedAt, version: row.version + 1, updated_at: at
    };
    if (result.ok) update.last_ok_at = at;
    const { data: won } = await db.from('service_health').update(update)
      .eq('service', 'whatsapp').eq('version', row.version).select('service');
    if (!won?.length) continue; // someone else moved it first: read again

    if (transition) await announce(db, transition, row.down_since ?? at, at, result);
    return;
  }
}

async function failedSendInLastHour(db: SupabaseClient): Promise<boolean> {
  const since = new Date(Date.now() - 65 * 60 * 1000).toISOString();
  const { count } = await db.from('service_events').select('id', { count: 'exact', head: true })
    .eq('kind', 'send_failed').neq('failure_kind', 'recipient').gte('created_at', since);
  return (count ?? 0) > 0;
}

async function announce(db: SupabaseClient, t: NonNullable<Transition>, downSince: string, at: string, result: WhatsAppResult) {
  let text: string;
  if (t === 'went_down') {
    text = downAlert(result.ok ? { code: null, subcode: null, message: null } : result, at);
  } else {
    const { count } = await db.from('service_events').select('id', { count: 'exact', head: true })
      .eq('kind', 'send_failed').neq('failure_kind', 'recipient').gte('created_at', downSince);
    text = t === 'recovered' ? recoveredAlert(downSince, at, count ?? 0) : stillDownAlert(downSince, at, count ?? 0);
  }
  await db.from('service_events').insert({ kind: t });
  const sent = await tellTeam(text);
  if (!sent) await db.from('service_events').insert({ kind: 'team_alert_failed', detail: t });
}

/**
 * Tells the team on every channel that's set up: Telegram (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID) and email
 * (RESEND_API_KEY, ALERT_EMAIL). Both are tried, so one broken channel can't hide an outage. Returns true when at
 * least one got through.
 */
export async function tellTeam(text: string): Promise<boolean> {
  const [telegram, email] = await Promise.all([tellTelegram(text), tellEmail(text)]);
  return telegram || email;
}

/** Tries 3 times: Telegram sometimes drops the first connection from Supabase. Never logs the URL (it holds the token). */
async function tellTelegram(text: string): Promise<boolean> {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN')?.trim();
  const chat = Deno.env.get('TELEGRAM_CHAT_ID')?.trim();
  if (!token || !chat) {
    console.error('Telegram alert not sent: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID missing');
    return false;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true })
      });
      const json = await res.json().catch(() => ({}));
      if (json?.ok) return true;
      console.error('Telegram alert refused', res.status, json?.description ?? '');
      if (res.status < 500 && res.status !== 429) return false; // a bad token or chat won't fix itself
    } catch (e) {
      console.error('Telegram alert network error', (e as Error).name); // not the message: it contains the URL
    }
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  return false;
}

/**
 * Email through Resend. Until FamodFarmer has its own domain, Resend's shared sender (onboarding@resend.dev) only
 * delivers to the address the Resend account was opened with, so open it with ALERT_EMAIL.
 */
async function tellEmail(text: string): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY')?.trim();
  const to = Deno.env.get('ALERT_EMAIL')?.trim();
  if (!key || !to) return false; // email is optional
  const from = Deno.env.get('ALERT_EMAIL_FROM')?.trim() || 'FamodFarmer alerts <onboarding@resend.dev>';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject: text.split('\n')[0].replace(/^[⚠️✅\s]+/u, ''), text })
      });
      if (res.ok) return true;
      const json = await res.json().catch(() => ({}));
      console.error('email alert refused', res.status, json?.message ?? '');
      if (res.status < 500 && res.status !== 429) return false;
    } catch (e) {
      console.error('email alert network error', (e as Error).name);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}
