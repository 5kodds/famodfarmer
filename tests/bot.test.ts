// The whole WhatsApp conversation, run against an in-memory farm. No network, no keys.
import { describe, expect, it, beforeEach } from 'vitest';
import { handleInbound, type Deps, type Member, type Pending, type Store } from '../supabase/functions/_shared/core/bot.ts';
import { appLogProblems, processAppLogs, type AppLogInput } from '../supabase/functions/_shared/core/applog.ts';
import type { AlertDraft, DayLog, MatchedEntry, ParseResult } from '../supabase/functions/_shared/core/types.ts';

const HAND = '2348011111111';
const OWNER = '2348022222222';
/** Kemi works on two farms: Adeyemi Farms (House 1, House 2) and Bello Farms (Pen A, House 2). */
const KEMI = '2348033333333';

function makeFarm() {
  const members: Member[] = [
    { id: 'm-hand', farmId: 'f1', name: 'Musa', phone: HAND, role: 'hand', lang: 'en' },
    { id: 'm-owner', farmId: 'f1', name: 'Mrs Adeyemi', phone: OWNER, role: 'owner', lang: 'en' },
    { id: 'm-kemi-1', farmId: 'f1', name: 'Kemi', phone: KEMI, role: 'hand', lang: 'en' },
    { id: 'm-kemi-2', farmId: 'f2', name: 'Kemi', phone: KEMI, role: 'hand', lang: 'en' }
  ];
  const houses = [{ id: 'h1', name: 'House 1' }, { id: 'h2', name: 'House 2' }];
  const farms: Record<string, { name: string; houses: { id: string; name: string }[] }> = {
    f1: { name: 'Adeyemi Farms', houses },
    f2: { name: 'Bello Farms', houses: [{ id: 'h3', name: 'Pen A' }, { id: 'h4', name: 'House 2' }] }
  };
  /** Messages the bot sent about one farm (a reminder, say), by WhatsApp message id. */
  const messageFarms: Record<string, string> = {};
  const photos: string[] = [];
  let parses = 0;
  const pendings: (Pending & { state: string })[] = [];
  const logs: { houseId: string; logDate: string; entry: MatchedEntry; feedKg: number | null }[] = [];
  const alerts: AlertDraft[] = [];
  const deletions: { phone: string; memberId: string | null }[] = [];
  const transcripts: Record<string, string> = {};
  // A quiet week in House 2: 1 dead a day, 4 bags (100 kg) of feed.
  const history: DayLog[] = ['2026-12-06', '2026-12-05', '2026-12-04', '2026-12-03', '2026-12-02']
    .map((date) => ({ date, dead: 1, feedKg: 100, eggs: null }));

  const store: Store = {
    factsData: async () => ({
      pens: houses,
      flocks: [{ houseId: 'h1', kind: 'layer', birdsStart: 500, startDate: '2026-10-01', deadTotal: 10 },
        { houseId: 'h2', kind: 'layer', birdsStart: 800, startDate: '2026-10-01', deadTotal: 20 }],
      logs: [
        ...logs.map((l) => ({ houseId: l.houseId, date: l.logDate, dead: l.entry.dead, feedBags: l.entry.feedBags, eggs: l.entry.eggs, loggedBy: 'Musa' })),
        ...history.map((h) => ({ houseId: 'h2', date: h.date, dead: h.dead, feedBags: 4, eggs: null, loggedBy: 'Musa' }))
      ],
      openAlerts: []
    }),
    findMembers: async (phone) => members.filter((m) => m.phone === phone),
    farm: async (id) => ({ id, name: farms[id].name, timezone: 'Africa/Lagos', feedBagKg: 25 }),
    houses: async (id) => farms[id].houses,
    setMemberLang: async (id, lang) => { members.find((m) => m.id === id)!.lang = lang; },
    openPending: async (memberIds) =>
      [...pendings].reverse().find((p) => memberIds.includes(p.memberId) && ['awaiting_confirm', 'fixing', 'choosing_farm'].includes(p.state)) ?? null,
    createFarmChoice: async (p) => {
      const id = `p${pendings.length + 1}`;
      pendings.push({ id, memberId: p.memberId, status: 'choosing_farm', state: 'choosing_farm', entries: [], lang: p.lang, logDate: p.logDate, source: p.choice.source, transcript: p.choice.transcript, choice: p.choice });
      return id;
    },
    farmOfMessage: async (id) => messageFarms[id] ?? null,
    createPending: async (p) => {
      const id = `p${pendings.length + 1}`;
      pendings.push({ id, memberId: p.memberId, status: 'awaiting_confirm', state: 'awaiting_confirm', entries: p.entries, lang: p.lang, logDate: p.logDate, source: p.source, transcript: p.transcript });
      return id;
    },
    setPendingStatus: async (id, status) => {
      const p = pendings.find((x) => x.id === id)!;
      p.state = status;
      if (status === 'fixing') p.status = 'fixing';
    },
    activeFlock: async (houseId) => ({ id: `flock-${houseId}`, kind: 'broiler', birdsStart: 2000 }),
    saveLog: async (l) => {
      const i = logs.findIndex((x) => x.houseId === l.houseId && x.logDate === l.logDate);
      if (i >= 0) logs.splice(i, 1);
      logs.push({ houseId: l.houseId, logDate: l.logDate, entry: l.entry, feedKg: l.feedKg });
    },
    history: async (houseId) => (houseId === 'h2' ? history : []),
    deadSinceStart: async (flockId) => logs.filter((l) => `flock-${l.houseId}` === flockId).reduce((s, l) => s + (l.entry.dead ?? 0), 5),
    clearAlerts: async (houseId, _d, keep) => {
      for (let i = alerts.length - 1; i >= 0; i--) {
        if (alerts[i].houseId === houseId && !keep.includes(alerts[i].kind)) alerts.splice(i, 1);
      }
    },
    saveAlerts: async (_f, _d, drafts) => {
      const fresh = drafts.filter((d) => !alerts.some((a) => a.houseId === d.houseId && a.kind === d.kind));
      alerts.push(...fresh);
      return fresh;
    },
    alertRecipients: async (farmId) => members.filter((m) => m.farmId === farmId && m.role !== 'hand').map((m) => ({ phone: m.phone, lang: m.lang })),
    savePhoto: async (farmId) => { photos.push(farmId); return `${farmId}/2026-12-07/photo.jpg`; },
    requestDeletion: async (phone, memberId) => { deletions.push({ phone, memberId }); },
    saveTranscript: async (messageId, transcript) => { transcripts[messageId] = transcript; }
  };
  return { members, pendings, logs, alerts, deletions, transcripts, store, messageFarms, photos, parseCount: () => parses, countParse: () => { parses++; } };
}

