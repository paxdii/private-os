'use client';
import Link from 'next/link';
import { useState } from 'react';
import { IconCalendar, IconCheck, IconPlus, IconRepeat } from '@/components/icons';
import { useCachedFetch } from '@/lib/fetchCache';
import { isCarried, nextEntry, openSince, type AgendaEntry } from '@/lib/todo/agenda';
import type { SubscriptionsSummary } from '@/lib/subscriptions/types';
import { TaskIcon } from '@/app/todo/TaskRow';
import { durationLabel, feedTint, slotLabels } from '@/app/todo/shared';
import type { AgendaState } from './useAgenda';

const VISIBLE = 7;
const euro = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' });

/** What is on today: open tasks and appointments in order, ticked and added right here. */
export function AgendaCard({ state, today, minutes }: { state: AgendaState; today: string; minutes: number }) {
  const [expanded, setExpanded] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const { agenda, visible } = state;

  const open = visible?.entries.filter((entry) => !entry.done) ?? [];
  const done = visible?.entries.filter((entry) => entry.done) ?? [];
  const shown = expanded ? open : open.slice(0, VISIBLE);
  const next = visible ? nextEntry(visible, minutes) : null;
  // The time column only exists when a row on screen has a time; without one the rows start at the edge.
  const timed = [...shown, ...(showDone ? done : [])].some((entry) => entry.time);

  return (
    <section className="card" aria-labelledby="agenda-title">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-3">
          <h2 id="agenda-title" className="h2">Aufgaben</h2>
          {!!agenda?.total && <span className="truncate text-sm text-secondary tabular-nums">{agenda.done} von {agenda.total} erledigt</span>}
        </div>
        <Link href="/todo" className="btn-ghost btn-sm shrink-0">Planer</Link>
      </div>

      {state.error && (
        <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-red">
          <span>{state.error}</span>
          <button type="button" className="btn-ghost btn-sm" onClick={() => void state.refresh()}>Neu laden</button>
        </div>
      )}

      {state.loading && <div className="mt-3 space-y-2" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-tile bg-elevated" />)}</div>}

      {visible && (
        <>
          {visible.allDay.length > 0 && (
            <p className="mt-3 flex items-center gap-2 text-sm text-secondary">
              <IconCalendar size={15} className="shrink-0 text-muted" />
              <span className="min-w-0 truncate">Ganztägig: {visible.allDay.map((event) => event.title).join(', ')}</span>
            </p>
          )}
          {open.length > 0 ? (
            <ul className="-mx-2 mt-2">
              {shown.map((entry) => <Row key={`${entry.kind}-${entry.id}`} entry={entry} today={today} state={state} isNext={next?.id === entry.id} timed={timed} />)}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-secondary">
              {done.length ? 'Alles erledigt für heute.' : 'Für heute ist nichts geplant.'}
            </p>
          )}
          {open.length > VISIBLE && (
            <button type="button" className="mt-1 min-h-11 text-sm font-semibold text-secondary hover:text-primary" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
              {expanded ? 'Weniger anzeigen' : `${open.length - VISIBLE} weitere anzeigen`}
            </button>
          )}
          {done.length > 0 && (
            <>
              <button type="button" className="min-h-11 text-sm font-semibold text-muted hover:text-primary" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
                {showDone ? 'Erledigte ausblenden' : `${done.length} erledigt`}
              </button>
              {showDone && <ul className="-mx-2">{done.map((entry) => <Row key={entry.id} entry={entry} today={today} state={state} isNext={false} timed={timed} />)}</ul>}
            </>
          )}
          <QuickAdd onAdd={state.add} today={today} />
          {state.calendarFailed && <p className="mt-3 text-xs text-muted">Die Kalender sind gerade nicht erreichbar, Termine fehlen hier.</p>}
        </>
      )}
      <UpcomingCharges />
    </section>
  );
}

function Row({ entry, today, state, isNext, timed }: { entry: AgendaEntry; today: string; state: AgendaState; isNext: boolean; timed: boolean }) {
  if (entry.kind === 'event') {
    const { event } = entry;
    const feed = state.feeds.find((f) => f.id === event.feedId);
    const tint = feedTint(feed?.color ?? 0);
    return (
      <li className="flex min-h-[52px] items-center gap-3 px-2">
        {timed && <Time value={event.time} strong={isNext} />}
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${tint} 22%, var(--surface-2))`, color: tint }} aria-hidden><IconCalendar size={16} /></span>
        <span className="min-w-0 flex-1 py-2">
          <span className="tile__name line-clamp-2">{event.title}</span>
          <span className="tile__sub block truncate"><InlineTime value={event.time} strong={isNext} more={!!(event.end || event.location || feed)} />{[event.end ? `bis ${event.end}` : null, event.location, feed?.name].filter(Boolean).join(' · ')}</span>
        </span>
      </li>
    );
  }
  const { task } = entry;
  const done = entry.done || state.settling.includes(task.id);
  const steps = task.subtasks.length ? `${task.subtasks.filter((s) => s.done).length} von ${task.subtasks.length} Schritten` : null;
  const carried = !done && isCarried(task, today);
  return (
    <li className="flex min-h-[52px] items-center gap-3 rounded-tile px-2 transition-colors hover:bg-elevated">
      {timed && <Time value={task.time} strong={isNext} />}
      <Link href={`/todo?task=${task.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-2">
        <TaskIcon emoji={task.emoji} theme={task.theme} size={36} />
        <span className="min-w-0 flex-1">
          <span className={`tile__name line-clamp-2 ${done ? 'text-muted line-through' : ''}`}>{task.title}</span>
          <span className="tile__sub flex items-center gap-1.5">
            {carried && <InlineTime value={task.time} strong={isNext} more />}
            {carried && <span className="whitespace-nowrap" style={{ color: 'var(--warning)' }}>{openSince(task.rolledFrom!, today)}</span>}
            {!carried && <span className="truncate"><InlineTime value={task.time} strong={isNext} more={!!(durationLabel(task.duration) || steps)} />{[task.time || task.slot === 'anytime' ? null : slotLabels[task.slot], durationLabel(task.duration), steps].filter(Boolean).join(' · ')}</span>}
            {task.priority === 'high' && !done && <span className="shrink-0 font-semibold" style={{ color: 'var(--error)' }}>Wichtig</span>}
            {task.repeat !== 'none' && <IconRepeat size={12} aria-hidden={false} aria-label="wiederkehrend" className="shrink-0" />}
          </span>
        </span>
      </Link>
      <button
        type="button" onClick={() => void state.toggle(task)} aria-pressed={done}
        aria-label={done ? `${task.title} wieder öffnen` : `${task.title} erledigen`}
        className="-mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-full transition active:scale-90"
      >
        <span className={`disc ${done ? 'is-on' : ''}`}>{done && <IconCheck size={16} strokeWidth={3} className="check-pop" />}</span>
      </button>
    </li>
  );
}

/** Phones: the time leads the second line, so every row uses the full width. */
function InlineTime({ value, strong, more }: { value: string | null; strong: boolean; more: boolean }) {
  if (!value) return null;
  return <span className="whitespace-nowrap tabular-nums sm:hidden"><span className={strong ? 'font-semibold text-primary' : ''}>{value}</span>{more && ' · '}</span>;
}

/** From tablet width on: the time has its own column. */
function Time({ value, strong }: { value: string | null; strong: boolean }) {
  return <span className={`hidden w-11 shrink-0 text-right sm:block text-[13px] tabular-nums ${strong ? 'font-semibold text-primary' : 'text-muted'}`}>{value ?? ''}</span>;
}

function QuickAdd({ onAdd, today }: { onAdd: AgendaState['add']; today: string }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const day = await onAdd(text);
    setBusy(false);
    if (day === null) return; // the text stays, the card shows why
    setText('');
    // On another day it does not show up in this list, so say where it went.
    setNote(day === today ? null : `Eingeplant für ${new Date(`${day}T12:00:00Z`).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}.`);
  }

  return (
    <form onSubmit={submit} className="mt-3">
      <div className="flex items-center gap-2">
        <input
          className="input min-w-0 flex-1" value={text} onChange={(e) => { setText(e.target.value); setNote(null); }}
          placeholder="Neu, z. B. 14:30 Zahnarzt" aria-label="Neue Aufgabe" maxLength={300} enterKeyHint="done"
        />
        <button type="submit" className="btn-ghost grid h-11 w-11 shrink-0 place-items-center rounded-full p-0" disabled={!text.trim() || busy} aria-label="Aufgabe hinzufügen"><IconPlus size={18} /></button>
      </div>
      <p role="status" className="text-xs text-secondary empty:hidden mt-2">{note}</p>
    </form>
  );
}

/** Charges of the next three days. Says nothing when there are none. */
function UpcomingCharges() {
  const { data } = useCachedFetch<{ ok: boolean } & SubscriptionsSummary>('/api/subscriptions', 30 * 60_000);
  const soon = data?.upcoming?.filter((p) => p.daysUntil <= 3) ?? [];
  if (!soon.length) return null;
  const when = (days: number) => (days === 0 ? 'heute' : days === 1 ? 'morgen' : `in ${days} Tagen`);
  return (
    <p className="mt-4 border-t border-border pt-3 text-sm text-secondary">
      Abbuchung: {soon.map((p) => `${p.service} ${when(p.daysUntil)} (${euro.format(p.amount)})`).join(', ')}
    </p>
  );
}
