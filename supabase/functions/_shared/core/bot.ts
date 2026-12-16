// The WhatsApp conversation (PRD flow 1): voice note or text in, read-back out, "1 Yes / 2 Fix", save, alert.
// The bot talks to the database, WhatsApp and the AI models only through the interfaces below,
// so the whole conversation can be tested with fakes (tests/bot.test.ts) and the providers can be swapped.
import { evaluateHouseDay, feedKg } from './alerts.ts';
import { matchHouse } from './houses.ts';
import { farmFacts, isQuestion, type FactsInput } from './facts.ts';
import { addDays } from './summary.ts';
import * as say from './messages.ts';
import type { AlertDraft, DayLog, House, Lang, MatchedEntry, ParseResult } from './types.ts';

export interface Member {
  id: string;
  farmId: string;
  name: string;
  phone: string;
  role: 'owner' | 'manager' | 'hand';
  lang: Lang;
}

export interface Farm {
  id: string;
  name: string;
  timezone: string;
  feedBagKg: number;
}

export interface Flock {
  id: string;
  kind: 'broiler' | 'layer';
  birdsStart: number;
}

export type Source = 'whatsapp_voice' | 'whatsapp_text' | 'app_form';

export interface Pending {
  id: string;
  status: 'awaiting_confirm' | 'fixing';
  entries: MatchedEntry[];
  lang: Lang;
  logDate: string;
  source: Source;
  transcript: string | null;
}

export interface Store {
  findMember(phone: string): Promise<Member | null>;
  farm(farmId: string): Promise<Farm>;
  houses(farmId: string): Promise<House[]>;
  setMemberLang(memberId: string, lang: Lang): Promise<void>;
  /** The member's latest unresolved entry from the last 24 hours, if any. */
  openPending(memberId: string): Promise<Pending | null>;
  createPending(p: {
    farmId: string; memberId: string; source: Source; rawText: string | null; transcript: string | null;
    parsed: ParseResult; entries: MatchedEntry[]; lang: Lang; logDate: string; replaces: string | null;
  }): Promise<string>;
  setPendingStatus(id: string, status: 'fixing' | 'confirmed' | 'discarded'): Promise<void>;
  activeFlock(houseId: string): Promise<Flock | null>;
  /** Saves (or replaces) the house's log for the day. */
  saveLog(log: {
    farmId: string; houseId: string; flockId: string | null; logDate: string; entry: MatchedEntry;
    feedKg: number | null; source: Source; memberId: string; transcript: string | null;
  }): Promise<void>;
  /** Logs before `beforeDate`, newest first. */
  history(houseId: string, beforeDate: string, days: number): Promise<DayLog[]>;
  deadSinceStart(flockId: string): Promise<number>;
  /** Stores alerts and returns only those that are new (one per house, kind and day). */
  saveAlerts(farmId: string, logDate: string, alerts: AlertDraft[]): Promise<AlertDraft[]>;
  /** Closes the day's "no log" alert for this pen, and log alerts that a corrected log no longer sets off. */
  clearAlerts(houseId: string, logDate: string, keepKinds: string[]): Promise<void>;
  alertRecipients(farmId: string): Promise<{ phone: string; lang: Lang }[]>;
  savePhoto(farmId: string, logDate: string, bytes: Uint8Array, mime: string): Promise<string>;
  /** Records a request to delete this number's data, for a person to carry out (privacy policy: within 30 days). */
  requestDeletion(phone: string, memberId: string | null): Promise<void>;
  /** Pens, active flocks, logs since `since` and open alerts, for answering an owner's question. */
  factsData(farmId: string, since: string): Promise<Omit<FactsInput, 'farmName' | 'today'>>;
  /** Keeps what the voice note was heard as, on the incoming message, so misreads can be checked later. */
  saveTranscript(messageId: string, transcript: string): Promise<void>;
}

export interface Channel {
  /** A free-form reply. Inside WhatsApp's 24-hour window this always delivers. */
  reply(phone: string, text: string): Promise<void>;
  /** A message the farm didn't ask for (alerts, reminders): text inside the window, else an approved template. */
  notify(phone: string, text: string, template: { name: string; params: string[] }): Promise<void>;
  download(mediaId: string): Promise<{ bytes: Uint8Array; mime: string }>;
}

export interface Reader {
  transcribe(audio: Uint8Array, mime: string): Promise<string>;
  parse(text: string, houseNames: string[], today: string): Promise<ParseResult>;
  /** Words a short answer to an owner's question from the farm facts, which code has already worked out. */
  answer(question: string, facts: string, lang: Lang): Promise<string>;
}

