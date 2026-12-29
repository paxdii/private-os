// One calendar week in numbers, next to the same weekdays of the week before.
// Used by the Reflexion page, the agent API and the MCP tool, so all three agree.
//
// Two rules keep a running week fair:
//   - The habit rate covers finished days only. A habit that is still open today is
//     not a missed one, and counting just the ones already done would flatter.
//   - Every comparison stops at the same weekday of the week before.
import { appToday } from '@/lib/date';
import { type WhoopDaily } from '@/lib/db';
import { goalPeriodEnd, listGoalsIn, type Goal } from '@/lib/goals';
import {
  countedDays, DAILY_HABITS, dailyHabitsOn, type HabitDef, habitTotals, isBestDay, isoWeekKey, isVacationDay, WEEKLY_HABITS, type WeeklyDayData, weeklyWeeks,
} from '@/lib/habits';
import { getHabitSettings, getHabitsRange, isoDateRange } from '@/lib/habitsStore';
import type { HabitDay } from '@/lib/notion';
import { getSubscriptions } from '@/lib/subscriptions/notion';
import { buildUpcoming } from '@/lib/subscriptions/schedule';
import { carryOver, finishedOn, isCarried } from '@/lib/todo/agenda';
import { occursOn } from '@/lib/todo/schedule';
import { listTasks } from '@/lib/todo/store';
import type { Task } from '@/lib/todo/types';
import type { SourceStatus, Warnings } from '../envelope';
import { average, compare, de, plural, ratioPct, round, sentences, type Comparison } from '../format';
import { shiftDays } from '../range';
import { loadDaily } from './health';

/** Done and possible habit slots of one day. Vacation counts neither way. */
export function daySlots(date: string, row: HabitDay | undefined): { done: number; possible: number } {
  if (isVacationDay(row)) return { done: 0, possible: 0 };
  const habits = dailyHabitsOn(date);
  return { done: habits.filter((habit) => !!row?.habits?.[habit.key]).length, possible: habits.length };
}

export type WeekReview = Awaited<ReturnType<typeof buildWeekReview>>;

