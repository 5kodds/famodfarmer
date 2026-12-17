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
  memberId: string;
  status: 'awaiting_confirm' | 'fixing' | 'choosing_farm';
  entries: MatchedEntry[];
  lang: Lang;
  logDate: string;
  source: Source;
  transcript: string | null;
  /** Set while the bot waits for someone on more than one farm to say which farm a message is for. */
  choice?: FarmChoice;
}

/** One of the farms a number belongs to, offered as "1 Adeyemi Farms, 2 Bello Farms". */
export interface FarmOption {
  memberId: string;
  farmId: string;
  farmName: string;
}

/** A message held back until its sender says which farm it is for. */
export interface FarmChoice {
  kind: 'log' | 'question' | 'photo';
  text: string | null;
  source: Source;
  transcript: string | null;
  /** The numbers, already read once, so choosing a farm doesn't read the message again. */
  parsed: ParseResult | null;
  mediaId: string | null;
  options: FarmOption[];
}

export interface Store {
  /** Every farm this number is on (one membership per farm), oldest first. */
  findMembers(phone: string): Promise<Member[]>;
  farm(farmId: string): Promise<Farm>;
  houses(farmId: string): Promise<House[]>;
  setMemberLang(memberId: string, lang: Lang): Promise<void>;
  /** The latest unresolved entry from the last 24 hours across these memberships, if any. */
  openPending(memberIds: string[]): Promise<Pending | null>;
  createPending(p: {
    farmId: string; memberId: string; source: Source; rawText: string | null; transcript: string | null;
    parsed: ParseResult; entries: MatchedEntry[]; lang: Lang; logDate: string; replaces: string | null;
  }): Promise<string>;
  /** Holds a message while its sender says which farm it is for. */
  createFarmChoice(p: { farmId: string; memberId: string; lang: Lang; logDate: string; choice: FarmChoice }): Promise<string>;
  setPendingStatus(id: string, status: 'fixing' | 'confirmed' | 'discarded'): Promise<void>;
  /** The farm a message we sent was about (a reminder, an alert, a read-back), when we recorded one. */
  farmOfMessage(waMessageId: string): Promise<string | null>;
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
  /** A free-form reply. Inside WhatsApp's 24-hour window this always delivers. `farmId` is recorded with it. */
  reply(phone: string, text: string, farmId?: string): Promise<void>;
  /** A message the farm didn't ask for (alerts, reminders): text inside the window, else an approved template. */
  notify(phone: string, text: string, template: { name: string; params: string[] }, farmId?: string): Promise<void>;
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
) & {
  messageId?: string;
  /** The message this one replies to (WhatsApp's "reply" feature), e.g. a reminder. */
  contextId?: string;
};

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

/** Answer "hi" from someone on one or more farms: their name, every farm they're on, and their next step. */
async function greet(members: Member[], deps: Deps): Promise<void> {
  const first = members[0];
  const farms = await Promise.all(members.map((m) => deps.store.farm(m.farmId)));
  const names = [...new Set(farms.map((f) => f.name))];
  const role = members.some((m) => m.role !== 'hand') ? 'owner' : 'hand';
  await deps.channel.reply(first.phone, say.greeting(first.lang, first.name, names, role));
}

export async function handleInbound(msg: Inbound, deps: Deps): Promise<void> {
  const { store, channel } = deps;
  if (msg.kind === 'reaction') return;
  const members = await store.findMembers(msg.phone);
  const first = members[0] ?? null;

  // Anyone, on a farm or not, can ask for their data to be deleted.
  if (msg.kind === 'text' && say.classifyReply(msg.text) === 'delete') {
    await store.requestDeletion(msg.phone, first?.id ?? null);
    await channel.reply(msg.phone, say.deletionReceived(first?.lang ?? 'en'));
    return;
  }

  if (!first) {
    await channel.reply(msg.phone, say.unknownNumber(msg.phone));
    return;
  }

  if (msg.kind === 'other') {
    await greet(members, deps);
    return;
  }

  let pending = await store.openPending(members.map((m) => m.id));
  const memberOf = (id: string) => members.find((m) => m.id === id) ?? first;

  if (msg.kind === 'text') {
    const intent = say.classifyReply(msg.text);

    // Waiting for "which farm?": a number or a farm name answers it.
    if (pending?.status === 'choosing_farm' && pending.choice) {
      const options = pending.choice.options;
      const pick = say.pickFarm(msg.text, options.map((o) => o.farmName));
      if (pick !== null) {
        await store.setPendingStatus(pending.id, 'discarded');
        const member = memberOf(options[pick].memberId);
        return act(pending.choice, member, await store.farm(member.farmId), pending.choice.parsed, true, deps);
      }
      if (intent === 'cancel') {
        await store.setPendingStatus(pending.id, 'discarded');
        await channel.reply(msg.phone, say.discarded(pending.lang));
        return;
      }
      if (intent !== 'other') {
        await channel.reply(msg.phone, say.askFarm(pending.lang, options.map((o) => o.farmName)));
        return;
      }
      // Something new instead: drop the question and read the new message.
      await store.setPendingStatus(pending.id, 'discarded');
      pending = null;
    }

    if (pending && pending.status === 'awaiting_confirm') {
      const member = memberOf(pending.memberId);
      if (intent === 'yes') return confirm(pending, member, await store.farm(member.farmId), deps);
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
      await greet(members, deps);
      return;
    }
    if (members.some((m) => m.role !== 'hand') && isQuestion(msg.text)) {
      return route({ kind: 'question', text: msg.text, source: 'whatsapp_text', transcript: null, mediaId: null }, members, pending, msg.contextId, deps);
    }
    return route({ kind: 'log', text: msg.text, source: 'whatsapp_text', transcript: null, mediaId: null }, members, pending, msg.contextId, deps);
  }

  if (msg.kind === 'image') {
    const caption = msg.caption?.trim() ? msg.caption : null;
    return route({ kind: 'photo', text: caption, source: 'whatsapp_text', transcript: null, mediaId: msg.mediaId }, members, pending, msg.contextId, deps);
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
    await channel.reply(msg.phone, say.couldNotHear(first.lang));
    return;
  }
  return route({ kind: 'log', text: transcript, source: 'whatsapp_voice', transcript, mediaId: null }, members, pending, msg.contextId, deps);
}

