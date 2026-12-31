// Farm set-up changes (PRD F2). Each change is checked here first, so the form can say what's wrong
// before anything is sent; the database functions check again (supabase/migrations/*_farm_setup.sql).
// On the sample farm, changes stay on this phone.
import { supabase } from './supabase.ts';
import { addDays } from './stats.ts';
import type { Dashboard, FlockRow, MemberRow, Role, VaccineRow } from './types.ts';

export type Change =
  | { type: 'farm'; name: string; location: string; reminderTime: string; feedBagKg: number }
  | { type: 'house'; houseId: string | null; name: string }
  | { type: 'removeHouse'; houseId: string }
  | { type: 'startFlock'; houseId: string; kind: 'broiler' | 'layer'; breed: string; startDate: string; birds: number }
  | { type: 'updateFlock'; flockId: string; kind: 'broiler' | 'layer'; breed: string; startDate: string; birds: number }
  | { type: 'closeFlock'; flockId: string }
  | {
    type: 'member'; memberId: string | null; name: string; phone: string; role: Role;
    lang: 'en' | 'pcm'; getsReminders: boolean; getsAlerts: boolean;
  }
  | { type: 'removeMember'; memberId: string }
  /** Plan a vaccine, or change one not given yet. */
  | { type: 'planVaccine'; vaccineId: string | null; flockId: string; name: string; dueDate: string; repeatWeeks: number | null }
  /** Record a vaccine as given: planned (id), already given (id, a correction) or never planned (null). */
  | {
    type: 'giveVaccine'; vaccineId: string | null; flockId: string; name: string; repeatWeeks: number | null;
    givenOn: string; batch: string; note: string;
  }
  | { type: 'removeVaccine'; vaccineId: string };

/** "0803 123 4567", "+234 803 123 4567" or "2348031234567" → "2348031234567". Null if it can't be a phone number. */
export function normalisePhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (/^0[789][01]\d{8}$/.test(digits)) return `234${digits.slice(1)}`;
  if (/^234[789][01]\d{8}$/.test(digits)) return digits;
  if (input.trim().startsWith('+') && /^[1-9]\d{7,14}$/.test(digits)) return digits;
  return null;
}

/** Nigerian numbers the way people write them (0803 123 4567); others with +. */
export function displayPhone(p: string): string {
  if (/^234\d{10}$/.test(p)) return `0${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}`;
  return `+${p}`;
}

// ---------- Who may do what (mirrors the database rules) ----------
export const canManage = (d: Dashboard) => d.myRole === 'owner' || d.myRole === 'manager';

/** Roles the signed-in person can give someone. */
export function assignableRoles(myRole: Role): Role[] {
  return myRole === 'owner' ? ['owner', 'manager', 'hand'] : myRole === 'manager' ? ['hand'] : [];
}

export function canEditMember(myRole: Role, m: MemberRow): boolean {
  if (m.isMe) return myRole !== 'hand';
  return myRole === 'owner' || (myRole === 'manager' && m.role === 'hand');
}

export function canRemoveMember(myRole: Role, m: MemberRow): boolean {
  return !m.isMe && canEditMember(myRole, m);
}

// ---------- Checks (plain sentences, shown under the field) ----------
export type Problems = Partial<Record<string, string>>;

