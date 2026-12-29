'use client';
// The chosen week in numbers, next to the text field where the reflection is written.
// All figures come from lib/agent/domains/week.ts, the same as get_weekly_review.
import type { WeekReview } from '@/lib/agent/domains/week';
import { appToday } from '@/lib/date';
import { useCachedFetch } from '@/lib/fetchCache';

type Answer = { ok: true; review: WeekReview };

const number = (value: number | undefined, digits = 0) => (value == null ? '–' : value.toLocaleString('de-AT', { maximumFractionDigits: digits }));

export function WeekReviewCard({ monday, written, onInsert }: {
  /** Monday of the week, YYYY-MM-DD. */
  monday: string;
  written: boolean;
  onInsert: (text: string) => void;
}) {
  const today = appToday();
  const { data, error, refresh } = useCachedFetch<Answer>(monday > today ? null : `/api/review/week?date=${monday}`, 0);
  const review = data?.review;
  const kw = review ? Number(review.week.iso_week.split('W')[1]) : null;

  if (monday > today) return <div className="card text-sm text-secondary">Diese Woche hat noch nicht begonnen.</div>;
  if (error && !review) {
    return (
      <div className="card">
        <p className="text-sm text-secondary">Die Zahlen dieser Woche konnten nicht geladen werden. Schreiben kannst du trotzdem.</p>
        <button type="button" className="btn-ghost btn-sm mt-3" onClick={() => refresh()}>Neu laden</button>
      </div>
    );
  }
  if (!review) return <div className="card h-72 animate-pulse" aria-busy="true" aria-label="Wochenzahlen laden" />;

  const { habits, health, tasks, sources } = review;
  const rows: { label: string; value: string; before?: string }[] = [
    { label: 'Habits', value: habits?.completion_pct == null ? '–' : `${number(habits.completion_pct)} %`, before: habits?.previous_completion_pct == null ? undefined : `${number(habits.previous_completion_pct)} %` },
    { label: 'Schlaf im Schnitt', value: health?.sleep_hours?.current == null ? '–' : `${number(health.sleep_hours.current, 1)} h`, before: health?.sleep_hours?.previous == null ? undefined : `${number(health.sleep_hours.previous, 1)} h` },
    { label: 'Erholung im Schnitt', value: health?.recovery_pct?.current == null ? '–' : `${number(health.recovery_pct.current)} %`, before: health?.recovery_pct?.previous == null ? undefined : `${number(health.recovery_pct.previous)} %` },
    { label: 'Aufgaben erledigt', value: number(tasks?.done), before: tasks ? number(tasks.previous_done) : undefined },
  ];
  const missing = [
    sources.habits === 'unavailable' && 'Habits', sources.health === 'unavailable' && 'WHOOP',
    sources.tasks === 'unavailable' && 'Aufgaben', sources.goals === 'unavailable' && 'Ziele',
  ].filter(Boolean);
  const notes = [
    ...(review.went_well.length ? ['Gut gelaufen:', ...review.went_well.map((line) => `- ${line}`)] : []),
    ...(review.still_open.length ? [review.week.running ? 'Noch offen:' : 'Offen geblieben:', ...review.still_open.map((line) => `- ${line}`)] : []),
  ].join('\n');

  return (
    <section className="card" aria-labelledby="week-review-title">
      <h2 id="week-review-title" className="h2">KW {kw} in Zahlen</h2>
      <p className="mt-1 text-sm text-secondary">
        {written ? 'Reflexion geschrieben.' : review.week.running ? 'Reflexion bis Sonntag offen.' : 'Keine Reflexion geschrieben.'}
      </p>

      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-xs text-secondary">
            <th scope="col" className="sr-only">Wert</th>
            <th scope="col" className="pb-1 text-right font-normal">{review.week.running ? 'bisher' : 'Woche'}</th>
            <th scope="col" className="pb-1 text-right font-normal">Vorwoche</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="py-1.5 text-left font-normal text-secondary">{row.label}</th>
              <td className="num py-1.5 text-right font-semibold">{row.value}</td>
              <td className="num w-20 py-1.5 text-right text-secondary">{row.before ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <Lines title="Gut gelaufen" lines={review.went_well} />
      <Lines title={review.week.running ? 'Noch offen' : 'Offen geblieben'} lines={review.still_open} />

      {notes && (
        <button type="button" className="btn-ghost btn-sm mt-4" onClick={() => onInsert(notes)}>In den Text übernehmen</button>
      )}
      <p className="mt-4 text-xs text-secondary">
        {missing.length > 0 && `Nicht erreichbar: ${missing.join(', ')}. `}
        {review.week.running ? 'Verglichen mit denselben Wochentagen der Vorwoche. Bei Habits zählen nur abgeschlossene Tage.' : 'Urlaubstage zählen bei Habits nicht mit.'}
      </p>
    </section>
  );
}

function Lines({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  const shown = lines.slice(0, 5);
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-1.5 space-y-1 text-sm text-secondary">
        {shown.map((line) => <li key={line}>{line}</li>)}
        {lines.length > shown.length && <li>und {lines.length - shown.length} weitere</li>}
      </ul>
    </div>
  );
}