type Content = Pick<FarmChoice, 'kind' | 'text' | 'source' | 'transcript' | 'mediaId'>;

/**
 * Works out which farm a message is for, then acts on it. Someone on one farm never gets asked.
 * Someone on two or more: a correction stays on the farm being fixed; a reply to a reminder (or any
 * message about one farm) goes to that farm; pen names that fit only one farm decide it; otherwise
 * the bot asks "Which farm is this for?" and never guesses.
 */
async function route(c: Content, members: Member[], pending: Pending | null, contextId: string | undefined, deps: Deps): Promise<void> {
  const { store, channel } = deps;
  const first = members[0];
  const now = (deps.now ?? (() => new Date()))();
  const many = members.length > 1;

  let member: Member | null = many ? null : first;
  if (!member && pending?.status === 'fixing') member = members.find((m) => m.id === pending.memberId) ?? null;
  if (!member && contextId) {
    const farmId = await store.farmOfMessage(contextId);
    member = members.find((m) => m.farmId === farmId) ?? null;
  }
  if (!member && c.kind === 'question') {
    const askers = members.filter((m) => m.role !== 'hand');
    if (askers.length === 1) member = askers[0];
  }

  // Read the numbers once, against every farm's pens, and see which farm they fit.
  let parsed: ParseResult | null = null;
  if (!member && c.text && c.kind !== 'question') {
    const today = farmDate(now, (await store.farm(first.farmId)).timezone);
    const pens = await Promise.all(members.map(async (m) => ({ m, houses: await store.houses(m.farmId) })));
    parsed = await deps.reader.parse(c.text, [...new Set(pens.flatMap((p) => p.houses.map((h) => h.name)))], today);
    if (parsed.entries.length === 0 && c.kind === 'log') {
      if (parsed.lang !== first.lang) for (const m of members) await store.setMemberLang(m.id, parsed.lang);
      await channel.reply(first.phone, say.nothingFound(parsed.lang));
      return;
    }
    const entries = parsed.entries;
    const fits = pens.filter((p) => entries.length > 0 && entries.every((e) => e.houseLabel && matchHouse(e.houseLabel, p.houses)));
    if (fits.length === 1) member = fits[0].m;
  }

  if (!member) {
    const farms = await Promise.all(members.map((m) => store.farm(m.farmId)));
    const options = members.map((m, i) => ({ memberId: m.id, farmId: m.farmId, farmName: farms[i].name }));
    const lang = parsed?.lang ?? first.lang;
    if (pending) await store.setPendingStatus(pending.id, 'discarded');
    await store.createFarmChoice({
      farmId: first.farmId, memberId: first.id, lang, logDate: farmDate(now, farms[0].timezone),
      choice: { ...c, parsed, options }
    });
    await channel.reply(first.phone, say.askFarm(lang, options.map((o) => o.farmName)));
    return;
  }
  return act(c, member, await store.farm(member.farmId), parsed, many, deps);
}

/** The farm is known: answer the question, keep the photo, or read the numbers back. */
async function act(c: Content, member: Member, farm: Farm, parsed: ParseResult | null, many: boolean, deps: Deps): Promise<void> {
  const today = farmDate((deps.now ?? (() => new Date()))(), farm.timezone);
  if (c.kind === 'question') return answerQuestion(c.text ?? '', member, farm, today, deps);
  if (c.kind === 'photo' && c.mediaId) {
    const media = await deps.channel.download(c.mediaId);
    await deps.store.savePhoto(farm.id, today, media.bytes, media.mime);
    if (!c.text) {
      await deps.channel.reply(member.phone, say.photoSaved(member.lang), farm.id);
      return;
    }
  }
  return readAndAsk(c.text ?? '', c.source, c.transcript, member, farm, today, deps, parsed, many ? farm.name : null);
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
  member: Member, farm: Farm, today: string, deps: Deps,
  alreadyRead: ParseResult | null = null,
  /** The farm's name, shown first in the read-back when the sender is on more than one farm. */
  farmLabel: string | null = null
): Promise<void> {
  const { store, channel, reader } = deps;
  const houses = await store.houses(farm.id);
  const parsed = alreadyRead ?? await reader.parse(text, houses.map((h) => h.name), today);
  const lang = parsed.lang;
  if (lang !== member.lang) await store.setMemberLang(member.id, lang);

  if (parsed.entries.length === 0) {
    await channel.reply(member.phone, say.nothingFound(lang));
    return;
  }

  // After "2 Fix", a correction like "not beds, two chickens died" often names no pen and only the number that
  // was wrong. With one pen in the rejected read-back, keep that pen and the numbers not said again.
  const previous = await store.openPending([member.id]);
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
  await channel.reply(member.phone, say.readBack(matched, lang, parsed.unclear, farmLabel), farm.id);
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
      await deps.channel.notify(r.phone, say.ownerAlert(a), { name: 'ff_alert', params: [a.title, a.body] }, farm.id);
    }
  }
}
