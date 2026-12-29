// Habit write actions for assistants. What a change means (perfect day, automatic
// journaling, XP) lives in lib/habitActions.ts and is shared with the app; this file
// only validates and answers in the vocabulary of the Agent API.
import {
  DAILY_HABITS, WEEKLY_HABITS, computeStreak, dailyHabitsOn, isBestDay, weeklyCounterField, type HabitDef,
} from '@/lib/habits';
import { STREAK_LOOKBACK_DAYS, saveDay, saveWeek } from '@/lib/habitActions';
import { getHabitsForDate, getHabitsRange } from '@/lib/habitsStore';
import type { HabitDay } from '@/lib/notion';
import type { XPChange } from '@/lib/xpStore';
import { AgentError } from '../envelope';
import { shiftDays } from '../range';
import { compact, ratioPct } from '../format';

function requireDailyHabit(key: string): HabitDef {
  const habit = DAILY_HABITS.find((h) => h.key === key);
  if (!habit) {
    throw new AgentError(
      'unknown_habit',
      `"${key}" ist keine Tages-Gewohnheit. Erlaubt: ${DAILY_HABITS.map((h) => h.key).join(', ')}.`,
      400,
    );
  }
  return habit;
}

function requireWeeklyHabit(key: string): HabitDef {
  const habit = WEEKLY_HABITS.find((h) => h.key === key);
  if (!habit) {
    throw new AgentError(
      'unknown_habit',
      `"${key}" ist keine Wochen-Gewohnheit. Erlaubt: ${WEEKLY_HABITS.map((h) => h.key).join(', ')}.`,
      400,
    );
  }
  return habit;
}

/** The day as the read endpoints describe it, so a write answers in the same language. */
function describeDay(day: HabitDay, dateISO: string) {
  const active = dailyHabitsOn(dateISO);
  const done = active.filter((h) => !!day.habits?.[h.key]);
  return compact({
    date: dateISO,
    vacation: !!day.vacation,
    perfect_day: isBestDay(day.habits, dateISO),
    habits_done: done.length,
    habits_expected: active.length,
    habits_done_pct: ratioPct(done.length, active.length),
    completed: done.map((h) => h.label),
    missing: active.filter((h) => !day.habits?.[h.key]).map((h) => h.label),
    mood: day.mood,
    note: day.notiz,
  });
}

// ─── Daily habit ───────────────────────────────────────────────

/**
 * Set one daily habit's state for one day. Takes an explicit `done` rather than
 * toggling, so a client that loses a response and resends changes nothing.
 */
export async function setDailyHabit(input: { date: string; habitKey: string; done: boolean }) {
  const habit = requireDailyHabit(input.habitKey);
  const { date, done } = input;

  if (habit.since && date < habit.since) {
    throw new AgentError('habit_not_tracked_yet', `"${habit.label}" wird erst ab ${habit.since} getrackt.`, 400);
  }
  const current = await getHabitsForDate(date);
  if (current?.vacation) {
    throw new AgentError('vacation_day', `Der ${date} ist als Urlaubstag markiert und wird nicht getrackt.`, 409);
  }
  if (!!current?.habits?.[habit.key] === done) {
    // Nothing to change. Say so explicitly instead of writing a no-op row.
    return {
      changed: false, habit: habit.label, done,
      day: describeDay(current ?? { date, habits: {} }, date),
      xp: [] as XPChange[],
    };
  }

  const saved = await saveDay({ date, habits: { [habit.key]: done } });
  const streak = done
    ? computeStreak(habit.key, await getHabitsRange(shiftDays(date, -STREAK_LOOKBACK_DAYS), date), date) : undefined;
  return {
    changed: true, habit: habit.label, done, streak_days: streak,
    day: describeDay(saved.day, date), xp: saved.xp, xp_error: saved.xpError,
  };
}

// ─── Weekly habit ──────────────────────────────────────────────

/** Set a weekly habit for the ISO week containing `date`: counters take `value`, checkboxes `done`. */
export async function setWeeklyHabit(input: { date: string; habitKey: string; value?: number; done?: boolean }) {
  const habit = requireWeeklyHabit(input.habitKey);
  const field = weeklyCounterField(habit);
  if (field && input.value == null) {
    throw new AgentError('invalid_param', `"${habit.label}" ist ein Zähler — "value" ist erforderlich.`, 400);
  }
  if (!field && input.done == null) {
    throw new AgentError('invalid_param', `"${habit.label}" ist eine Checkbox — "done" ist erforderlich.`, 400);
  }

  const saved = await saveWeek(input.date, { [field ?? habit.key]: field ? input.value : input.done });
  const { previous, value, paused } = saved.changes[0];
  return {
    changed: previous !== value,
    habit: habit.label,
    iso_week_dates: [saved.dates[0], saved.dates.at(-1)],
    previous_value: previous,
    value,
    target: habit.target,
    met: value >= habit.target,
    paused_this_month: paused || undefined,
    xp: saved.xp,
    xp_error: saved.xpError,
  };
}

// ─── Mood, note and the daily journal ──────────────────────────

/** Write mood, a free-text note and the four daily-journal fields. Only the given fields change. */
export async function setDayFields(input: {
  date: string;
  mood?: number;
  note?: string;
  grateful_for?: string;
  intention?: string;
  done_well?: string;
  better_tomorrow?: string;
}) {
  const { date } = input;
  const patch: Partial<HabitDay> & { date: string } = { date };
  if (input.mood != null) patch.mood = input.mood;
  if (input.note != null) patch.notiz = input.note;
  if (input.grateful_for != null) patch.dankbar = input.grateful_for;
  if (input.intention != null) patch.intention = input.intention;
  if (input.done_well != null) patch.gutGemacht = input.done_well;
  if (input.better_tomorrow != null) patch.besserMorgen = input.better_tomorrow;

  const { day, before, journalingAutoChecked, xp, xpError } = await saveDay(patch);
  const fields = ['mood', 'notiz', 'dankbar', 'intention', 'gutGemacht', 'besserMorgen'] as const;
  return {
    changed: journalingAutoChecked || fields.some((field) => patch[field] != null && patch[field] !== before?.[field]),
    journaling_auto_checked: journalingAutoChecked,
    day: describeDay(day, date),
    journal: compact({
      grateful_for: day.dankbar,
      intention: day.intention,
      done_well: day.gutGemacht,
      better_tomorrow: day.besserMorgen,
    }),
    xp,
    xp_error: xpError,
  };
}

export const DAILY_HABIT_KEYS = DAILY_HABITS.map((h) => h.key);
export const WEEKLY_HABIT_KEYS = WEEKLY_HABITS.map((h) => h.key);
