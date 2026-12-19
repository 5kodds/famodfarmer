// Service health: deciding when WhatsApp counts as "down", and what the team is told.
// Background: on 10 Dec 2026 Meta blocked the app's API access ("API access blocked", code 200). Every send and
// every incoming message failed for 6 days and nobody knew. These rules make that impossible to miss.
// Pure TypeScript: runs in Deno, the browser and Vitest.

/** What a failed WhatsApp call says about the service as a whole. */
export type FailureKind =
  /** Access, account or number problem: nothing will get through until someone fixes it on Meta's side. */
  | 'blocking'
  /** Could be a blip (network, Meta having a bad minute). Counts towards "down" after a few in a row. */
  | 'service'
  /** About one person or one message (they blocked us, bad media, sending too fast to them). Not an outage. */
  | 'recipient';

/** A run of this many 'service' failures, with no success in between, means WhatsApp is down. */
export const FAILURES_BEFORE_DOWN = 3;
/** While still down, remind the team this often. */
export const REMIND_EVERY_HOURS = 6;

// Meta Cloud API error codes: https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes
const BLOCKING = new Set([
  3, // capability or permissions issue
  10, // permission not granted or removed
  190, // access token expired or invalid
  368, // account restricted or disabled for a policy violation
  131005, // access denied
  131031, // business account locked
  131042, // payment problem on the business account
  133010 // phone number not registered
]);
const RECIPIENT = new Set([
  100, // bad parameter in one request
  131008, 131009, // required or invalid parameter
  131026, // message undeliverable to this person
  131047, // more than 24 hours since they last wrote: needs a template
  131051, // unsupported message type
  131052, 131053, // media download or upload problem
  131056 // sending to the same person too fast
]);

export function classifyFailure(code: number | null): FailureKind {
  if (code === null) return 'service'; // network error or no JSON: say nothing yet, but count it
  if (BLOCKING.has(code) || (code >= 200 && code <= 299)) return 'blocking';
  if (RECIPIENT.has(code)) return 'recipient';
  return 'service';
}

export interface Health {
  status: 'ok' | 'down';
  consecutiveFailures: number;
  downSince: string | null;
  alertedAt: string | null;
}

export type Observation =
  | { ok: true; via: 'send' | 'health_check'; at: string; failedSendInLastHour?: boolean }
  | { ok: false; kind: FailureKind; at: string };

export type Transition = 'went_down' | 'recovered' | 'still_down_remind' | null;

/**
 * The next health state after one observation, and whether to tell the team.
 * A successful send always means "up". A passing health check only does if no send failed in the last hour,
 * so a health check that passes while sends still fail can't hide an outage.
 */
export function nextHealth(h: Health, o: Observation): { health: Health; transition: Transition } {
  if (o.ok) {
    const trusted = o.via === 'send' || !o.failedSendInLastHour;
    if (h.status === 'down' && trusted) {
      return { health: { status: 'ok', consecutiveFailures: 0, downSince: null, alertedAt: null }, transition: 'recovered' };
    }
    if (h.status === 'down') return { health: h, transition: remindDue(h, o.at) ? 'still_down_remind' : null };
    return { health: { ...h, consecutiveFailures: 0 }, transition: null };
  }
  if (o.kind === 'recipient') return { health: h, transition: null };
  const failures = h.consecutiveFailures + 1;
  if (h.status === 'ok' && (o.kind === 'blocking' || failures >= FAILURES_BEFORE_DOWN)) {
    return { health: { status: 'down', consecutiveFailures: failures, downSince: o.at, alertedAt: o.at }, transition: 'went_down' };
  }
  if (h.status === 'down' && remindDue(h, o.at)) {
    return { health: { ...h, consecutiveFailures: failures, alertedAt: o.at }, transition: 'still_down_remind' };
  }
  return { health: { ...h, consecutiveFailures: failures }, transition: null };
}

function remindDue(h: Health, at: string): boolean {
  const last = h.alertedAt ?? h.downSince;
  return !!last && Date.parse(at) - Date.parse(last) >= REMIND_EVERY_HOURS * 3600 * 1000;
}

/** "3 h 20 min", "45 min", "2 days 4 h". */
export function duration(fromIso: string, toIso: string): string {
  const mins = Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60000));
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (days) return `${days} ${days === 1 ? 'day' : 'days'}${hours ? ` ${hours} h` : ''}`;
  if (hours) return `${hours} h${m ? ` ${m} min` : ''}`;
  return `${m} min`;
}

export interface FailureDetail {
  code: number | null;
  subcode: number | null;
  message: string | null;
}

/** For the team, not for farmers: what broke, the error Meta gave, and where to look first. */
export function downAlert(d: FailureDetail, at: string): string {
  const error = d.code === null ? 'no answer from Meta (network)' : `${d.message ?? 'error'} (code ${d.code}${d.subcode ? `, ${d.subcode}` : ''})`;
  const where = classifyFailure(d.code) === 'blocking'
    ? 'Check the Meta app dashboard, WhatsApp Manager and Business Support Home for a restriction.'
    : 'May be a blip on Meta\'s side. Check metastatus.com/whatsapp-business-api.';
  return [
    '⚠️ FamodFarmer WhatsApp is DOWN',
    `Since ${at.slice(0, 16).replace('T', ' ')} UTC. Messages, reminders and sign-in codes are not going out.`,
    `Meta says: ${error}`,
    where
  ].join('\n');
}

const messages = (n: number) => (n === 1 ? '1 message' : `${n} messages`);

export function stillDownAlert(downSince: string, now: string, failedSends: number): string {
  return `⚠️ FamodFarmer WhatsApp still down: ${duration(downSince, now)} so far, ${messages(failedSends)} not sent.`;
}

export function recoveredAlert(downSince: string, now: string, failedSends: number): string {
  return `✅ FamodFarmer WhatsApp is back after ${duration(downSince, now)}. ${messages(failedSends)} ${failedSends === 1 ? 'was' : 'were'} not sent while it was down.`;
}
