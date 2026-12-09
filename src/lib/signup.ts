// Setting up a new farm from the app, and sending feedback. The server re-checks everything (create_farm, send_feedback).
import { supabase } from './supabase.ts';

export type PenKind = 'layer' | 'broiler' | 'none';

export interface PenDraft { name: string; kind: PenKind; birds: string; startDate: string }

export interface FarmDraft {
  ownerName: string;
  farmName: string;
  location: string;
  reminder: string; // "18:00"
  pens: PenDraft[];
}

export const newPen = (n: number): PenDraft => ({ name: `Pen ${n}`, kind: 'layer', birds: '', startDate: '' });

export const emptyFarm = (): FarmDraft => ({ ownerName: '', farmName: '', location: '', reminder: '18:00', pens: [newPen(1)] });

/** Field key → what's wrong, in plain words. Pen fields are keyed "pen-<index>-<field>". */
export function farmProblems(f: FarmDraft, today: string): Record<string, string> {
  const p: Record<string, string> = {};
  if (!f.ownerName.trim()) p.ownerName = 'Enter your name.';
  else if (f.ownerName.trim().length > 60) p.ownerName = 'Keep your name under 60 characters.';
  const farm = f.farmName.trim();
  if (farm.length < 2) p.farmName = 'Enter your farm name.';
  else if (farm.length > 60) p.farmName = 'Keep the farm name under 60 characters.';
  if (!/^\d{2}:\d{2}$/.test(f.reminder)) p.reminder = 'Pick a time, like 6:00 pm.';
  if (!f.pens.length) p.pens = 'Add at least one pen.';
  if (f.pens.length > 20) p.pens = 'You can add up to 20 pens now, and more later on the Farm page.';
  const seen = new Set<string>();
  f.pens.forEach((pen, i) => {
    const name = pen.name.trim();
    if (!name) p[`pen-${i}-name`] = 'Give this pen a name, like Pen 1.';
    else if (name.length > 40) p[`pen-${i}-name`] = 'Keep the name under 40 characters.';
    else if (seen.has(name.toLowerCase())) p[`pen-${i}-name`] = 'Two pens have this name. Give each pen its own.';
    seen.add(name.toLowerCase());
    if (pen.kind === 'none') return;
    const birds = Number(pen.birds);
    if (!pen.birds.trim() || !Number.isInteger(birds) || birds < 1 || birds > 1_000_000) {
      p[`pen-${i}-birds`] = 'Enter how many birds went in, as a whole number.';
    }
    if (!pen.startDate) p[`pen-${i}-startDate`] = 'Enter the date the birds went in.';
    else if (pen.startDate > today) p[`pen-${i}-startDate`] = "The date can't be in the future.";
  });
  return p;
}

const ERRORS: Record<string, string> = {
  already_on_farm: 'This number is already on a farm. Sign out and in again to open it.',
  house_name_taken: 'Two pens have the same name. Give each pen its own.',
  not_signed_in: 'Your sign-in has expired. Sign in again.',
  feedback_limit: "That's a lot of feedback for one day, thank you. Send more tomorrow, or message Seni on WhatsApp."
};

export function signupErrorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const code = Object.keys(ERRORS).find((k) => msg.includes(k));
  return code ? ERRORS[code] : "We couldn't save that. Check your signal and try again.";
}

export async function createFarm(f: FarmDraft): Promise<string> {
  if (!supabase) throw new Error('No backend configured');
  const { data, error } = await supabase.rpc('create_farm', {
    p_name: f.farmName.trim(),
    p_location: f.location.trim(),
    p_owner_name: f.ownerName.trim(),
    p_reminder: f.reminder,
    p_pens: f.pens.map((p) => ({
      name: p.name.trim(), kind: p.kind, birds: p.kind === 'none' ? '' : p.birds.trim(), start_date: p.kind === 'none' ? '' : p.startDate
    }))
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function sendFeedback(message: string, rating: number | null, screen: string): Promise<void> {
  if (!supabase) throw new Error('No backend configured');
  const { error } = await supabase.rpc('send_feedback', { p_message: message.trim(), p_rating: rating, p_screen: screen });
  if (error) throw new Error(error.message);
}
