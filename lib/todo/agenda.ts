// What one day holds: tasks and appointments in the order they come up. Pure, and
// shared by the Today page, the daily brief and the weekly review.
import { doneOn, occursOn, toMinutes } from './schedule';
import type { CalendarEvent, Priority, Slot, Task } from './types';

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2, none: 3 };
const SLOT_RANK: Record<Slot, number> = { morning: 0, anytime: 1, afternoon: 2, evening: 3 };

export type AgendaEntry =
  | { kind: 'task'; id: string; time: string | null; duration: number; task: Task; done: boolean }
  | { kind: 'event'; id: string; time: string; duration: number; event: CalendarEvent; done: false };

export type Agenda = {
  date: string;
  /** Open entries first: with a clock time in order, then the rest by part of the day and priority. Done tasks last. */
  entries: AgendaEntry[];
  allDay: CalendarEvent[];
  total: number;
  open: number;
  done: number;
  /** Open tasks that were planned for an earlier day. */
  carried: number;
  /** Sum of the planned durations of open tasks. Durations default to 30 minutes, so this is an estimate. */
  openMinutes: number;
  eventMinutes: number;
};

export function dayAgenda(tasks: Task[], events: CalendarEvent[], date: string): Agenda {
  const due = tasks.filter((task) => !task.deletedAt && occursOn(task, date));
  const today = events.filter((event) => event.date === date);
  const entries: AgendaEntry[] = [
    ...due.map((task): AgendaEntry => ({ kind: 'task', id: task.id, time: task.time, duration: task.duration, task, done: doneOn(task, date) })),
    ...today.filter((event) => event.time).map((event): AgendaEntry => ({ kind: 'event', id: event.id, time: event.time!, duration: event.duration, event, done: false })),
  ].sort((a, b) => Number(a.done) - Number(b.done)
    || (a.time ? toMinutes(a.time) : 9999) - (b.time ? toMinutes(b.time) : 9999)
    || (a.kind === 'task' && b.kind === 'task'
      ? SLOT_RANK[a.task.slot] - SLOT_RANK[b.task.slot] || PRIORITY_RANK[a.task.priority] - PRIORITY_RANK[b.task.priority] || a.task.order - b.task.order
      : 0));
  const open = due.filter((task) => !doneOn(task, date));
  return {
    date, entries, allDay: today.filter((event) => !event.time),
    total: due.length, open: open.length, done: due.length - open.length,
    carried: open.filter((task) => isCarried(task, date)).length,
    openMinutes: open.reduce((sum, task) => sum + task.duration, 0),
    eventMinutes: today.reduce((sum, event) => sum + (event.time ? event.duration : 0), 0),
  };
}

/** Open one-off tasks from earlier days count as today's, as in the planner. Pure: nothing is stored. */
export function carryOver(tasks: Task[], today: string): Task[] {
  return tasks.map((task) => (task.repeat === 'none' && !task.done && !task.deletedAt && task.date && task.date < today
    ? { ...task, date: today, rolledFrom: task.rolledFrom ?? task.date } : task));
}

export function isCarried(task: Pick<Task, 'rolledFrom'>, date: string) {
  return !!task.rolledFrom && task.rolledFrom < date;
}

/** The appointment or timed task that is running or comes next. */
export function nextEntry(agenda: Agenda, nowMinutes: number): AgendaEntry | null {
  return agenda.entries.find((entry) => !entry.done && entry.time && toMinutes(entry.time) + entry.duration > nowMinutes) ?? null;
}

const DAY = new Intl.DateTimeFormat('de-AT', { weekday: 'long', timeZone: 'UTC' });
const DATE = new Intl.DateTimeFormat('de-AT', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "seit gestern offen", "seit Montag offen", "seit 12. Dez. offen" */
export function openSince(from: string, today: string): string {
  const day = new Date(`${from}T12:00:00Z`);
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - day.getTime()) / 86_400_000);
  return `seit ${days <= 1 ? 'gestern' : days < 7 ? DAY.format(day) : DATE.format(day)} offen`;
}

/** The day a task was finished on, or null while it is open. Without a timestamp the planned day stands in. */
export function finishedOn(task: Task): string[] {
  if (task.repeat !== 'none') return task.completedDates;
  if (!task.done) return [];
  if (task.completedAt) {
    // Same turn of the day as everywhere: before 01:00 still counts to the evening before.
    return [new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(new Date(Date.parse(task.completedAt) - 3_600_000))];
  }
  return task.date ? [task.date] : [];
}
