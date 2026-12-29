'use client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import { DailyReflection } from '@/components/DailyReflection';
import { HabitCard } from '@/components/HabitCard';
import { IconChevronLeft, IconChevronRight, IconVacation } from '@/components/icons';
import { MorningRoutine } from '@/components/MorningRoutine';
import { WhoopHero } from '@/components/WhoopHero';
import { LevelButton } from '@/components/XPBar';
import { AlertBanner } from '@/components/finance/PriceAlerts';
import { AgendaCard } from '@/components/today/AgendaCard';
import { useAgenda } from '@/components/today/useAgenda';
import { bustCache, useCachedFetch } from '@/lib/fetchCache';
import { WEEKLY_HABITS, dailyHabitsOn, isVacationDay, isoWeekKey, weeklyCounterField, weeklyValue, type HabitDef } from '@/lib/habits';
import { postJson, saveHabitDay, saveHabitWeek, type DayView } from '@/lib/habitsClient';
import type { HabitDay } from '@/lib/notion';
import { nextEntry } from '@/lib/todo/agenda';
import { useAppDay, useOnReturn } from '@/lib/useAppDay';

const HabitsModal = dynamic(() => import('@/components/HabitsModal').then((mod) => mod.HabitsModal));

type WhoopDay = NonNullable<React.ComponentProps<typeof WhoopHero>['day']>;

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('de-AT', { ...options, timeZone: 'UTC' });