/** A stand-in for the language model: reads "House N, X dead, Y bags, Z eggs" in English or Pidgin. */
function fakeParse(text: string): ParseResult {
  const t = text.toLowerCase();
  const pen = t.match(/\b(house|pen) (\w+)/);
  const house = pen ? `${pen[1] === 'pen' ? 'Pen' : 'House'} ${pen[1] === 'pen' ? pen[2].toUpperCase() : pen[2]}` : undefined;
  const dead = t.match(/(\d+) (?:birds )?(?:dead|die)/)?.[1];
  const bags = t.match(/(\d+) bags?/)?.[1];
  const eggs = t.match(/(?:eggs (?:na )?)?(\d+) eggs|eggs (?:na )?(\d+)/);
  const pidgin = /\b(die|na|dey|don)\b/.test(t);
  if (!house && !dead) return { entries: [], lang: pidgin ? 'pcm' : 'en', unclear: [] };
  return {
    lang: pidgin ? 'pcm' : 'en',
    unclear: [],
    entries: [{
      houseLabel: house ?? null,
      dead: dead ? Number(dead) : null,
      feedBags: bags ? Number(bags) : null,
      feedKg: null, waterLitres: null,
      eggs: eggs ? Number(eggs[1] ?? eggs[2]) : null,
      notes: null
    }]
  };
}