export async function buildWeekReview(date: string, warn: Warnings) {
  const today = appToday();
  const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
  const from = shiftDays(date, -weekday);
  const to = shiftDays(from, 6);
  const running = today <= to;
  const through = running ? today : to;
  const previousFrom = shiftDays(from, -7);
  const previousThrough = shiftDays(through, -7);

  const months = [...new Set([from.slice(0, 7), to.slice(0, 7)])];
  const [rows, settings, body, tasks, goals, subscriptions] = await Promise.all([
    warn.guard('week.habits', () => getHabitsRange(previousFrom, through), null),
    warn.guard('week.habit_settings', () => getHabitSettings(), { pausedMonths: {} as Record<string, string[]> }),
    warn.guard('week.health', () => loadDaily(previousFrom, through), null),
    warn.guard('week.tasks', () => listTasks(), null),
    warn.guard('week.goals', () => Promise.all(months.map((month) => listGoalsIn(month))).then((lists) => [...new Map(lists.flat().map((goal) => [goal.id, goal])).values()]), null),
    running ? warn.guard('week.subscriptions', () => getSubscriptions(), null) : Promise.resolve([]),
  ]);

  const byDate = new Map((rows ?? []).map((row) => [row.date, row]));
  const bodyByDate = new Map((body ?? []).map((row) => [row.date, row]));
  const days = isoDateRange(from, through);
  const previousDays = isoDateRange(previousFrom, previousThrough);
  const finished = new Map<string, number>();
  for (const task of tasks ?? []) for (const day of finishedOn(task)) finished.set(day, (finished.get(day) ?? 0) + 1);

  const totals = (list: string[]) => {
    // The day in progress, and its counterpart in the week before, stay out of the rate.
    const { done, possible } = habitTotals(list.filter((day) => day !== shiftDays(today, -7)), byDate, today);
    return {
      done, possible, pct: ratioPct(done, possible, 0),
      perfect: habitTotals(list, byDate, today).perfect,
      tasks: list.reduce((sum, day) => sum + (finished.get(day) ?? 0), 0),
      journal: list.filter((day) => { const row = byDate.get(day); return !!(row?.dankbar || row?.intention || row?.gutGemacht || row?.besserMorgen); }).length,
      body: list.map((day) => bodyByDate.get(day)).filter((row): row is WhoopDaily => !!row),
    };
  };
  const now = totals(days);
  const before = totals(previousDays);
  const bodyCompare = (pick: (row: WhoopDaily) => number | undefined, digits: number, stableBelow: number): Comparison | undefined =>
    compare(average(now.body.map(pick), 2), average(before.body.map(pick), 2), digits, stableBelow);

  // ── Habits, strongest first ───────────────────────────────
  const perHabit = DAILY_HABITS.map((habit) => {
    const counted = countedDays(habit, days, byDate, today);
    return { habit: habit.label, done: counted.filter((day) => !!byDate.get(day)?.habits?.[habit.key]).length, of: counted.length };
  }).filter((entry) => entry.of > 0).sort((a, b) => b.done / b.of - a.done / a.of);
  const dayMap = new Map<string, WeeklyDayData>([...byDate].map(([day, row]) => [day, row as WeeklyDayData]));
  const weekly = WEEKLY_HABITS.map((habit: HabitDef) => {
    const week = weeklyWeeks(habit, isoDateRange(from, to), dayMap, new Set(settings.pausedMonths[habit.key] ?? []), today)[0];
    return { habit: habit.label, value: week?.value ?? 0, target: habit.target, met: !!week?.met, paused: !!week?.skipped };
  });

  // ── What is still open ────────────────────────────────────
  const carried = running ? carryOver(tasks ?? [], today).filter((task) => task.date === today && isCarried(task, today)) : [];
  const nextFrom = shiftDays(to, 1);
  const nextDays = isoDateRange(nextFrom, shiftDays(to, 7));
  const planned = (tasks ?? []).filter((task: Task) => !task.done && nextDays.some((day) => occursOn(task, day)));
  const relevantGoals = (goals ?? []).filter((goal: Goal) => goal.month && goalPeriodEnd(goal) >= from && goal.month <= to);
  const openGoals = relevantGoals.filter((goal) => goal.status === 'offen')
    .map((goal) => ({ id: goal.id, title: goal.title, period: goal.period === 'week' ? 'Woche' : 'Monat', ends: goalPeriodEnd(goal), days_left: running ? daysUntil(today, goalPeriodEnd(goal)) : undefined }))
    .sort((a, b) => a.ends.localeCompare(b.ends));
  const completedGoals = relevantGoals.filter((goal) => goal.status === 'erledigt').map((goal) => goal.title);
  const charges = running ? buildUpcoming(subscriptions ?? [], new Date(`${today}T00:00:00Z`)).filter((charge) => charge.daysUntil <= 7) : [];

  const habitChange = now.pct != null && before.pct != null ? now.pct - before.pct : undefined;
  const sleep = bodyCompare((row) => row.sleepHours, 1, 0.3);
  const recovery = bodyCompare((row) => row.recovery, 0, 2);

  // Statements that follow from the numbers above, the good ones first and none of them a verdict.
  const wentWell = [
    now.perfect ? `${plural(now.perfect, 'perfekter Tag', 'perfekte Tage')}` : '',
    ...perHabit.filter((entry) => entry.of >= 3 && entry.done === entry.of).slice(0, 3).map((entry) => `${entry.habit} an allen ${entry.of} Tagen`),
    habitChange != null && habitChange >= 5 ? `Habits ${habitChange} Punkte über der Vorwoche` : '',
    sleep?.direction === 'up' ? `Im Schnitt ${de(sleep.delta)} h mehr Schlaf` : '',
    recovery?.direction === 'up' ? `Erholung ${de(recovery.delta, 0)} Punkte über der Vorwoche` : '',
    ...weekly.filter((entry) => entry.met).map((entry) => `Wochenziel ${entry.habit} erreicht`),
    ...completedGoals.map((title) => `Ziel erreicht: ${title}`),
  ].filter(Boolean);
  const stillOpen = [
    ...(running ? weekly.filter((entry) => !entry.met && !entry.paused).map((entry) => (entry.target > 1 ? `${entry.habit}: noch ${entry.target - entry.value} von ${entry.target}` : `${entry.habit} diese Woche`)) : []),
    ...carried.map((task) => `${task.title} (offen seit ${germanShort(task.rolledFrom!)})`),
    ...openGoals.filter((goal) => goal.days_left == null || goal.days_left <= 7).map((goal) => (goal.days_left == null ? `Ziel nicht abgeschlossen: ${goal.title}` : `Ziel bis ${germanShort(goal.ends)}: ${goal.title}`)),
  ];

  const state = (value: unknown, empty: boolean): SourceStatus => (value == null ? 'unavailable' : empty ? 'empty' : 'ok');
  return {
    week: { iso_week: isoWeekKey(from), from, to, through, days: days.length, running },
    compared_with: { from: previousFrom, to: previousThrough },
    sources: {
      habits: state(rows, !days.some((day) => byDate.has(day))),
      health: state(body, !now.body.length),
      tasks: state(tasks, !tasks?.length),
      goals: state(goals, !relevantGoals.length),
      subscriptions: state(subscriptions, !subscriptions?.length),
    },
    days: days.map((day) => {
      const row = byDate.get(day);
      return {
        date: day, habits_done: daySlots(day, row).done, habits_possible: daySlots(day, row).possible, vacation: isVacationDay(row), perfect: !!row && isBestDay(row.habits, day),
        tasks_done: finished.get(day) ?? 0, sleep_hours: round(bodyByDate.get(day)?.sleepHours, 1), recovery_pct: round(bodyByDate.get(day)?.recovery, 0),
      };
    }),
    habits: rows ? {
      done: now.done, possible: now.possible, days_counted: days.filter((day) => day !== today).length, completion_pct: now.pct, previous_completion_pct: before.pct, change_points: habitChange,
      perfect_days: now.perfect, previous_perfect_days: before.perfect,
      vacation_days: days.filter((day) => isVacationDay(byDate.get(day))).length,
      per_habit: perHabit, weekly,
    } : undefined,
    health: body ? {
      days_measured: now.body.length, sleep_hours: sleep, recovery_pct: recovery,
      strain: compare(average(now.body.filter((row) => row.date !== today).map((row) => row.strain), 2), average(before.body.map((row) => row.strain), 2), 1, 0.3),
      workouts: now.body.reduce((sum, row) => sum + (row.workouts?.length ?? 0), 0),
      previous_workouts: before.body.reduce((sum, row) => sum + (row.workouts?.length ?? 0), 0),
    } : undefined,
    tasks: tasks ? {
      done: now.tasks, previous_done: before.tasks,
      carried_over: carried.map((task) => ({ id: task.id, title: task.title, open_since: task.rolledFrom! })),
      planned_next_week: planned.length,
    } : undefined,
    goals: goals ? { completed: completedGoals, open: openGoals } : undefined,
    journal: rows ? { days: now.journal, previous_days: before.journal } : undefined,
    upcoming_charges: charges.map((charge) => ({ service: charge.service, amount_eur: round(charge.amount, 2), due_date: charge.dueDate, days_until: charge.daysUntil })),
    went_well: wentWell,
    still_open: stillOpen,
    summary: sentences(
      `KW ${Number(isoWeekKey(from).split('W')[1])}${running ? ` bis ${germanShort(through)}` : ''}:`,
      rows ? (now.pct == null ? 'noch kein abgeschlossener Tag für die Habit-Quote.' : `${now.pct} % der Habits${before.pct != null ? ` (Vorwoche ${before.pct} %)` : ''}.`) : 'Habits nicht lesbar.',
      sleep?.current != null ? `Schlaf im Schnitt ${de(sleep.current)} h${sleep.previous != null ? ` (Vorwoche ${de(sleep.previous)} h)` : ''}.` : body ? '' : 'WHOOP-Daten nicht lesbar.',
      tasks ? `${plural(now.tasks, 'Aufgabe', 'Aufgaben')} erledigt.` : 'Aufgaben nicht lesbar.',
      wentWell.length ? `Gut gelaufen: ${wentWell.slice(0, 4).join('; ')}.` : '',
      stillOpen.length ? `Offen: ${stillOpen.slice(0, 5).join('; ')}.` : '',
    ),
  };
}

function daysUntil(today: string, date: string) {
  return Math.max(0, Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000));
}
function germanShort(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
}
