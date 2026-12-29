// XP rules — pure, shared by the server that books points and the UI that
// explains them.
//
// XP follows what is done, never the act of clicking: unticking takes back
// exactly what the tick gave, ticking again gives it back. A slip of the finger,
// a missed day or a goal that is let go costs nothing.
import { DAILY_HABITS, WEEKLY_HABITS } from './habits';

export function dailyHabitXP(streak = 0) {
  return 30 + streakBonus(streak);
}

export function weeklyHabitXP(kind: 'counter' | 'checkbox' = 'checkbox') {
  return kind === 'counter' ? 140 : 90;
}

export function dailyReflectionXP() {
  return 45;
}

export function weeklyReflectionXP() {
  return 180;
}

export function perfectDayXP() {
  return 120;
}

export function goalCompletionXP() {
  return 35;
}

function streakBonus(streak: number) {
  if (streak >= 100) return 80;
  if (streak >= 60) return 65;
  if (streak >= 30) return 50;
  if (streak >= 14) return 35;
  if (streak >= 7) return 22;
  if (streak >= 3) return 10;
  return 0;
}

/**
 * What still has to be booked so that the entries of one achievement match its
 * state: the award when it is reached, the reverse of everything booked so far
 * when it no longer is. 0 when nothing is left to do, so repeating is harmless.
 */
export function xpDelta(entries: { xpGained: number; createdAt?: number }[], active: boolean, amount: number): number {
  const net = entries.reduce((sum, entry) => sum + (entry.xpGained || 0), 0);
  if (!active) return net > 0 ? -net : 0;
  const last = [...entries].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).at(-1);
  // Entries from before this rule can leave a remainder (+30, −18): top it up.
  return !last || last.xpGained < 0 ? Math.max(0, amount - Math.max(0, net)) : 0;
}

const LABELS: Record<string, string> = {
  ...Object.fromEntries([...DAILY_HABITS, ...WEEKLY_HABITS].map((habit) => [habit.key, habit.label])),
  perfect_day: 'Perfekter Tag',
  daily_reflection: 'Tagesreflexion',
  weekly_reflection: 'Wochenreflexion',
  monthly_reflection: 'Monatsreflexion',
  goal_completed: 'Ziel erreicht',
  goal_uncompleted: 'Ziel wieder offen',
  goal_given_up: 'Ziel abgebrochen',
  all_done_bonus: 'Alles erledigt',
};

/** German name of an XP source. Reversals carry the suffix `_missed`. */
export function xpLabel(source: string): string {
  if (LABELS[source]) return LABELS[source];
  const base = source.replace(/_missed$/, '');
  return base !== source ? `${xpLabel(base)} zurückgenommen` : source.replace(/_/g, ' ');
}
