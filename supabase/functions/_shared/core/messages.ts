// Everything the bot says, in English and Nigerian Pidgin.
// Brand rules: short (at most 3 lines on a phone), numbers first, always the next step,
// at most one emoji (✅ saved, 👋 hello, ⚠️ alert), never a diagnosis or a drug dose.
import type { AlertDraft, Lang, LogFields, MatchedEntry } from './types.ts';

const fmt = (n: number) => n.toLocaleString('en-NG', { maximumFractionDigits: 1 });

/** "5 dead, 4 bags feed, 310 eggs". Fields that weren't mentioned are left out; 0 is said as 0. */
export function describeFields(f: LogFields, lang: Lang): string {
  const parts: string[] = [];
  if (f.dead !== null) parts.push(`${fmt(f.dead)} dead`);
  if (f.feedBags !== null) parts.push(`${fmt(f.feedBags)} ${f.feedBags === 1 ? 'bag' : 'bags'} feed`);
  if (f.feedKg !== null) parts.push(`${fmt(f.feedKg)} kg feed`);
  if (f.waterLitres !== null) parts.push(`${fmt(f.waterLitres)} L water`);
  if (f.eggs !== null) parts.push(`${fmt(f.eggs)} eggs`);
  if (parts.length === 0) return lang === 'pcm' ? 'no number' : 'no numbers';
  return parts.join(', ');
}

/** The read-back the farm hand confirms with 1 or fixes with 2. */
/** `farmName` comes first when the sender is on more than one farm, so they can see which farm it's for. */
export function readBack(entries: MatchedEntry[], lang: Lang, unclear: string[] = [], farmName: string | null = null): string {
  const lines = entries.map((e, i) => {
    const note = e.notes ? ` (${e.notes.trim().replace(/[.!\s]+$/, '')})` : '';
    const farm = farmName && i === 0 ? `${farmName} · ` : '';
    return `${farm}${e.houseName}: ${describeFields(e, lang)}${note}.`;
  });
  if (unclear.length) {
    lines.push(lang === 'pcm' ? `I no hear: ${unclear.join(', ')}.` : `I couldn't catch: ${unclear.join(', ')}.`);
  }
  lines.push(lang === 'pcm' ? 'Na so? Reply 1 Yes, 2 Fix.' : 'Correct? Reply 1 Yes, 2 Fix.');
  return lines.join('\n');
}

/** `ownersTold` is false when nobody else gets the alert, e.g. the owner logged it themselves. */
export function saved(lang: Lang, alerts: AlertDraft[], ownersTold = true): string {
  if (alerts.length === 0) return lang === 'pcm' ? 'Saved ✅ Thank you.' : 'Saved ✅ Thank you.';
  const worst = alerts[0];
  if (lang === 'pcm') {
    const pcm: Record<string, string> = {
      mortality_high: `Death for ${worst.houseName} pass normal.`,
      feed_drop: `Feed for ${worst.houseName} don drop.`,
      eggs_drop: `Egg for ${worst.houseName} don drop.`
    };
    return `Saved ✅ ${pcm[worst.kind] ?? `${worst.title}.`} ${ownersTold ? 'I don tell Oga.' : 'E dey for Alerts page.'}`;
  }
  return `Saved ✅ ${worst.title}. ${ownersTold ? "I've told the owner." : "It's on the Alerts page."}`;
}

export function askFix(lang: Lang): string {
  return lang === 'pcm'
    ? 'Okay. Send the correct numbers again, voice note or text.'
    : 'Okay. Send the correct numbers again, by voice note or text.';
}

export function discarded(lang: Lang): string {
  return lang === 'pcm' ? 'I don cancel am. Send am again when you ready.' : "Cancelled. Send it again when you're ready.";
}

