// When to remind owners about a vaccine, and what to say (PRD F8, F9).
// The dates are the farm's own, from its vet or hatchery. Never suggests a vaccine, a dose or a date.
import type { AlertDraft } from './types.ts';

/** Days before the due date (negative: days late) that send a reminder. After the last one it only shows in the app. */
export const REMIND_DAYS: readonly number[] = [3, 1, 0, -1, -3, -7];
/** Farm time. Morning, so there is a working day to buy the vaccine or call the vet. */
export const VACCINE_REMINDER_HOUR = 7;

export interface DueVaccine {
  houseId: string;
  houseName: string;
  name: string;
  dueDate: string; // YYYY-MM-DD
}

export function daysUntil(dueDate: string, today: string): number {
  return Math.round((Date.parse(`${dueDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);
}

const shortDay = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

const when = (days: number) => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`);

function one(v: DueVaccine, days: number): string {
  if (days < 0) {
    return `${v.name} was due ${shortDay(v.dueDate)}. If it was given, mark it in the app. If not, ask your vet what to do now.`;
  }
  if (days === 0) return `${v.name}. When it's done, mark it as given in the app.`;
  if (days === 1) return `${v.name} on ${shortDay(v.dueDate)}. Get the vaccine and the team ready.`;
  return `${v.name} on ${shortDay(v.dueDate)}. Buy the vaccine and keep it cold.`;
}

/**
 * Today's vaccine reminders, at most one per pen: alerts are unique per pen, kind and day, so two vaccines
 * in one pen share a message. The most urgent one sets the title.
 */
export function vaccineAlerts(vaccines: DueVaccine[], today: string): AlertDraft[] {
  const byPen = new Map<string, { v: DueVaccine; days: number }[]>();
  for (const v of vaccines) {
    const days = daysUntil(v.dueDate, today);
    if (REMIND_DAYS.includes(days)) byPen.set(v.houseId, [...(byPen.get(v.houseId) ?? []), { v, days }]);
  }
  return [...byPen.values()].map((list) => {
    list.sort((a, b) => a.days - b.days);
    const [{ v, days }] = list;
    return {
      kind: 'vaccination_due' as const,
      severity: days < 0 ? 'warning' as const : 'info' as const,
      houseId: v.houseId,
      houseName: v.houseName,
      title: days < 0 ? `Vaccine overdue in ${v.houseName}` : `Vaccine due ${when(days)}, ${v.houseName}`,
      body: list.length === 1
        ? one(v, days)
        : `${list.map((x) => `${x.v.name}: ${x.days < 0 ? `was due ${shortDay(x.v.dueDate)}` : `due ${when(x.days)}`}`).join('; ')}. Mark each one in the app when it's given.`
    };
  });
}