export default function TodayPage() {
  const { today, minutes } = useAppDay();
  // null follows the calendar, so an app left open overnight shows the new day.
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const isToday = date === today;

  const habitsQuery = useCachedFetch<DayView>(`/api/habits?date=${date}`, 30_000);
  // For today the merged endpoint: recovery and sleep as soon as WHOOP has them.
  const whoop = useCachedFetch<{ day: WhoopDay | null }>(isToday ? '/api/whoop/daily?today=1' : `/api/whoop/daily?date=${date}`, 5 * 60_000);
  const paused = useCachedFetch<{ pausedMonths: Record<string, string[]> }>('/api/habits/pause', 5 * 60_000);
  const agenda = useAgenda(today);

  // The stored day plus what was tapped since; the server's answer replaces it.
  const [view, setView] = useState<{ date: string; data: DayView } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showTracker, setShowTracker] = useState(false);
  useEffect(() => { if (habitsQuery.data) setView({ date, data: habitsQuery.data }); }, [habitsQuery.data, date]);

  const refreshHabits = habitsQuery.refresh;
  const onReturn = useCallback(() => { void refreshHabits(); }, [refreshHabits]);
  useOnReturn(onReturn);

  const current = view?.date === date ? view.data : null;
  const day: HabitDay = current?.day ?? { date, habits: {} };
  const week = current?.week ?? [];
  const streaks = current?.streaks ?? {};
  const onVacation = isVacationDay(day);
  const habits = dailyHabitsOn(date);
  const doneCount = habits.filter((h) => day.habits?.[h.key]).length;

  function show(change: (data: DayView) => DayView) {
    setView((prev) => ({ date, data: change(prev?.date === date ? prev.data : { day: null, week: [], streaks: {} }) }));
  }

  /** Show the change at once, then keep what the server stored. On failure the day goes back. */
  async function saveDay(patch: Partial<HabitDay>) {
    show((data) => {
      const base = data.day ?? { date, habits: {} };
      return { ...data, day: { ...base, ...patch, habits: { ...base.habits, ...patch.habits } } };
    });
    try {
      const saved = await saveHabitDay({ date, ...patch });
      show((data) => ({ day: saved.day, week: saved.week ?? data.week, streaks: saved.streaks ?? data.streaks }));
      setError(null);
    } catch (e) {
      // Take the ticks back right here: the reload below can fail for the same reason.
      // Journal text stays, the field still holds what was typed.
      const before = Object.fromEntries(Object.keys(patch.habits ?? {}).map((key) => [key, day.habits?.[key as keyof HabitDay['habits']]]));
      show((data) => ({ ...data, day: data.day && { ...data.day, habits: { ...data.day.habits, ...before } } }));
      setError(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.');
      await refreshHabits();
      throw e;
    }
  }
  const toggleHabit = (habit: HabitDef) => void saveDay({ habits: { [habit.key]: !day.habits?.[habit.key] } }).catch(() => {});

  async function saveWeekly(habit: HabitDef, value: number) {
    const field = weeklyCounterField(habit);
    const before = current;
    const apply = (d: HabitDay): HabitDay => (field ? { ...d, [field]: value } : { ...d, habits: { ...d.habits, [habit.key]: !!value } });
    show((data) => ({ ...data, day: data.day && apply(data.day), week: (data.week.length ? data.week : [{ date, habits: {} }]).map(apply) }));
    try {
      await saveHabitWeek(date, { [field ?? habit.key]: field ? value : !!value });
      setError(null);
    } catch (e) {
      if (before) setView({ date, data: before });
      setError(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.');
    }
    await refreshHabits();
  }

  async function endVacation() {
    try {
      await postJson('/api/habits/vacation', { start: date, end: date, on: false });
      bustCache('/api/habits');
      setError(null);
      await refreshHabits();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Der Urlaub konnte nicht entfernt werden.');
    }
  }

  const summary = isToday
    ? todaySummary(agenda.agenda, minutes, whoop.data?.day)
    : onVacation ? 'Urlaub, an diesem Tag wurde bewusst nicht getrackt.' : `${doneCount} von ${habits.length} Habits erledigt.`;

  return (
    <main className="max-w-7xl mx-auto px-4 md:px-8 pt-8 pb-12">
      <header className="flex flex-col gap-4 fade-in md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-3">
            <p className="label">{format(date, { weekday: 'long', day: 'numeric', month: 'long', year: isToday ? undefined : 'numeric' })}</p>
            <LevelButton className="lg:hidden" />
          </div>
          <h1 className="h1 mt-1 md:mt-2">{isToday ? greeting(minutes) : 'Rückblick'}</h1>
          <p className="mt-1.5 min-h-6 text-[15px] text-secondary">{summary}</p>
        </div>
        <nav className="flex items-center gap-2" aria-label="Tag wählen">
          <button type="button" onClick={() => setPicked(shiftDate(date, -1))} className="btn-ghost grid h-11 w-11 shrink-0 place-items-center rounded-full p-0" aria-label="Vorheriger Tag"><IconChevronLeft size={18} /></button>
          <button type="button" onClick={() => setPicked(null)} disabled={isToday} className="btn-ghost flex-1 text-sm tabular-nums md:min-w-32 md:flex-none">
            {isToday ? 'Heute' : 'Zurück zu heute'}
          </button>
          <button
            type="button" onClick={() => { const next = shiftDate(date, 1); setPicked(next >= today ? null : next); }} disabled={isToday}
            className="btn-ghost grid h-11 w-11 shrink-0 place-items-center rounded-full p-0 disabled:opacity-30" aria-label="Nächster Tag"
          ><IconChevronRight size={18} /></button>
        </nav>
      </header>

      <AlertBanner compact className="mt-6 !mb-0" />

      {(error || (habitsQuery.error && !current)) && (
        <div role="alert" className="notice notice--error sticky top-3 z-20 mt-6 flex items-center justify-between gap-3 text-sm">
          <span>{error ?? 'Der Tag konnte nicht geladen werden.'}</span>
          <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => { setError(null); void refreshHabits(); }}>Neu laden</button>
        </div>
      )}

      {onVacation && (
        <div className="card mt-6 flex flex-wrap items-center gap-3">
          <IconVacation size={20} className="shrink-0 text-muted" />
          <p className="min-w-0 flex-1 text-sm text-secondary">
            <strong className="font-semibold text-primary">Urlaub{day.vacationLabel ? `: ${day.vacationLabel}` : ''}.</strong> Der Tag zählt nicht als verpasst, deine Serien laufen weiter.
          </p>
          <button type="button" className="btn-ghost btn-sm" onClick={endVacation}>Urlaub entfernen</button>
        </div>
      )}

      {/* On phones both columns dissolve into one list: agenda, habits, body, week, journal. */}
      <div className="mt-6 flex flex-col gap-6 lg:mt-8 lg:grid lg:grid-cols-3 lg:items-start lg:gap-5">
        <div className="contents lg:col-span-2 lg:flex lg:flex-col lg:gap-7">
          {isToday && <div className="order-1 empty:hidden"><MorningRoutine /></div>}
          {isToday && <div className="order-2"><AgendaCard state={agenda} today={today} minutes={minutes} /></div>}

          <section className="order-3" aria-labelledby="habits-title">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-3">
                <h2 id="habits-title" className="h2">Habits</h2>
                {current && <span className="text-sm text-secondary tabular-nums">{onVacation ? 'Urlaub' : `${doneCount} von ${habits.length}`}</span>}
              </div>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setShowTracker(true)}>Tracker</button>
            </div>
            <div className={`mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 ${current ? '' : 'animate-pulse'}`}>
              {habits.map((habit) => (
                <HabitCard key={habit.key} habit={habit} done={!!day.habits?.[habit.key]} streak={streaks[habit.key]} onToggle={() => toggleHabit(habit)} />
              ))}
            </div>
          </section>

          <section className="order-5" aria-labelledby="week-title">
            <div className="flex items-baseline gap-3">
              <h2 id="week-title" className="h2">Diese Woche</h2>
              <span className="text-sm text-secondary">KW {Number(isoWeekKey(date).split('W')[1])}</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {WEEKLY_HABITS.map((habit) => {
                const value = weeklyValue(habit, week);
                return (
                  <HabitCard
                    key={habit.key} habit={habit} done={value >= habit.target} count={value}
                    paused={!!paused.data?.pausedMonths?.[habit.key]?.includes(date.slice(0, 7))}
                    onToggle={() => void saveWeekly(habit, value ? 0 : 1)}
                    onIncrement={(delta) => void saveWeekly(habit, Math.max(0, value + delta))}
                  />
                );
              })}
            </div>
          </section>
        </div>

        <div className="contents lg:block lg:space-y-5">
          <div className="order-4"><WhoopHero day={whoop.data?.day ?? null} loading={whoop.loading} failed={!!whoop.error && !whoop.data} /></div>
          <div className="order-6">
            <DailyReflection
              key={date}
              initial={{ dankbar: day.dankbar, intention: day.intention, gutGemacht: day.gutGemacht, besserMorgen: day.besserMorgen }}
              onSave={saveDay}
            />
          </div>
        </div>
      </div>

      {showTracker && <HabitsModal open onClose={() => { setShowTracker(false); void refreshHabits(); }} />}
    </main>
  );
}

