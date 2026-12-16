// The bot's Store, backed by the FamodFarmer Postgres tables (service role: runs server-side only).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import type { Farm, Flock, Member, Pending, Store } from './core/bot.ts';
import type { AlertDraft, DayLog, Lang, MatchedEntry } from './core/types.ts';

export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false }
  });
}

const n = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** Throw on a database error. `.single()` queries already error when the row is missing. */
function check<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as NonNullable<T>;
}

export function supabaseStore(db: SupabaseClient): Store {
  return {
    async findMembers(phone) {
      const rows = check(
        await db.from('farm_members').select('id, farm_id, name, phone, role, lang').eq('phone', phone).order('created_at'),
        'find members'
      ) ?? [];
      return rows.map((m) => ({ id: m.id, farmId: m.farm_id, name: m.name, phone: m.phone, role: m.role, lang: m.lang }) as Member);
    },

    async farm(farmId) {
      const f = check(await db.from('farms').select('id, name, timezone, feed_bag_kg').eq('id', farmId).single(), 'farm');
      return { id: f.id, name: f.name, timezone: f.timezone, feedBagKg: Number(f.feed_bag_kg) } as Farm;
    },

    async houses(farmId) {
      return check(await db.from('houses').select('id, name').eq('farm_id', farmId).order('sort').order('name'), 'houses') ?? [];
    },

    async setMemberLang(memberId, lang: Lang) {
      check(await db.from('farm_members').update({ lang }).eq('id', memberId), 'set language');
    },

    async openPending(memberIds) {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const rows = check(
        await db.from('pending_entries')
          .select('id, member_id, status, parsed, lang, log_date, source, transcript')
          .in('member_id', memberIds).in('status', ['awaiting_confirm', 'fixing', 'choosing_farm']).gte('created_at', since)
          .order('created_at', { ascending: false }).limit(1),
        'open pending'
      );
      const p = rows?.[0];
      if (!p) return null;
      return {
        id: p.id, memberId: p.member_id, status: p.status, entries: (p.parsed.matched ?? []) as MatchedEntry[], lang: p.lang,
        logDate: p.log_date, source: p.source, transcript: p.transcript, choice: p.parsed.choice ?? undefined
      } as Pending;
    },

    async createPending(p) {
      const row = check(
        await db.from('pending_entries').insert({
          farm_id: p.farmId, member_id: p.memberId, source: p.source, raw_text: p.rawText, transcript: p.transcript,
          parsed: { ...p.parsed, matched: p.entries }, lang: p.lang, log_date: p.logDate, replaces: p.replaces
        }).select('id').single(),
        'create pending'
      );
      return row.id as string;
    },

    async createFarmChoice(p) {
      const row = check(
        await db.from('pending_entries').insert({
          farm_id: p.farmId, member_id: p.memberId, status: 'choosing_farm', source: p.choice.source,
          raw_text: p.choice.source === 'whatsapp_text' ? p.choice.text : null, transcript: p.choice.transcript,
          parsed: { choice: p.choice }, lang: p.lang, log_date: p.logDate
        }).select('id').single(),
        'create farm choice'
      );
      return row.id as string;
    },

    async farmOfMessage(waMessageId) {
      const { data } = await db.from('wa_messages').select('farm_id')
        .eq('wa_message_id', waMessageId).eq('direction', 'out').maybeSingle();
      return (data?.farm_id as string | null) ?? null;
    },

    async setPendingStatus(id, status) {
      const resolved = status === 'fixing' ? null : new Date().toISOString();
      check(await db.from('pending_entries').update({ status, resolved_at: resolved }).eq('id', id), 'pending status');
    },

    async activeFlock(houseId) {
      const rows = check(
        await db.from('flocks').select('id, kind, birds_start').eq('house_id', houseId).eq('status', 'active').limit(1),
        'active flock'
      );
      const f = rows?.[0];
      return f ? ({ id: f.id, kind: f.kind, birdsStart: f.birds_start } as Flock) : null;
    },

    async saveLog(l) {
      const e = l.entry;
      check(
        await db.from('daily_logs').upsert({
          farm_id: l.farmId, house_id: l.houseId, flock_id: l.flockId, log_date: l.logDate,
          dead: e.dead, feed_bags: e.feedBags, feed_kg: l.feedKg, water_litres: e.waterLitres, eggs: e.eggs, notes: e.notes,
          source: l.source, logged_by: l.memberId, transcript: l.transcript, updated_at: new Date().toISOString()
        }, { onConflict: 'house_id,log_date' }),
        'save log'
      );
    },

    async history(houseId, beforeDate, days) {
      const rows = check(
        await db.from('daily_logs').select('log_date, dead, feed_kg, eggs')
          .eq('house_id', houseId).lt('log_date', beforeDate).order('log_date', { ascending: false }).limit(days),
        'history'
      );
      return (rows ?? []).map((r) => ({ date: r.log_date, dead: n(r.dead), feedKg: n(r.feed_kg), eggs: n(r.eggs) }) as DayLog);
    },

    async factsData(farmId, since) {
      const [houses, flocks, totals, logs, alerts] = await Promise.all([
        db.from('houses').select('id, name').eq('farm_id', farmId).order('sort').order('name'),
        db.from('flocks').select('id, house_id, kind, birds_start, start_date').eq('farm_id', farmId).eq('status', 'active'),
        db.from('flock_totals').select('flock_id, dead_total'),
        db.from('daily_logs').select('house_id, log_date, dead, feed_bags, eggs, farm_members(name)')
          .eq('farm_id', farmId).gte('log_date', since).order('log_date', { ascending: false }),
        db.from('alerts').select('log_date, title, houses(name)').eq('farm_id', farmId).eq('status', 'open')
          .order('created_at', { ascending: false }).limit(20)
      ]);
      const dead = new Map((check(totals, 'flock totals') ?? []).map((t) => [t.flock_id, Number(t.dead_total)]));
      return {
        pens: check(houses, 'houses') ?? [],
        flocks: (check(flocks, 'flocks') ?? []).map((x) => ({
          houseId: x.house_id, kind: x.kind, birdsStart: x.birds_start, startDate: x.start_date, deadTotal: dead.get(x.id) ?? 0
        })),
        // deno-lint-ignore no-explicit-any
        logs: (check(logs, 'logs') ?? []).map((l: any) => ({
          houseId: l.house_id, date: l.log_date, dead: n(l.dead), feedBags: n(l.feed_bags), eggs: n(l.eggs),
          loggedBy: l.farm_members?.name ?? null
        })),
        // deno-lint-ignore no-explicit-any
        openAlerts: (check(alerts, 'alerts') ?? []).map((a: any) => ({ penName: a.houses?.name ?? null, title: a.title, date: a.log_date }))
      };
    },

    async deadSinceStart(flockId) {
      const rows = check(await db.from('daily_logs').select('dead').eq('flock_id', flockId), 'dead since start');
      return (rows ?? []).reduce((s, r) => s + (r.dead ?? 0), 0);
    },

    async saveAlerts(farmId, logDate, alerts: AlertDraft[]) {
      if (!alerts.length) return [];
      const rows = check(
        await db.from('alerts').upsert(
          alerts.map((a) => ({
            farm_id: farmId, house_id: a.houseId, kind: a.kind, severity: a.severity, title: a.title, body: a.body, log_date: logDate
          })),
          { onConflict: 'house_id,kind,log_date', ignoreDuplicates: true }
        ).select('house_id, kind'),
        'save alerts'
      );
      const created = new Set((rows ?? []).map((r) => `${r.house_id}:${r.kind}`));
      return alerts.filter((a) => created.has(`${a.houseId}:${a.kind}`));
    },

    async clearAlerts(houseId, logDate, keepKinds) {
      const now = new Date().toISOString();
      const logKinds = ['mortality_high', 'feed_drop', 'eggs_drop'].filter((k) => !keepKinds.includes(k));
      if (logKinds.length) {
        check(
          await db.from('alerts')
            .update({ status: 'handled', handled_note: 'Cleared: the log was corrected.', handled_at: now })
            .eq('house_id', houseId).eq('log_date', logDate).eq('status', 'open').in('kind', logKinds),
          'clear alerts'
        );
      }
      // The log came in after all, so the "no log" alert is done.
      check(
        await db.from('alerts')
          .update({ status: 'handled', handled_note: 'Cleared: the log came in.', handled_at: now })
          .eq('house_id', houseId).eq('log_date', logDate).eq('status', 'open').eq('kind', 'missed_log'),
        'clear missed-log alert'
      );
    },

    async alertRecipients(farmId) {
      const rows = check(
        await db.from('farm_members').select('phone, lang').eq('farm_id', farmId).in('role', ['owner', 'manager']).eq('gets_alerts', true),
        'alert recipients'
      );
      return (rows ?? []) as { phone: string; lang: Lang }[];
    },

    async saveTranscript(messageId, transcript) {
      check(await db.from('wa_messages').update({ body: transcript.slice(0, 4000) }).eq('wa_message_id', messageId), 'save transcript');
    },

    async requestDeletion(phone, memberId) {
      check(await db.from('deletion_requests').insert({ phone, member_id: memberId }), 'deletion request');
    },

    async savePhoto(farmId, logDate, bytes, mime) {
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
      const path = `${farmId}/${logDate}/${crypto.randomUUID()}.${ext}`;
      check(await db.storage.from('farm-photos').upload(path, bytes, { contentType: mime }), 'save photo');
      return path;
    }
  };
}
