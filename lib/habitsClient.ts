'use client';
// Saving habits from the browser: send only what changed, take the stored day and
// the XP from the answer. The rules themselves live in lib/habitActions.ts.
import { bustCache } from './fetchCache';
import type { HabitDay } from './notion';

type XPChange = { source: string; xp: number };
export type DayView = { day: HabitDay | null; week: HabitDay[]; streaks: Record<string, number> };
type Saved = { ok: true; xp?: XPChange[]; xpError?: string };

/** fetch + JSON with a readable German error, for every write in the app. */
export async function postJson<T>(url: string, body: unknown, method = 'POST'): Promise<T> {
  let res: Response;
  try {
    // keepalive: a save started while the app goes to the background still arrives.
    res = await fetch(url, { method, keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Keine Verbindung. Bitte noch einmal versuchen.');
  }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error('Die Sitzung ist abgelaufen. Bitte neu anmelden.');
  if (res.status >= 500) {
    // The server's own words are for the log. What matters here: it is not stored.
    console.warn(url, res.status, json.message || json.error);
    throw new Error('Nicht gespeichert, der Server antwortet gerade nicht. Bitte noch einmal versuchen.');
  }
  if (!res.ok || json.ok !== true) throw new Error(json.message || json.error || `Der Server antwortet mit Fehler ${res.status}.`);
  return json as T;
}

export function announceXP(changes: XPChange[] = []) {
  if (!changes.some((change) => change.xp)) return;
  window.dispatchEvent(new CustomEvent('xp:changed'));
  if (changes.some((change) => change.source === 'perfect_day' && change.xp > 0)) {
    window.dispatchEvent(new CustomEvent('perfectday:achieved'));
  }
}

export async function saveHabitDay(patch: Partial<HabitDay> & { date: string }) {
  const saved = await postJson<Saved & DayView>('/api/habits', patch);
  bustCache('/api/habits');
  announceXP(saved.xp);
  return saved;
}

export async function saveHabitWeek(date: string, values: Record<string, number | boolean>) {
  const saved = await postJson<Saved & { dates: string[] }>('/api/habits/week', { date, ...values });
  bustCache('/api/habits');
  announceXP(saved.xp);
  return saved;
}