/** The day in one sentence: what is open, what comes next, how rested. */
function todaySummary(agenda: ReturnType<typeof useAgenda>['agenda'], minutes: number, whoop?: WhoopDay | null): string {
  const parts: string[] = [];
  if (agenda) {
    const next = nextEntry(agenda, minutes);
    const open = agenda.open === 0 ? (agenda.total ? 'Alle Aufgaben erledigt' : 'Keine Aufgaben geplant')
      : `${agenda.open === 1 ? '1 Aufgabe' : `${agenda.open} Aufgaben`} offen`;
    parts.push(agenda.carried ? `${open}, davon ${agenda.carried} von früher` : open);
    if (next) parts.push(`Als Nächstes um ${next.time}: ${next.kind === 'event' ? next.event.title : next.task.title}`);
  }
  if (whoop?.recovery != null) parts.push(`Erholung ${Math.round(whoop.recovery)} %`);
  return parts.length ? `${parts.join('. ')}.` : '';
}

function greeting(minutes: number) {
  const hour = Math.floor(minutes / 60);
  if (hour < 5) return 'Gute Nacht';
  if (hour < 11) return 'Guten Morgen';
  if (hour < 17) return 'Guten Tag';
  if (hour < 23) return 'Guten Abend';
  return 'Gute Nacht';
}
