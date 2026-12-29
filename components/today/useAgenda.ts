'use client';
// Tasks and appointments of the current day for the Today page. Reads and writes
// the same routes as the planner, so both always show the same thing.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { postJson } from '@/lib/habitsClient';
import { useCachedFetch } from '@/lib/fetchCache';
import { useOnReturn } from '@/lib/useAppDay';
import { dayAgenda } from '@/lib/todo/agenda';
import { taskAppearance } from '@/lib/todo/appearance';
import { parseQuickTask } from '@/lib/todo/quick';
import { doneOn, slotForTime } from '@/lib/todo/schedule';
import type { CalendarEvent, CalendarFeed, Task } from '@/lib/todo/types';

type Calendar = { events: CalendarEvent[]; feeds: CalendarFeed[] };

export function useAgenda(today: string) {
  const tasksQuery = useCachedFetch<{ tasks: Task[] }>('/api/todo', 30_000);
  const calendarQuery = useCachedFetch<Calendar>(`/api/todo/calendar?from=${today}&to=${today}`, 5 * 60_000);
  const [tasks, setTasks] = useState<Task[] | undefined>(tasksQuery.data?.tasks);
  const [error, setError] = useState<string | null>(null);
  // Ticked a moment ago: the row stays where it is, so a slip can be undone on the spot.
  const [settling, setSettling] = useState<string[]>([]);
  const timers = useRef<number[]>([]);
  // A list that was requested before a tap must not undo that tap on screen.
  const writes = useRef(0);

  useEffect(() => { if (tasksQuery.data && writes.current === 0) setTasks(tasksQuery.data.tasks); }, [tasksQuery.data]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  const refreshTasks = tasksQuery.refresh;
  const refreshCalendar = calendarQuery.refresh;
  const refresh = useCallback(async () => { setError(null); await Promise.all([refreshTasks(), refreshCalendar()]); }, [refreshTasks, refreshCalendar]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const onReturn = useCallback(() => { void refresh(); }, [today]);
  useOnReturn(onReturn);

  // A new day carries unfinished tasks over on the server: fetch them again.
  const shownDay = useRef(today);
  useEffect(() => {
    if (shownDay.current === today) return;
    shownDay.current = today;
    void refreshTasks();
  }, [today, refreshTasks]);

  const save = useCallback(async (method: 'POST' | 'PATCH', body: object) => {
    writes.current += 1;
    try {
      const { task } = await postJson<{ ok: true; task: Task }>('/api/todo', body, method);
      setTasks((prev) => [...(prev ?? []).filter((t) => t.id !== task.id), task]);
      setError(null);
    } finally {
      writes.current -= 1;
      if (writes.current === 0) void refreshTasks();
    }
  }, [refreshTasks]);

  async function toggle(task: Task) {
    const done = !doneOn(task, today);
    const repeats = task.repeat !== 'none';
    const next: Task = repeats
      ? { ...task, completedDates: done ? [...task.completedDates, today] : task.completedDates.filter((d) => d !== today) }
      : { ...task, done };
    setTasks((prev) => prev?.map((t) => (t.id === task.id ? next : t)));
    if (done) {
      setSettling((prev) => [...prev, task.id]);
      timers.current.push(window.setTimeout(() => setSettling((prev) => prev.filter((id) => id !== task.id)), 2500));
    }
    try {
      await save('PATCH', { id: task.id, done, ...(repeats ? { occurrence: today } : {}) });
    } catch (e) {
      setTasks((prev) => prev?.map((t) => (t.id === task.id ? task : t)));
      setError(e instanceof Error ? e.message : 'Die Änderung wurde nicht gespeichert.');
    }
  }

  /** Resolves with the created task's day, or null when it could not be saved. */
  async function add(text: string): Promise<string | null> {
    const { title, date, time } = parseQuickTask(text, today);
    if (!title) return null;
    try {
      await save('POST', {
        id: crypto.randomUUID(), title, date, time, order: Date.now(), ...taskAppearance(title),
        // Like in the planner: a clock time comes with a reminder at the start.
        ...(time ? { slot: slotForTime(time), reminder: 0 } : {}),
      });
      return date;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Die Aufgabe wurde nicht gespeichert.');
      return null;
    }
  }

  const events = calendarQuery.data?.events;
  const agenda = useMemo(() => (tasks ? dayAgenda(tasks, events ?? [], today) : null), [tasks, events, today]);
  // The same day, but with freshly ticked tasks still in their old place.
  const visible = useMemo(() => (tasks ? dayAgenda(tasks.map((t) => (settling.includes(t.id)
    ? { ...t, done: false, completedDates: t.completedDates.filter((d) => d !== today) } : t)), events ?? [], today) : null), [tasks, events, today, settling]);

  return {
    agenda, visible, settling, refresh, toggle, add,
    feeds: calendarQuery.data?.feeds ?? [],
    calendarFailed: !!calendarQuery.error && !calendarQuery.data,
    loading: !tasks && !tasksQuery.error,
    error: error ?? (tasksQuery.error && !tasks ? 'Die Aufgaben konnten nicht geladen werden.' : null),
  };
}

export type AgendaState = ReturnType<typeof useAgenda>;
