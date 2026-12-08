// Logs typed in the app wait here, on the phone, until there is signal (PRD F3).
// Each has an id made on the phone, so sending it twice after a dropped connection still saves one log.
import type { AppLogInput } from '../../supabase/functions/_shared/core/applog.ts';
import { supabase } from './supabase.ts';
import type { Dashboard, LogRow } from './types.ts';

export interface QueuedLog extends AppLogInput {
  queuedAt: string;
  /** Set when the server refused it (not a signal problem): shown so the person can fix or remove it. */
  error?: string;
}

const KEY = 'ff-outbox';

export function readOutbox(): QueuedLog[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as QueuedLog[]) : [];
  } catch {
    return [];
  }
}

function write(list: QueuedLog[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: the log stays in memory until the app closes */
  }
  globalThis.dispatchEvent?.(new Event('ff-outbox'));
}

export const newClientId = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** Adds a log to the queue. A newer log for the same house and day replaces a waiting one. */
export function queueLog(l: AppLogInput, now = new Date()): QueuedLog[] {
  const list = readOutbox().filter((q) => !(q.houseId === l.houseId && q.date === l.date));
  list.push({ ...l, queuedAt: now.toISOString() });
  write(list);
  return list;
}

export function dropLog(clientId: string) {
  write(readOutbox().filter((q) => q.clientId !== clientId));
}

const REASON: Record<string, string> = {
  not_allowed: "You're not on this farm any more. Ask the owner.",
  not_found: 'This house was removed.'
};

let flushing: Promise<number> | null = null;

/**
 * Sends waiting logs. Returns how many were saved. Logs that fail for lack of signal stay queued;
 * logs the server refuses stay too, with the reason, until the person removes them.
 */
export function flushOutbox(): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    const waiting = readOutbox().filter((q) => !q.error);
    if (!supabase || !waiting.length || (typeof navigator !== 'undefined' && !navigator.onLine)) return 0;
    const logs = waiting.map(({ queuedAt: _q, error: _e, ...l }) => l);
    const { data, error } = await supabase.functions.invoke('app-log', { body: { logs } });
    if (error || !data) return 0; // no signal or not signed in: try again later
    const saved = new Set<string>(data.saved ?? []);
    const failed = new Map<string, string>(
      (data.failed ?? []).map((f: { clientId: string; reason: string; detail?: string }) => [f.clientId, f.detail ?? REASON[f.reason] ?? 'Not saved.'])
    );
    // Re-read: the person may have queued more while this was sending.
    write(readOutbox()
      .filter((q) => !saved.has(q.clientId))
      .map((q) => (failed.has(q.clientId) ? { ...q, error: failed.get(q.clientId) } : q)));
    return saved.size;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** The dashboard with waiting logs shown in place, so today's numbers include them. */
export function withQueued(d: Dashboard, queued: QueuedLog[], memberName: string | null): Dashboard {
  const live = queued.filter((q) => !q.error);
  if (!live.length) return d;
  const rows: LogRow[] = live.map((q) => ({
    houseId: q.houseId, date: q.date, dead: q.dead, feedBags: q.feedBags,
    feedKg: q.feedBags === null ? null : q.feedBags * d.farm.feedBagKg,
    waterLitres: q.waterLitres, eggs: q.eggs, notes: q.notes, source: 'app_form', loggedBy: memberName,
    updatedAt: q.queuedAt, pending: true
  }));
  const replaced = new Set(rows.map((r) => `${r.houseId}:${r.date}`));
  const logs = [...rows, ...d.logs.filter((l) => !replaced.has(`${l.houseId}:${l.date}`))]
    .sort((a, b) => b.date.localeCompare(a.date));
  return { ...d, logs };
}