export type Inbound = (
  | { phone: string; kind: 'text'; text: string }
  | { phone: string; kind: 'audio'; mediaId: string }
  | { phone: string; kind: 'image'; mediaId: string; caption?: string }
  /** Emoji reactions, read receipts and the like: no reply. */
  | { phone: string; kind: 'reaction' }
  | { phone: string; kind: 'other' }
) & { messageId?: string };

export interface Deps {
  store: Store;
  channel: Channel;
  reader: Reader;
  now?: () => Date;
}

/** Today's date (YYYY-MM-DD) on the farm's clock. */
export function farmDate(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export async function handleInbound(msg: Inbound, deps: Deps): Promise<void> {
  const { store, channel } = deps;
  if (msg.kind === 'reaction') return;
  const member = await store.findMember(msg.phone);

  // Anyone, on a farm or not, can ask for their data to be deleted.
  if (msg.kind === 'text' && say.classifyReply(msg.text) === 'delete') {
    await store.requestDeletion(msg.phone, member?.id ?? null);
    await channel.reply(msg.phone, say.deletionReceived(member?.lang ?? 'en'));
    return;
  }

  if (!member) {
    await channel.reply(msg.phone, say.unknownNumber(msg.phone));
    return;
  }
  const farm = await store.farm(member.farmId);
  const today = farmDate((deps.now ?? (() => new Date()))(), farm.timezone);
  const lang = member.lang;

  if (msg.kind === 'other') {
    await channel.reply(msg.phone, say.greeting(lang, member.name, farm.name, member.role));
    return;
  }

  if (msg.kind === 'image') {
    const media = await channel.download(msg.mediaId);
    await store.savePhoto(farm.id, today, media.bytes, media.mime);
    if (msg.caption && msg.caption.trim()) {
      await readAndAsk(msg.caption, 'whatsapp_text', null, member, farm, today, deps);
    } else {
      await channel.reply(msg.phone, say.photoSaved(lang));
    }
    return;
  }

  if (msg.kind === 'text') {
    const intent = say.classifyReply(msg.text);
    const pending = await store.openPending(member.id);
    if (pending && pending.status === 'awaiting_confirm') {
      if (intent === 'yes') return confirm(pending, member, farm, deps);
      if (intent === 'fix') {
        await store.setPendingStatus(pending.id, 'fixing');
        await channel.reply(msg.phone, say.askFix(pending.lang));
        return;
      }
    }
    if (pending && intent === 'cancel') {
      await store.setPendingStatus(pending.id, 'discarded');
      await channel.reply(msg.phone, say.discarded(pending.lang));
      return;
    }
    if (intent !== 'other') {
      await channel.reply(msg.phone, say.greeting(lang, member.name, farm.name, member.role));
      return;
    }
    if (member.role !== 'hand' && isQuestion(msg.text)) {
      await answerQuestion(msg.text, member, farm, today, deps);
      return;
    }
    await readAndAsk(msg.text, 'whatsapp_text', null, member, farm, today, deps);
    return;
  }

  // Voice note
  let transcript = '';
  try {
    const media = await channel.download(msg.mediaId);
    transcript = (await deps.reader.transcribe(media.bytes, media.mime)).trim();
  } catch (e) {
    console.error('transcription failed', e);
  }
  if (msg.messageId) await store.saveTranscript(msg.messageId, transcript || '(nothing heard)');
  if (!transcript) {
    await channel.reply(msg.phone, say.couldNotHear(lang));
    return;
  }
  await readAndAsk(transcript, 'whatsapp_voice', transcript, member, farm, today, deps);
}

/** "Ask your farm": code gathers the facts, the AI words the answer. Nothing is saved. */
async function answerQuestion(question: string, member: Member, farm: Farm, today: string, deps: Deps): Promise<void> {
  // Far enough back for "last month".
  const data = await deps.store.factsData(farm.id, addDays(`${today.slice(0, 7)}-01`, -31));
  const facts = farmFacts({ ...data, farmName: farm.name, today });
  let text: string;
  try {
    text = (await deps.reader.answer(question, facts, member.lang)).trim();
  } catch (e) {
    console.error('answer failed', e);
    text = '';
  }
  await deps.channel.reply(member.phone, text ? text.slice(0, 700) : say.cantAnswer(member.lang));
}

/** Read the numbers, match the houses, and send the read-back for a yes or a fix. */
async function readAndAsk(
  text: string, source: Source, transcript: string | null,
  member: Member, farm: Farm, today: string, deps: Deps
): Promise<void> {
  const { store, channel, reader } = deps;
  const houses = await store.houses(farm.id);
  const parsed = await reader.parse(text, houses.map((h) => h.name), today);
  const lang = parsed.lang;
  if (lang !== member.lang) await store.setMemberLang(member.id, lang);

  if (parsed.entries.length === 0) {
    await channel.reply(member.phone, say.nothingFound(lang));
    return;
  }

  // After "2 Fix", a correction like "not beds, two chickens died" often names no pen and only the number that
  // was wrong. With one pen in the rejected read-back, keep that pen and the numbers not said again.
  const previous = await store.openPending(member.id);
  const correcting = previous?.status === 'fixing' && previous.entries.length === 1 && parsed.entries.length === 1
    ? previous.entries[0]
    : null;

  const matched: MatchedEntry[] = [];
  for (const e of parsed.entries) {
    const house = !e.houseLabel && correcting
      ? houses.find((h) => h.id === correcting.houseId) ?? null
      : matchHouse(e.houseLabel, houses);
    if (!house) {
      await channel.reply(member.phone, say.askHouse(lang, houses.map((h) => h.name), e.houseLabel));
      return;
    }
    const { houseLabel: _label, ...fields } = e;
    void _label;
    // Two entries for the same house (said twice) merge, later values winning.
    const existing = matched.find((m) => m.houseId === house.id);
    if (existing) {
      for (const [k, v] of Object.entries(fields)) if (v !== null) (existing as unknown as Record<string, unknown>)[k] = v;
    } else if (correcting && correcting.houseId === house.id) {
      const changed = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null));
      matched.push({ ...correcting, ...changed, houseId: house.id, houseName: house.name });
    } else {
      matched.push({ houseId: house.id, houseName: house.name, ...fields });
    }
  }

  if (previous) await store.setPendingStatus(previous.id, 'discarded');
  await store.createPending({
    farmId: farm.id, memberId: member.id, source, rawText: source === 'whatsapp_text' ? text : null, transcript,
    parsed, entries: matched, lang, logDate: today, replaces: previous?.id ?? null
  });
  await channel.reply(member.phone, say.readBack(matched, lang, parsed.unclear));
}