export function askHouse(lang: Lang, houseNames: string[], label: string | null): string {
  const list = houseNames.join(', ');
  if (lang === 'pcm') {
    return label
      ? `Which pen be "${label}"? Your pens na ${list}. Send am again with the pen name.`
      : `Which pen be this? Your pens na ${list}. Send am again with the pen name.`;
  }
  return label
    ? `Which pen is "${label}"? Your pens are ${list}. Please send it again with the pen name.`
    : `Which pen is this for? Your pens are ${list}. Please send it again with the pen name.`;
}

export function nothingFound(lang: Lang): string {
  return lang === 'pcm'
    ? 'I no see any number. Tell me the pen, how many die, feed and eggs. Example: "Pen 2, 5 die, 4 bags feed, 310 eggs."'
    : 'I couldn\'t find any numbers. Say the pen, deaths, feed and eggs. Example: "Pen 2, 5 dead, 4 bags feed, 310 eggs."';
}

export function couldNotHear(lang: Lang): string {
  return lang === 'pcm'
    ? "I no fit hear the voice note well. Abeg send am again, or type the numbers."
    : "I couldn't hear that voice note clearly. Please send it again, or type the numbers.";
}

export function photoSaved(lang: Lang): string {
  return lang === 'pcm'
    ? 'Photo don save ✅ Send voice note to talk wetin the photo show.'
    : 'Photo saved ✅ Send a voice note to say what it shows.';
}

/** Where farms sign up. */
export const APP_URL = 'https://5kodds.github.io/famodfarmer/';

/**
 * The first reply to a number that isn't on a farm yet, usually someone who just sent "hi" to start setting one up.
 * Their "hi" is what lets us send them a sign-in code for the next 24 hours, so the link (with their number filled
 * in) says to come back today.
 */
export function unknownNumber(phone: string): string {
  return '👋 Welcome to FamodFarmer. Your sign-up has started.\n' +
    `Open this link today and tap Send code. Your code will come here: ${APP_URL}?phone=${phone.replace(/\D/g, '')}\n` +
    'Work on a farm? Ask your farm owner to add this number.';
}

/** The sign-in hook's answer to a new number that hasn't messaged the bot in the last 24 hours. */
export function messageUsFirst(): string {
  return 'First send "hi" to FamodFarmer on WhatsApp and wait for our welcome message. Then tap Send code again.';
}

/** The sign-in hook's answer while WhatsApp is down (health.ts), instead of a code that would never arrive. */
export function whatsappDown(): string {
  return "WhatsApp isn't working for us right now, so we can't send codes. We're fixing it, and your farm records are safe. Please try again later.";
}

/** `farmName` is added for someone on more than one farm; each farm sends its own reminder. */
export function reminder(lang: Lang, name: string | null, farmName: string | null = null): string {
  const who = name ? ` ${name}` : '';
  const where = farmName ? ` for ${farmName}` : '';
  return lang === 'pcm'
    ? `Good evening${who} 👋 Time to log today${where}. Send one voice note: pen, how many die, feed and eggs.`
    : `Good evening${who} 👋 Time to log today${where}. Send one voice note: pen, deaths, feed and eggs.`;
}

/** Asked when someone on more than one farm sends something that could be for either. */
export function askFarm(lang: Lang, farmNames: string[]): string {
  const list = farmNames.map((n, i) => `${i + 1} ${n}`).join(', ');
  return lang === 'pcm' ? `Which farm be this? Reply ${list}.` : `Which farm is this for? Reply ${list}.`;
}

/** The farm a reply to "Which farm is this for?" picks: its number or its name. Null when it picks none. */
export function pickFarm(text: string, farmNames: string[]): number | null {
  const t = text.trim().toLowerCase().replace(/[.!?,]+$/g, '').replace(/\s+/g, ' ');
  const digit = t.match(/^([1-9])(?:\ufe0f?\u20e3)?$/);
  if (digit) {
    const i = Number(digit[1]) - 1;
    return i < farmNames.length ? i : null;
  }
  if (t.length < 3) return null;
  const key = (s: string) => s.toLowerCase().replace(/\bfarms?\b/g, '').replace(/[^\p{L}\p{N}]/gu, '');
  const k = key(t);
  if (!k) return null;
  const hits = farmNames.map((n, i) => ({ i, n: key(n) })).filter((f) => f.n === k || f.n.startsWith(k) || k.startsWith(f.n));
  return hits.length === 1 ? hits[0].i : null;
}

