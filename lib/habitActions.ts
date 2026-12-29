// What happens when a day is written: the rules live here once, so a tap in the
// app and a tool call by an assistant always leave the same day and the same XP.
import {
  DAILY_HABITS, WEEKLY_HABITS, computeStreak, isBestDay, isoWeekKey, weeklyCounterField, weeklyValue, type HabitDef,
} from './habits';
import {
  getHabitSettings, getHabitsRange, isoWeekDates, setWeeklyValuesAcrossWeek, upsertHabits, type WeeklyValues,
} from './habitsStore';
import type { HabitDay } from './notion';
import { dailyHabitXP, dailyReflectionXP, perfectDayXP, weeklyHabitXP } from './xp';
import { settleXP, type Settlement, type XPChange } from './xpStore';

/** Enough history to resolve the longest run. */
export const STREAK_LOOKBACK_DAYS = 400;

const JOURNAL_FIELDS = ['dankbar', 'intention', 'gutGemacht', 'besserMorgen'] as const;
const written = (value: unknown) => typeof value === 'string' && value.trim() !== '';
const hasJournal = (day: Partial<HabitDay> | null) => JOURNAL_FIELDS.some((field) => written(day?.[field]));

function shiftDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Settle one after the other: they all extend the same ledger. The day itself is
 * already saved, so a failing ledger is reported instead of failing the save.
 */
async function settleAll(list: Settlement[]): Promise<{ xp: XPChange[]; xpError?: string }> {
  const xp: XPChange[] = [];
  for (const item of list) {
    try { xp.push(await settleXP(item)); }
    catch (error) {
      console.error('[xp] settle failed', error instanceof Error ? error.message : error);
      return { xp, xpError: 'Der Tag ist gespeichert, aber die XP konnten nicht verbucht werden.' };
    }
  }
  return { xp };
}

export type SavedDay = {
  before: HabitDay | null;
  day: HabitDay;
  /** Writing into the journal ticks the journaling habit. */
  journalingAutoChecked: boolean;
  xp: XPChange[];
  xpError?: string;
};

/** Save the given fields of one day. Only what is in `patch` changes. */
export async function saveDay(patch: Partial<HabitDay> & { date: string }): Promise<SavedDay> {
  const { date } = patch;
  let journalingAutoChecked = false;
  const { before, after } = await upsertHabits({ ...patch, habits: patch.habits || {} }, (habits, stored) => {
    const vacation = patch.vacation ?? stored?.vacation;
    journalingAutoChecked = hasJournal(patch) && !habits.journaling && !vacation && patch.habits?.journaling == null;
    if (journalingAutoChecked) habits.journaling = true;
    habits.bestDay = isBestDay(habits, date);
  });

  const changed = DAILY_HABITS.filter((habit) => !!before?.habits?.[habit.key] !== !!after.habits?.[habit.key]);
  const history = changed.some((habit) => after.habits?.[habit.key])
    ? await getHabitsRange(shiftDays(date, -STREAK_LOOKBACK_DAYS), date) : [];
  const settle: Settlement[] = changed.map((habit) => ({
    subject: `${date}:${habit.key}`, source: habit.key, date,
    active: !!after.habits?.[habit.key], amount: dailyHabitXP(computeStreak(habit.key, history, date)),
  }));
  if (isBestDay(before?.habits, date) !== isBestDay(after.habits, date)) {
    settle.push({ subject: `${date}:perfect_day`, source: 'perfect_day', date, active: isBestDay(after.habits, date), amount: perfectDayXP() });
  }
  if (hasJournal(before) !== hasJournal(after)) {
    settle.push({ subject: `${date}:daily_reflection`, source: 'daily_reflection', date, active: hasJournal(after), amount: dailyReflectionXP() });
  }
  return { before, day: after, journalingAutoChecked, ...await settleAll(settle) };
}

/** One day as the Today page shows it: the day, its week and the running streaks. */
export async function dayView(date: string) {
  const week = isoWeekDates(date);
  const rows = await getHabitsRange(shiftDays(date, -STREAK_LOOKBACK_DAYS), week[6]);
  return {
    day: rows.find((row) => row.date === date) ?? null,
    week: rows.filter((row) => row.date >= week[0]),
    streaks: Object.fromEntries(DAILY_HABITS.map((habit) => [habit.key, computeStreak(habit.key, rows, date)])),
  };
}

export type SavedWeek = {
  dates: string[];
  changes: { habit: HabitDef; previous: number; value: number; paused: boolean }[];
  xp: XPChange[];
  xpError?: string;
};

/** Save weekly habits for the ISO week around `date`. XP comes with the weekly target, once per week. */
export async function saveWeek(date: string, values: WeeklyValues): Promise<SavedWeek> {
  const week = isoWeekDates(date);
  const [before, settings] = await Promise.all([getHabitsRange(week[0], week[6]), getHabitSettings()]);
  const dates = await setWeeklyValuesAcrossWeek(date, values);

  const changes = WEEKLY_HABITS.flatMap((habit) => {
    const field = weeklyCounterField(habit);
    const next = field ? values[field] : values[habit.key as keyof WeeklyValues];
    if (next == null) return [];
    return [{
      habit, previous: weeklyValue(habit, before), value: Number(next),
      paused: !!settings.pausedMonths[habit.key]?.includes(date.slice(0, 7)),
    }];
  });
  const settle = changes.filter((c) => !c.paused && c.previous >= c.habit.target !== c.value >= c.habit.target).map((c): Settlement => {
    const suffix = c.habit.notionType === 'counter' ? 'target' : 'weekly';
    return {
      subject: `${isoWeekKey(date)}:${c.habit.key}:week`, source: c.habit.key, date,
      active: c.value >= c.habit.target, amount: weeklyHabitXP(c.habit.notionType === 'counter' ? 'counter' : 'checkbox'),
      // Until now the key named the day of the tap, so look at every day of the week.
      earlierKeys: week.flatMap((d) => [`${d}:${c.habit.key}:${suffix}`, `${d}:${c.habit.key}:${suffix}:penalty`]),
    };
  });
  return { dates, changes, ...await settleAll(settle) };
}
