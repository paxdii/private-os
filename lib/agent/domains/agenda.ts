// The day's tasks and appointments, in the same order and with the same rules as
// the Today page (lib/todo/agenda.ts). Reads only: overdue tasks are counted to
// today without moving them, the planner does that when it is opened.
import { appToday } from '@/lib/date';
import { calendarEvents } from '@/lib/todo/calendar';
import { carryOver, dayAgenda, isCarried, type AgendaEntry } from '@/lib/todo/agenda';
import { listTasks } from '@/lib/todo/store';
import type { SourceStatus, Warnings } from '../envelope';
import { compact, plural, sentences } from '../format';

export async function buildAgenda(date: string, warn: Warnings) {
  const today = appToday();
  const [tasks, calendar] = await Promise.all([
    warn.guard('tasks.planner', () => listTasks(), null),
    warn.guard('tasks.calendar', () => calendarEvents(date, date), null),
  ]);
  for (const feed of calendar?.feeds ?? []) if (feed.error) warn.unavailable('tasks.calendar', `Kalender "${feed.name}": ${feed.error}`);

  const agenda = dayAgenda(date === today ? carryOver(tasks ?? [], today) : tasks ?? [], calendar?.events ?? [], date);
  const shape = (entry: AgendaEntry) => (entry.kind === 'event'
    ? compact({ type: 'event', title: entry.event.title, time: entry.time, end: entry.event.end, duration_min: entry.duration, location: entry.event.location })
    : compact({
        type: 'task', id: entry.id, title: entry.task.title, time: entry.time, duration_min: entry.duration,
        priority: entry.task.priority === 'none' ? undefined : entry.task.priority,
        slot: entry.time || entry.task.slot === 'anytime' ? undefined : entry.task.slot,
        recurring: entry.task.repeat === 'none' ? undefined : entry.task.repeat,
        open_since: isCarried(entry.task, date) ? entry.task.rolledFrom : undefined,
      }));
  const open = agenda.entries.filter((entry) => !entry.done);
  const events = agenda.entries.filter((entry) => entry.kind === 'event');
  const calendarDown = warn.failed('tasks.calendar');

  return {
    status: (!tasks ? 'unavailable' : agenda.total || events.length || agenda.allDay.length ? 'ok' : 'empty') as SourceStatus,
    calendar_status: (calendarDown ? 'unavailable' : calendar?.feeds.length ? 'ok' : 'empty') as SourceStatus,
    ...compact({
      open_count: tasks ? agenda.open : undefined,
      done_count: tasks ? agenda.done : undefined,
      carried_over_count: tasks ? agenda.carried : undefined,
      open_minutes_planned: agenda.openMinutes || undefined,
      all_day: agenda.allDay.map((event) => event.title),
      schedule: open.map(shape),
      done: agenda.entries.filter((entry) => entry.done).map((entry) => (entry.kind === 'task' ? entry.task.title : '')),
    }),
    summary: sentences(
      !tasks ? 'Die Aufgaben konnten nicht gelesen werden.'
        : agenda.open ? `${plural(agenda.open, 'Aufgabe', 'Aufgaben')} offen${agenda.carried ? `, davon ${agenda.carried} von früheren Tagen` : ''}: ${open.filter((e) => e.kind === 'task').slice(0, 6).map((e) => (e.kind === 'task' ? `${e.time ? `${e.time} ` : ''}${e.task.title}` : '')).join(', ')}.`
          : agenda.total ? 'Alle Aufgaben sind erledigt.' : 'Keine Aufgaben geplant.',
      events.length ? `${plural(events.length, 'Termin', 'Termine')}: ${events.map((e) => (e.kind === 'event' ? `${e.time} ${e.event.title}` : '')).join(', ')}.` : '',
      calendarDown ? 'Mindestens ein Kalender war nicht erreichbar, es können Termine fehlen.' : '',
    ),
  };
}