/**
 * The answer to "hi" (or anything that isn't a log) from someone already on a farm. Farm hands get how to log;
 * owners and managers, who mostly use the app, get the link to sign in.
 */
export function greeting(lang: Lang, name: string, farmNames: string[], role: 'owner' | 'manager' | 'hand'): string {
  const farmName = farmNames.length <= 1 ? (farmNames[0] ?? 'your farm')
    : `${farmNames.slice(0, -1).join(', ')} and ${farmNames[farmNames.length - 1]}`;
  if (role === 'hand') {
    return lang === 'pcm'
      ? `👋 Hello ${name}, you dey for ${farmName}.\nEvery evening I go remind you to send one voice note: pen, how many die, feed and eggs.\nI go read am back make you confirm.`
      : `👋 Hello ${name}, you're on ${farmName}.\nEach evening I'll remind you to send one voice note: pen, deaths, feed and eggs.\nI'll read it back for you to confirm.`;
  }
  return lang === 'pcm'
    ? `👋 Welcome back, ${name}. This number don dey for ${farmName}.\nSign in to see your records and alerts: ${APP_URL}\nTo log, send voice note: pen, how many die, feed and eggs.`
    : `👋 Welcome back, ${name}. This number is already on ${farmName}.\nSign in to see your records and alerts: ${APP_URL}\nTo log, send a voice note: pen, deaths, feed and eggs.`;
}

export function deletionReceived(lang: Lang): string {
  return lang === 'pcm'
    ? 'We don receive am. We go delete your messages, voice notes and details within 30 days, and tell you here when e finish.'
    : "We've received your request. We'll delete your messages, voice notes and details within 30 days and confirm here when it's done.";
}

/** The web app sign-in code, sent on WhatsApp. Numbers first; never stored in our message log. */
export function loginCode(code: string): string {
  return `${code} is your FamodFarmer sign-in code. It expires in 10 minutes.\nDon't share it with anyone, not even someone from FamodFarmer.`;
}

export function notOnAFarm(): string {
  return "This number isn't on a FamodFarmer farm yet. Ask your farm owner to add you.";
}

/** The owner's alert message: what happened, where, and what to do next. */
export function ownerAlert(a: AlertDraft): string {
  return `⚠️ ${a.title}\n${a.body}`;
}

export type ReplyIntent = 'yes' | 'fix' | 'cancel' | 'help' | 'delete' | 'other';

/** Read a short reply to the read-back. Numbered replies work on any phone and in any language. */
export function classifyReply(text: string): ReplyIntent {
  const t = text.trim().toLowerCase().replace(/[.!?,]+$/g, '').replace(/\s+/g, ' ');
  if (/^(1|1️⃣|yes|yeah|yea|yep|ok|okay|correct|na so|e correct|true|confirm|confirmed|👍)( o| sir| ma)?$/.test(t)) return 'yes';
  if (/^(2|2️⃣|fix|no|nope|wrong|e no correct|no be so|change|edit)( o| sir| ma)?$/.test(t)) return 'fix';
  if (/^(cancel|stop|forget it|leave am)$/.test(t)) return 'cancel';
  if (/^(please )?(delete|remove|erase) my (data|details|account|number)( please)?$/.test(t)) return 'delete';
  if (/^(help|hi|hello|good (morning|afternoon|evening)|how far)$/.test(t)) return 'help';
  return 'other';
}

export function cantAnswer(lang: Lang): string {
  return lang === 'pcm'
    ? 'Sorry, I no fit answer that one now. The Records page for the app get every log.'
    : "Sorry, I can't answer that right now. The Records page in the app has every log.";
}