const today = () => new Date().toISOString().slice(0, 10);

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${a}T12:00:00Z`).getTime() - new Date(`${b}T12:00:00Z`).getTime()) / 86400000);
}

export function check(c: Change, d: Dashboard, now = today()): Problems {
  const p: Problems = {};
  switch (c.type) {
    case 'farm':
      if (!c.name.trim()) p.name = 'Enter the farm name.';
      else if (c.name.trim().length > 80) p.name = 'Keep the name under 80 characters.';
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.reminderTime)) p.reminderTime = 'Pick a time, like 18:00.';
      if (!(c.feedBagKg > 0 && c.feedBagKg <= 100)) p.feedBagKg = 'Enter the bag size in kg, between 1 and 100.';
      break;
    case 'house': {
      const name = c.name.trim();
      if (!name) p.name = 'Enter a name, like Pen 4.';
      else if (name.length > 40) p.name = 'Keep the name under 40 characters.';
      else if (d.houses.some((h) => h.id !== c.houseId && h.name.toLowerCase() === name.toLowerCase())) {
        p.name = 'There is already a pen with that name.';
      }
      break;
    }
    case 'startFlock':
    case 'updateFlock':
      if (!Number.isInteger(c.birds) || c.birds < 1) p.birds = 'Enter how many birds went in, as a whole number.';
      else if (c.birds > 1_000_000) p.birds = 'That is more than a million birds. Check the number.';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.startDate)) p.startDate = 'Pick the date the birds went in.';
      else if (daysBetween(c.startDate, now) > 1) p.startDate = "The start date can't be in the future.";
      else if (daysBetween(now, c.startDate) > 730) p.startDate = 'The start date is more than 2 years ago. Check it.';
      break;
    case 'member': {
      if (!c.name.trim()) p.name = "Enter the person's name.";
      else if (c.name.trim().length > 60) p.name = 'Keep the name under 60 characters.';
      const phone = normalisePhone(c.phone);
      if (!phone) p.phone = 'Enter a mobile number, like 0803 123 4567, or one starting with +.';
      else if (d.members.some((m) => m.id !== c.memberId && m.phone === phone)) p.phone = 'This number is already on the farm.';
      break;
    }
    case 'planVaccine':
    case 'giveVaccine': {
      if (!c.name.trim()) p.name = 'Enter the vaccine name.';
      else if (c.name.trim().length > 60) p.name = 'Keep the name under 60 characters.';
      const date = c.type === 'planVaccine' ? c.dueDate : c.givenOn;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) p.date = 'Pick a date.';
      else if (c.type === 'giveVaccine' && daysBetween(date, now) > 0) p.date = "The date given can't be in the future.";
      else if (Math.abs(daysBetween(date, now)) > (c.type === 'giveVaccine' ? 1095 : 730)) p.date = 'That date is years away. Check it.';
      if (c.type === 'giveVaccine' && c.batch.trim().length > 40) p.batch = 'Keep the batch number under 40 characters.';
      if (c.type === 'giveVaccine' && c.note.trim().length > 300) p.note = 'Keep the note under 300 characters.';
      break;
    }
    default:
      break;
  }
  return p;
}

// ---------- Errors from the database, in plain words ----------
const ERRORS: Record<string, string> = {
  not_allowed: "You don't have permission to change that. Ask the farm owner.",
  not_found: 'Someone else changed or removed that. Close this and try again.',
  farm_name_invalid: 'Enter the farm name.',
  bag_size_invalid: 'Enter the bag size in kg, between 1 and 100.',
  house_name_invalid: 'Enter a pen name under 40 characters.',
  house_name_taken: 'There is already a pen with that name.',
  house_has_logs: "This pen has logs, so it can't be removed. Rename it instead.",
  birds_invalid: 'Enter how many birds went in, as a whole number.',
  start_date_invalid: 'Check the start date.',
  name_invalid: "Enter the person's name.",
  phone_invalid: 'Enter a mobile number, like 0803 123 4567.',
  phone_taken: 'This number is already on the farm.',
  own_role: "You can't change your own role. Ask another owner.",
  own_phone: "You can't change your own number here. Ask another owner.",
  remove_self: "You can't remove yourself.",
  vaccine_name_invalid: 'Enter a vaccine name under 60 characters.',
  due_date_invalid: 'Check the date it is due.',
  given_date_invalid: "Check the date given. It can't be in the future.",
  repeat_invalid: 'Pick how often it repeats.',
  batch_invalid: 'Keep the batch number under 40 characters.',
  vaccine_note_invalid: 'Keep the note under 300 characters.'
};

export function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  const named = /phone_name:(.+)$/.exec(msg.split('\n')[0]);
  if (named) return `This number is already on FamodFarmer as ${named[1].trim()}. One number, one name: use ${named[1].trim()}.`;
  const code = Object.keys(ERRORS).find((k) => msg.includes(k));
  if (code) return ERRORS[code];
  if (/fetch|network|failed to/i.test(msg)) return "We couldn't reach FamodFarmer. Check your signal and try again.";
  return 'Something went wrong. Try again in a minute.';
}

// ---------- Sending ----------
/** Sends one change to the database and returns the id of anything new. Throws with a message for errorText(). */
export async function send(c: Change, farmId: string): Promise<string | null> {
  if (!supabase) throw new Error('No backend configured');
  const rpc = (fn: string, args: Record<string, unknown>) => supabase!.rpc(fn, args).then(({ data, error }) => {
    if (error) throw new Error(error.message);
    return typeof data === 'string' ? data : null;
  });
  switch (c.type) {
    case 'farm':
      return rpc('update_farm', {
        p_farm: farmId, p_name: c.name, p_location: c.location, p_reminder_time: c.reminderTime, p_feed_bag_kg: c.feedBagKg
      });
    case 'house':
      return rpc('save_house', { p_farm: farmId, p_house: c.houseId, p_name: c.name });
    case 'removeHouse':
      return rpc('remove_house', { p_house: c.houseId });
    case 'startFlock':
      return rpc('start_flock', { p_house: c.houseId, p_kind: c.kind, p_breed: c.breed, p_start: c.startDate, p_birds: c.birds });
    case 'updateFlock':
      return rpc('update_flock', { p_flock: c.flockId, p_kind: c.kind, p_breed: c.breed, p_start: c.startDate, p_birds: c.birds });
    case 'closeFlock':
      return rpc('close_flock', { p_flock: c.flockId });
    case 'member':
      return rpc('save_member', {
        p_farm: farmId, p_member: c.memberId, p_name: c.name, p_phone: c.phone, p_role: c.role,
        p_lang: c.lang, p_reminders: c.getsReminders, p_alerts: c.getsAlerts
      });
    case 'removeMember':
      return rpc('remove_member', { p_member: c.memberId });
    case 'planVaccine':
      return rpc('save_vaccination', {
        p_vaccination: c.vaccineId, p_flock: c.flockId, p_name: c.name, p_due: c.dueDate, p_repeat_weeks: c.repeatWeeks
      });
    case 'giveVaccine':
      return rpc('give_vaccination', {
        p_vaccination: c.vaccineId, p_flock: c.flockId, p_name: c.name, p_repeat_weeks: c.repeatWeeks,
        p_given_on: c.givenOn, p_batch: c.batch, p_note: c.note
      });
    case 'removeVaccine':
      return rpc('remove_vaccination', { p_vaccination: c.vaccineId });
  }
}

export const localId = () => `local-${Math.random().toString(36).slice(2, 10)}`;

/** The same change applied to a copy of the dashboard: used on the sample farm, where nothing is sent. */
export function applyLocal(d: Dashboard, c: Change, newId: string = localId()): Dashboard {
  const id = () => newId;
  switch (c.type) {
    case 'farm':
      return { ...d, farm: { ...d.farm, name: c.name.trim(), location: c.location.trim() || null, reminderTime: c.reminderTime, feedBagKg: c.feedBagKg } };
    case 'house':
      if (c.houseId) return { ...d, houses: d.houses.map((h) => (h.id === c.houseId ? { ...h, name: c.name.trim() } : h)) };
      return { ...d, houses: [...d.houses, { id: id(), name: c.name.trim(), sort: Math.max(-1, ...d.houses.map((h) => h.sort)) + 1 }] };
    case 'removeHouse':
      return { ...d, houses: d.houses.filter((h) => h.id !== c.houseId), flocks: d.flocks.filter((f) => f.houseId !== c.houseId) };
    case 'startFlock': {
      const flock: FlockRow = {
        id: id(), houseId: c.houseId, kind: c.kind, breed: c.breed.trim() || null, startDate: c.startDate, birdsStart: c.birds, deadTotal: 0
      };
      return { ...d, flocks: [...d.flocks.filter((f) => f.houseId !== c.houseId), flock] };
    }
    case 'updateFlock':
      return {
        ...d,
        flocks: d.flocks.map((f) => (f.id === c.flockId
          ? { ...f, kind: c.kind, breed: c.breed.trim() || null, startDate: c.startDate, birdsStart: c.birds }
          : f))
      };
    case 'closeFlock':
      return { ...d, flocks: d.flocks.filter((f) => f.id !== c.flockId) };
    case 'member': {
      const fields = {
        name: c.name.trim(), phone: normalisePhone(c.phone) ?? c.phone, role: c.role, lang: c.lang,
        getsReminders: c.getsReminders, getsAlerts: c.getsAlerts
      };
      if (c.memberId) return { ...d, members: d.members.map((m) => (m.id === c.memberId ? { ...m, ...fields } : m)) };
      return { ...d, members: [...d.members, { id: id(), isMe: false, ...fields }] };
    }
    case 'removeMember':
      return { ...d, members: d.members.filter((m) => m.id !== c.memberId) };
    case 'planVaccine': {
      const old = d.vaccines.find((v) => v.id === c.vaccineId);
      const row: VaccineRow = {
        id: old?.id ?? id(), flockId: c.flockId, houseId: d.flocks.find((f) => f.id === c.flockId)?.houseId ?? '',
        name: c.name.trim(), dueDate: c.dueDate, repeatWeeks: c.repeatWeeks, givenOn: null, batch: null, note: null, recordedBy: null
      };
      return { ...d, vaccines: [...d.vaccines.filter((v) => v.id !== row.id), row] };
    }
    case 'giveVaccine': {
      const old = d.vaccines.find((v) => v.id === c.vaccineId);
      const given: VaccineRow = {
        id: old?.id ?? id(), flockId: old?.flockId ?? c.flockId,
        houseId: old?.houseId ?? d.flocks.find((f) => f.id === c.flockId)?.houseId ?? '',
        name: old?.name ?? c.name.trim(), dueDate: old?.dueDate ?? c.givenOn, repeatWeeks: old ? old.repeatWeeks : c.repeatWeeks,
        givenOn: c.givenOn, batch: c.batch.trim() || null, note: c.note.trim() || null,
        recordedBy: old?.recordedBy ?? d.members.find((m) => m.isMe)?.name ?? null
      };
      const next: VaccineRow[] = given.repeatWeeks && !old?.givenOn
        ? [{ ...given, id: `${given.id}-next`, dueDate: addDays(c.givenOn, given.repeatWeeks * 7), givenOn: null, batch: null, note: null, recordedBy: null }]
        : [];
      return { ...d, vaccines: [...d.vaccines.filter((v) => v.id !== given.id), given, ...next] };
    }
    case 'removeVaccine':
      return { ...d, vaccines: d.vaccines.filter((v) => v.id !== c.vaccineId) };
  }
}

/** Houses that can be removed: nothing logged for them in what the app holds. The database has the final say. */
export function houseHasLogs(d: Dashboard, houseId: string): boolean {
  return d.logs.some((l) => l.houseId === houseId);
}