/** The farm hand said yes: save each house's log, run the alert rules, tell the owner. */
async function confirm(p: Pending, member: Member, farm: Farm, deps: Deps): Promise<void> {
  const newAlerts = await saveLogs(p.entries, p.logDate, p.source, p.transcript, member, farm, deps);
  await deps.store.setPendingStatus(p.id, 'confirmed');
  const others = newAlerts.length ? (await deps.store.alertRecipients(farm.id)).filter((r) => r.phone !== member.phone) : [];
  await deps.channel.reply(member.phone, say.saved(p.lang, newAlerts, others.length > 0));
  await tellOwners(newAlerts, member, farm, deps);
}

/**
 * Saves confirmed logs (from WhatsApp or typed in the app) and runs the alert rules on each.
 * Returns the alerts that are new today. The person logging has already confirmed the numbers.
 */
export async function saveLogs(
  entries: MatchedEntry[], logDate: string, source: Source, transcript: string | null,
  member: Member, farm: Farm, deps: Pick<Deps, 'store'>
): Promise<AlertDraft[]> {
  const { store } = deps;
  const newAlerts: AlertDraft[] = [];
  for (const entry of entries) {
    const flock = await store.activeFlock(entry.houseId);
    const kg = feedKg(entry.feedKg, entry.feedBags, farm.feedBagKg);
    await store.saveLog({
      farmId: farm.id, houseId: entry.houseId, flockId: flock?.id ?? null, logDate, entry,
      feedKg: kg, source, memberId: member.id, transcript
    });
    if (!flock) continue;
    const history = await store.history(entry.houseId, logDate, 7);
    const deadBefore = await store.deadSinceStart(flock.id); // includes this saved log
    const birdsAlive = Math.max(flock.birdsStart - deadBefore + (entry.dead ?? 0), 0);
    const drafts = evaluateHouseDay({
      houseId: entry.houseId, houseName: entry.houseName, flockKind: flock.kind, birdsAlive,
      today: { date: logDate, dead: entry.dead, feedKg: kg, eggs: entry.eggs },
      history
    });
    await store.clearAlerts(entry.houseId, logDate, drafts.map((d) => d.kind));
    newAlerts.push(...(await store.saveAlerts(farm.id, logDate, drafts)));
  }
  return newAlerts;
}

/** Sends new alerts to the farm's owners and managers, except the person who logged. */
export async function tellOwners(alerts: AlertDraft[], member: Member, farm: Farm, deps: Pick<Deps, 'store' | 'channel'>): Promise<void> {
  if (!alerts.length) return;
  const recipients = await deps.store.alertRecipients(farm.id);
  for (const r of recipients) {
    if (r.phone === member.phone) continue;
    for (const a of alerts) {
      await deps.channel.notify(r.phone, say.ownerAlert(a), { name: 'ff_alert', params: [a.title, a.body] });
    }
  }
}