describe('WhatsApp conversation', () => {
  let farm: ReturnType<typeof makeFarm>;
  let sent: { to: string; text: string; template?: string }[];
  let asked: { question: string; facts: string }[];
  let deps: Deps;

  beforeEach(() => {
    farm = makeFarm();
    sent = [];
    asked = [];
    deps = {
      store: farm.store,
      channel: {
        reply: async (to, text) => { sent.push({ to, text }); },
        notify: async (to, text, t) => { sent.push({ to, text, template: t.name }); },
        download: async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: 'audio/ogg' })
      },
      reader: {
        transcribe: async () => 'House 2, 5 birds die today, we give 4 bags feed, eggs na 310',
        parse: async (text) => { farm.countParse(); return fakeParse(text); },
        answer: async (question, facts) => { asked.push({ question, facts }); return 'House 2 logged today ✅'; }
      },
      now: () => new Date('2026-12-07T17:30:00Z') // 18:30 in Lagos
    };
  });

  const last = () => sent[sent.length - 1];

  it('reads a Pidgin voice note back, saves on "1", and alerts the owner', async () => {
    await handleInbound({ phone: HAND, kind: 'audio', mediaId: 'a1' }, deps);
    expect(last()).toEqual({ to: HAND, text: 'House 2: 5 dead, 4 bags feed, 310 eggs.\nNa so? Reply 1 Yes, 2 Fix.' });
    expect(farm.logs).toHaveLength(0); // nothing saved before the yes

    await handleInbound({ phone: HAND, kind: 'text', text: '1' }, deps);
    expect(farm.logs).toEqual([
      expect.objectContaining({ houseId: 'h2', logDate: '2026-12-07', feedKg: 100, entry: expect.objectContaining({ dead: 5, eggs: 310 }) })
    ]);
    expect(farm.alerts.map((a) => a.kind)).toEqual(['mortality_high']);
    expect(sent.find((s) => s.to === HAND && s.text.startsWith('Saved'))?.text).toBe('Saved ✅ Death for House 2 pass normal. I don tell Oga.');
    expect(last()).toMatchObject({ to: OWNER, template: 'ff_alert' });
    expect(last().text).toContain('Mortality is up in House 2');
    expect(farm.members[0].lang).toBe('pcm'); // the bot now answers this farm hand in Pidgin
  });

  it("tells the owner who logs it themselves that the alert is on the Alerts page", async () => {
    await handleInbound({ phone: OWNER, kind: 'text', text: 'House 2, 9 dead, 4 bags feed' }, deps);
    await handleInbound({ phone: OWNER, kind: 'text', text: '1' }, deps);
    expect(last()).toEqual({ to: OWNER, text: "Saved ✅ Mortality is up in House 2. It's on the Alerts page." });
    expect(sent.some((s) => s.template)).toBe(false);
  });

  it('closes an alert when a corrected log for the same day no longer sets it off', async () => {
    await handleInbound({ phone: HAND, kind: 'text', text: 'House 2, 9 dead, 4 bags feed' }, deps);
    await handleInbound({ phone: HAND, kind: 'text', text: '1' }, deps);
    expect(farm.alerts.map((a) => a.kind)).toEqual(['mortality_high']);
    await handleInbound({ phone: HAND, kind: 'text', text: 'House 2, 1 dead, 4 bags feed' }, deps);
    await handleInbound({ phone: HAND, kind: 'text', text: '1' }, deps);
    expect(farm.alerts).toEqual([]);
    expect(last().text).toBe('Saved ✅ Thank you.');
  });

  it("answers an owner's question from the farm facts, and saves nothing", async () => {
    await handleInbound({ phone: HAND, kind: 'text', text: 'House 2, 1 dead, 4 bags feed' }, deps);
    await handleInbound({ phone: HAND, kind: 'text', text: '1' }, deps);
    await handleInbound({ phone: OWNER, kind: 'text', text: 'did house 2 log yet' }, deps);
    expect(last()).toEqual({ to: OWNER, text: 'House 2 logged today ✅' });
    expect(asked).toHaveLength(1);
    expect(asked[0].facts).toContain('Today (2026-12-07): logged House 2; not logged House 1.');
    expect(farm.logs).toHaveLength(1);
  });

  it("treats a farm hand's question as a report, not a question for the farm records", async () => {
    await handleInbound({ phone: HAND, kind: 'text', text: 'did house 2 log yet?' }, deps);
    expect(asked).toHaveLength(0);
  });

  it('says it cannot answer when the AI fails', async () => {
    deps.reader.answer = async () => { throw new Error('down'); };
    await handleInbound({ phone: OWNER, kind: 'text', text: 'how many eggs this week?' }, deps);
    expect(last().text).toBe("Sorry, I can't answer that right now. The Records page in the app has every log.");
  });

  it('lets the farm hand fix a wrong number before saving', async () => {
    await handleInbound({ phone: HAND, kind: 'text', text: 'House 1, 2 dead, 3 bags feed' }, deps);
    await handleInbound({ phone: HAND, kind: 'text', text: '2' }, deps);
    expect(last().text).toBe('Okay. Send the correct numbers again, by voice note or text.');
    await handleInbound({ phone: HAND, kind: 'text', text: 'House 1, 1 dead, 3 bags feed' }, deps);
    expect(last().text).toBe('House 1: 1 dead, 3 bags feed.\nCorrect? Reply 1 Yes, 2 Fix.');
    await handleInbound({ phone: HAND, kind: 'text', text: 'yes' }, deps);
    expect(farm.logs).toHaveLength(1);
    expect(farm.logs[0].entry.dead).toBe(1);
    expect(farm.alerts).toHaveLength(0);
    expect(last().text).toBe('Saved ✅ Thank you.');
  });

  it('keeps the pen and the other numbers when a fix only says what was wrong', async () => {
    await handleInbound({ phone: HAND, kind: 'text', text: 'House 1, 2 dead, 3 bags feed, 300 eggs' }, deps);
    await handleInbound({ phone: HAND, kind: 'text', text: '2' }, deps);
    await handleInbound({ phone: HAND, kind: 'text', text: 'sorry, 5 dead' }, deps);
    expect(last().text).toBe('House 1: 5 dead, 3 bags feed, 300 eggs.\nCorrect? Reply 1 Yes, 2 Fix.');
    await handleInbound({ phone: HAND, kind: 'text', text: '1' }, deps);
    expect(farm.logs[0].entry).toMatchObject({ dead: 5, feedBags: 3, eggs: 300 });
  });

  it('still asks for the pen when a new report names none', async () => {
    await handleInbound({ phone: HAND, kind: 'text', text: '5 dead' }, deps);
    expect(last().text).toContain('Which pen is this for?');
    expect(farm.logs).toHaveLength(0);
  });

  it('asks which house when it cannot tell', async () => {
    await handleInbound({ phone: HAND, kind: 'text', text: 'House 9, 2 dead' }, deps);
    expect(last().text).toBe('Which pen is "House 9"? Your pens are House 1, House 2. Please send it again with the pen name.');
    expect(farm.pendings).toHaveLength(0);
  });

  it('welcomes a new number and starts sign-up, with their number filled into the link', async () => {
    await handleInbound({ phone: '2348099999999', kind: 'text', text: 'hi' }, deps);
    expect(last().text).toBe(
      '👋 Welcome to FamodFarmer. Your sign-up has started.\n' +
      'Open this link today and tap Send code. Your code will come here: https://5kodds.github.io/famodfarmer/?phone=2348099999999\n' +
      'Work on a farm? Ask your farm owner to add this number.'
    );
    expect(last().text.split('\n')).toHaveLength(3);
    // Nothing is logged for a number that isn't on a farm.
    await handleInbound({ phone: '2348099999999', kind: 'text', text: 'House 1, 2 dead' }, deps);
    expect(last().text).toContain('Your sign-up has started');
    expect(farm.pendings).toHaveLength(0);
  });

  it('greets an owner who is already on a farm with the sign-in link', async () => {
    await handleInbound({ phone: OWNER, kind: 'text', text: 'hi' }, deps);
    expect(last().text).toBe(
      '👋 Welcome back, Mrs Adeyemi. This number is already on Adeyemi Farms.\n' +
      'Sign in to see your records and alerts: https://5kodds.github.io/famodfarmer/\n' +
      'To log, send a voice note: pen, deaths, feed and eggs.'
    );
  });

  it('says so when a voice note cannot be heard, and when there are no numbers', async () => {
    deps.reader.transcribe = async () => '';
    await handleInbound({ phone: HAND, kind: 'audio', mediaId: 'a2' }, deps);
    expect(last().text).toContain("couldn't hear");
    await handleInbound({ phone: HAND, kind: 'text', text: 'the birds look fine' }, deps);
    expect(last().text).toContain("couldn't find any numbers");
  });

  it('answers a greeting with how to log, and "1" with nothing pending the same way', async () => {
    await handleInbound({ phone: HAND, kind: 'text', text: 'Good evening' }, deps);
    expect(last().text).toBe(
      "👋 Hello Musa, you're on Adeyemi Farms.\nEach evening I'll remind you to send one voice note: pen, deaths, feed and eggs.\nI'll read it back for you to confirm."
    );
    await handleInbound({ phone: HAND, kind: 'text', text: '1' }, deps);
    expect(farm.logs).toHaveLength(0);
  });

  it('records a request to delete data, from farm members and strangers alike', async () => {
    await handleInbound({ phone: HAND, kind: 'text', text: 'Delete my data' }, deps);
    await handleInbound({ phone: '2348099999999', kind: 'text', text: 'please delete my number' }, deps);
    expect(farm.deletions).toEqual([{ phone: HAND, memberId: 'm-hand' }, { phone: '2348099999999', memberId: null }]);
    expect(last().text).toContain('within 30 days');
  });

  it('saves a photo and asks for a voice note about it', async () => {
    await handleInbound({ phone: HAND, kind: 'image', mediaId: 'i1' }, deps);
    expect(last().text).toBe('Photo saved ✅ Send a voice note to say what it shows.');
  });

  it('stays quiet when someone reacts to a message with an emoji', async () => {
    await handleInbound({ phone: HAND, kind: 'reaction', messageId: 'r1' }, deps);
    expect(sent).toHaveLength(0);
  });

  it('keeps what every voice note was heard as, even when no numbers were found', async () => {
    deps.reader.transcribe = async () => 'the birds look fine today';
    await handleInbound({ phone: HAND, kind: 'audio', mediaId: 'a3', messageId: 'wamid.1' }, deps);
    expect(farm.transcripts['wamid.1']).toBe('the birds look fine today');
    expect(last().text).toContain("couldn't find any numbers");

    deps.reader.transcribe = async () => '';
    await handleInbound({ phone: HAND, kind: 'audio', mediaId: 'a4', messageId: 'wamid.2' }, deps);
    expect(farm.transcripts['wamid.2']).toBe('(nothing heard)');
  });

  describe('one number on two farms ("which farm?")', () => {
    it('greets them with both farms', async () => {
      await handleInbound({ phone: KEMI, kind: 'text', text: 'hi' }, deps);
      expect(last().text.split('\n')[0]).toBe("👋 Hello Kemi, you're on Adeyemi Farms and Bello Farms.");
    });

    it('goes straight to the only farm with that pen, and names the farm in the read-back', async () => {
      await handleInbound({ phone: KEMI, kind: 'text', text: 'Pen A, 3 dead, 2 bags feed' }, deps);
      expect(last()).toEqual({ to: KEMI, text: 'Bello Farms · Pen A: 3 dead, 2 bags feed.\nCorrect? Reply 1 Yes, 2 Fix.' });
      await handleInbound({ phone: KEMI, kind: 'text', text: '1' }, deps);
      expect(farm.logs.map((l) => l.houseId)).toEqual(['h3']);
    });

    it('asks which farm when the pen is on both, reads the message only once, and saves to the farm chosen', async () => {
      await handleInbound({ phone: KEMI, kind: 'text', text: 'House 2, 5 dead, 4 bags feed' }, deps);
      expect(last().text).toBe('Which farm is this for? Reply 1 Adeyemi Farms, 2 Bello Farms.');
      expect(farm.logs).toHaveLength(0);

      await handleInbound({ phone: KEMI, kind: 'text', text: '2' }, deps);
      expect(last().text).toBe('Bello Farms · House 2: 5 dead, 4 bags feed.\nCorrect? Reply 1 Yes, 2 Fix.');
      expect(farm.parseCount()).toBe(1);

      await handleInbound({ phone: KEMI, kind: 'text', text: '1' }, deps);
      expect(farm.logs.map((l) => l.houseId)).toEqual(['h4']);
    });

    it('takes the farm name as an answer, and asks again for anything that is not a farm', async () => {
      await handleInbound({ phone: KEMI, kind: 'text', text: 'House 2, 1 dead' }, deps);
      await handleInbound({ phone: KEMI, kind: 'text', text: 'yes' }, deps);
      expect(last().text).toBe('Which farm is this for? Reply 1 Adeyemi Farms, 2 Bello Farms.');
      await handleInbound({ phone: KEMI, kind: 'text', text: 'adeyemi' }, deps);
      expect(last().text).toBe('Adeyemi Farms · House 2: 1 dead.\nCorrect? Reply 1 Yes, 2 Fix.');
    });

    it('a reply to a farm\'s reminder is for that farm', async () => {
      farm.messageFarms['wamid.reminder-f1'] = 'f1';
      await handleInbound({ phone: KEMI, kind: 'text', text: 'House 2, 1 dead', contextId: 'wamid.reminder-f1' }, deps);
      expect(last().text).toBe('Adeyemi Farms · House 2: 1 dead.\nCorrect? Reply 1 Yes, 2 Fix.');
    });

    it('keeps a correction after "2 Fix" on the farm being fixed', async () => {
      await handleInbound({ phone: KEMI, kind: 'text', text: 'Pen A, 3 dead, 2 bags feed' }, deps);
      await handleInbound({ phone: KEMI, kind: 'text', text: '2' }, deps);
      await handleInbound({ phone: KEMI, kind: 'text', text: 'sorry, 4 dead' }, deps);
      expect(last().text).toBe('Bello Farms · Pen A: 4 dead, 2 bags feed.\nCorrect? Reply 1 Yes, 2 Fix.');
    });

    it('asks which farm a photo is for before keeping it', async () => {
      await handleInbound({ phone: KEMI, kind: 'image', mediaId: 'img1' }, deps);
      expect(last().text).toBe('Which farm is this for? Reply 1 Adeyemi Farms, 2 Bello Farms.');
      expect(farm.photos).toEqual([]);
      await handleInbound({ phone: KEMI, kind: 'text', text: '1' }, deps);
      expect(farm.photos).toEqual(['f1']);
      expect(last().text).toBe('Photo saved ✅ Send a voice note to say what it shows.');
    });

    it('cancels the question on "cancel"', async () => {
      await handleInbound({ phone: KEMI, kind: 'text', text: 'House 2, 1 dead' }, deps);
      await handleInbound({ phone: KEMI, kind: 'text', text: 'cancel' }, deps);
      expect(last().text).toBe("Cancelled. Send it again when you're ready.");
      await handleInbound({ phone: KEMI, kind: 'text', text: '1' }, deps);
      expect(last().text).not.toContain('Correct?');
    });

    it('never names the farm for someone on one farm', async () => {
      await handleInbound({ phone: HAND, kind: 'text', text: 'House 2, 1 dead' }, deps);
      expect(last().text).toBe('House 2: 1 dead.\nCorrect? Reply 1 Yes, 2 Fix.');
    });
  });
});

describe('logs typed in the app (sent when the phone has signal)', () => {
  const NOW = new Date('2026-12-07T19:00:00Z'); // 20:00 in Lagos
  const log = (over: Partial<AppLogInput> = {}): AppLogInput => ({
    clientId: 'c1', houseId: 'h2', date: '2026-12-07', dead: 5, feedBags: 4, eggs: null, waterLitres: null, notes: null, ...over
  });

  function setup(memberId: string | null) {
    const farm = makeFarm();
    const sent: { to: string; text: string; template?: string }[] = [];
    const deps = {
      store: farm.store,
      channel: {
        reply: async (to: string, text: string) => { sent.push({ to, text }); },
        notify: async (to: string, text: string, t: { name: string }) => { sent.push({ to, text, template: t.name }); },
        download: async () => ({ bytes: new Uint8Array(), mime: 'audio/ogg' })
      }
    };
    const lookups = {
      house: async (id: string) => (['h1', 'h2'].includes(id) ? { farmId: 'f1', name: id === 'h1' ? 'House 1' : 'House 2' } : null),
      member: async () => farm.members.find((m) => m.id === memberId) ?? null
    };
    return { farm, sent, deps, lookups };
  }

  it('saves the log, runs the same alert rules, and tells the owner, without messaging the logger', async () => {
    const { farm, sent, deps, lookups } = setup('m-hand');
    const r = await processAppLogs([log()], lookups, deps, NOW);
    expect(r).toEqual({ saved: ['c1'], failed: [] });
    expect(farm.logs[0]).toMatchObject({ houseId: 'h2', logDate: '2026-12-07', feedKg: 100, entry: expect.objectContaining({ dead: 5 }) });
    expect(farm.alerts.map((a) => a.kind)).toEqual(['mortality_high']);
    expect(sent).toEqual([expect.objectContaining({ to: OWNER, template: 'ff_alert' })]);
  });

  it('sending the same queued log twice keeps one log and one alert', async () => {
    const { farm, sent, deps, lookups } = setup('m-hand');
    await processAppLogs([log()], lookups, deps, NOW);
    await processAppLogs([log()], lookups, deps, NOW);
    expect(farm.logs).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('refuses people who are not on the farm, unknown houses, and days in the future', async () => {
    const { farm, deps, lookups } = setup(null);
    expect((await processAppLogs([log()], lookups, deps, NOW)).failed).toEqual([{ clientId: 'c1', reason: 'not_allowed' }]);
    const ok = setup('m-hand');
    const r = await processAppLogs([log({ clientId: 'c2', houseId: 'h9' }), log({ clientId: 'c3', date: '2026-12-08' })], ok.lookups, ok.deps, NOW);
    expect(r.saved).toEqual([]);
    expect(r.failed).toEqual([
      { clientId: 'c2', reason: 'not_found' },
      { clientId: 'c3', reason: 'invalid', detail: "You can't log a day that hasn't happened yet." }
    ]);
    expect(farm.logs).toHaveLength(0);
  });

  it('checks the numbers the same way on the phone and the server', () => {
    expect(appLogProblems(log(), '2026-12-07')).toEqual({});
    expect(appLogProblems(log({ dead: null, feedBags: null }), '2026-12-07')).toEqual({ empty: 'Enter at least one number.' });
    expect(appLogProblems(log({ dead: 2.5, eggs: -1 }), '2026-12-07')).toEqual({
      dead: 'Enter the number of dead birds as a whole number.', eggs: 'Enter the eggs as a whole number.'
    });
    expect(appLogProblems(log({ date: '2026-10-01' }), '2026-12-07').date).toBe('Logs can go back 30 days at most.');
    expect(appLogProblems(log({ feedBags: 4.5 }), '2026-12-07')).toEqual({});
  });
});
