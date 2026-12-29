'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { WhoopHero } from '@/components/WhoopHero';
import { useCachedFetch, bustCache } from '@/lib/fetchCache';
import { IconRefresh } from '@/components/icons';
import { baseline, patterns, patternText, type BodyMetric } from '@/lib/health/baseline';
import { useAppDay } from '@/lib/useAppDay';
import { mergeCurrentDaily } from '@/lib/whoopMerge';
import { AnimatedTabs } from '@/components/AnimatedTabs';

// Charts pull in recharts — lazy-load them so the heavy library stays out of the
// initial bundle and loads only when the Health page actually renders.
const chartFallback = () => <div className="card h-56 animate-pulse" />;
const RecoveryChart = dynamic(() => import('@/components/WhoopCharts').then(m => m.RecoveryChart), { ssr: false, loading: chartFallback });
const StrainChart = dynamic(() => import('@/components/WhoopCharts').then(m => m.StrainChart), { ssr: false, loading: chartFallback });
const SleepChart = dynamic(() => import('@/components/WhoopCharts').then(m => m.SleepChart), { ssr: false, loading: chartFallback });
const HrvChart = dynamic(() => import('@/components/WhoopCharts').then(m => m.HrvChart), { ssr: false, loading: chartFallback });
const StepsChart = dynamic(() => import('@/components/WhoopCharts').then(m => m.StepsChart), { ssr: false, loading: chartFallback });
const SleepStagesChart = dynamic(() => import('@/components/WhoopCharts').then(m => m.SleepStagesChart), { ssr: false, loading: chartFallback });
const VitalMetricCharts = dynamic(() => import('@/components/WhoopCharts').then(m => m.VitalMetricCharts), { ssr: false, loading: chartFallback });
const TrendsOverview = dynamic(() => import('@/components/WhoopCharts').then(m => m.TrendsOverview), { ssr: false, loading: chartFallback });

// The static "Körperbefund" report (manual WHOOP-export analysis + blood panels).
// Lazy so its recharts trend + report code stay out of the initial Health bundle.
const Koerperbefund = dynamic(() => import('@/components/health/Koerperbefund').then(m => m.Koerperbefund), {
  ssr: false, loading: () => <div className="card h-96 animate-pulse" />,
});

type WhoopDay = {
  date: string;
  bodyWeightKg?: number;
  recovery?: number; strain?: number; sleepHours?: number; hrv?: number; rhr?: number; sleepPerformance?: number;
  sleepStages?: { light: number; deep: number; rem: number; awake: number };
  spo2?: number; respiratoryRate?: number; skinTempC?: number; steps?: number;
};

const HISTORY_DAYS = 180;

export default function HealthPage() {
  const { data, loading, error, refresh } = useCachedFetch<{ days: WhoopDay[] }>(
    `/api/whoop/daily?days=${HISTORY_DAYS}`,
    5 * 60_000,
  );
  const whoopDays = data?.days ?? [];
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const { today } = useAppDay();
  const [tab, setTab] = useState<'live' | 'report'>('live');
  const [trendDays, setTrendDays] = useState<14 | 30 | 90>(30);

  async function sync() {
    setSyncing(true);
    try {
      const r = await fetch(`/api/whoop/sync?days=${HISTORY_DAYS}`, { method: 'POST' });
      if (!r.ok) throw new Error('sync_failed');
      bustCache('/api/whoop/daily');
      window.dispatchEvent(new CustomEvent('whoop:changed'));
      await refresh();
      setSyncError(null);
    } catch {
      setSyncError('WHOOP konnte nicht abgeglichen werden. Verbinde WHOOP neu, falls das öfter passiert.');
    } finally { setSyncing(false); }
  }

  const last = mergeCurrentDaily(whoopDays);
  const currentWeight = [...whoopDays].reverse().find(d => d.bodyWeightKg != null)?.bodyWeightKg;
  const needsWhoopConnect = !!syncError || (!loading && !error && whoopDays.length === 0);
  const observed = patterns(whoopDays, today);

  return (
    <main className="max-w-7xl mx-auto px-4 md:px-8 pt-8 pb-12 min-w-0">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="h1">Gesundheit</h1>
          <p className="text-secondary text-sm mt-1">{tab === 'live' ? 'Erholung, Schlaf und Belastung aus WHOOP' : 'Jahresanalyse aus WHOOP-Export und Blutbefunden'}</p>
        </div>
        {/* Same sliding-pill tabs the rest of the dashboard uses, for consistency. */}
        <div className="control-row">
          {tab === 'live' && (
            <>
              <button onClick={sync} disabled={syncing} className="btn-ghost inline-flex items-center gap-1.5"><IconRefresh size={14} className={syncing ? 'animate-spin' : undefined} />{syncing ? 'Gleicht ab …' : 'Abgleichen'}</button>
              {needsWhoopConnect && <a href="/api/whoop/auth" className="btn btn-primary">WHOOP verbinden</a>}
            </>
          )}
          <AnimatedTabs<'live' | 'report'>
            tabs={[{ value: 'live', label: 'Aktuell' }, { value: 'report', label: 'Körperbefund' }]}
            value={tab}
            onChange={setTab}
          />
        </div>
      </div>

      {tab === 'report' && <div className="mt-8 min-w-0"><Koerperbefund /></div>}

      {tab === 'live' && <>

      {(syncError || (error && !data)) && (
        <div role="alert" className="notice notice--error mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>{syncError ?? 'Die Gesundheitsdaten konnten nicht geladen werden.'}</span>
          {!syncError && <button type="button" className="btn-ghost btn-sm" onClick={() => void refresh()}>Neu laden</button>}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <WhoopHero day={last || null} loading={loading} failed={!!error && !data} />
        <BaselineCard days={whoopDays} today={today} loading={loading} />
      </div>

      {loading ? (
        <div className="grid md:grid-cols-2 gap-5 mt-6">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="card h-56 animate-pulse" />)}</div>
      ) : (
        <>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="h2">Verlauf</h2>
              <p className="text-secondary text-xs mt-1">7-Tage-Mittel und Vergleich der letzten zwei Wochen</p>
            </div>
            <div className="seg" role="group" aria-label="Zeitraum der Trends">
              {([14, 30, 90] as const).map(days => <button key={days} type="button" className={trendDays === days ? 'on' : ''} aria-pressed={trendDays === days} onClick={() => setTrendDays(days)}>{days} Tage</button>)}
            </div>
          </div>
          <div className="mt-3"><TrendsOverview data={whoopDays} /></div>
          <div className="grid md:grid-cols-2 gap-5 mt-3">
            <RecoveryChart data={whoopDays} days={trendDays} />
            <StrainChart data={whoopDays} days={trendDays} />
            <SleepChart data={whoopDays} days={trendDays} />
            <HrvChart data={whoopDays} days={trendDays} />
            <SleepStagesChart data={whoopDays} days={trendDays} />
            <StepsChart data={whoopDays} days={trendDays} />
          </div>

          {observed.length > 0 && (
            <section className="mt-8" aria-labelledby="patterns-title">
              <h2 id="patterns-title" className="h2">Was zusammen auftritt</h2>
              <ul className="mt-3 max-w-3xl space-y-2 text-[15px] leading-relaxed">
                {observed.map(p => <li key={p.key} className={p.clear ? '' : 'text-secondary'}>{patternText(p)}</li>)}
              </ul>
              <p className="mt-3 max-w-3xl text-xs leading-relaxed text-muted">
                Aus den letzten 90 Tagen. Das zeigt einen Zusammenhang, keine Ursache. WHOOP rechnet den Schlaf selbst in die Erholung ein.
              </p>
            </section>
          )}

          <h2 className="h2 mt-8">Vitalwerte</h2>
          <div className="grid md:grid-cols-3 gap-5 mt-3">
            <VitalMetricCharts data={whoopDays} days={trendDays} />
          </div>

          <div className="mt-8">
            <BodyMetricCard weight={currentWeight} />
          </div>
        </>
      )}

      </>}
    </main>
  );
}

const COMPARED: { key: BodyMetric; label: string; unit: string; digits: number; better: 'higher' | 'lower' | null }[] = [
  { key: 'recovery', label: 'Erholung', unit: ' %', digits: 0, better: 'higher' },
  { key: 'sleepHours', label: 'Schlaf', unit: ' h', digits: 1, better: 'higher' },
  { key: 'hrv', label: 'HRV', unit: ' ms', digits: 0, better: 'higher' },
  { key: 'rhr', label: 'Ruhepuls', unit: ' bpm', digits: 0, better: 'lower' },
  // A running day has only part of its strain, so the last full day is compared.
  { key: 'strain', label: 'Belastung', unit: '', digits: 1, better: null },
];

function dayBefore(date: string) {
  return new Date(Date.parse(`${date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/** Each value next to the person's own last 30 days, with the day it was measured on. */
function BaselineCard({ days, today, loading }: { days: WhoopDay[]; today: string; loading: boolean }) {
  const yesterday = dayBefore(today);
  const rows = COMPARED.map(metric => ({ ...metric, result: baseline(days, metric.key, metric.key === 'strain' ? yesterday : today) }));
  const number = (value: number, digits: number) => value.toLocaleString('de-AT', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (
    <section className={`card ${loading ? 'animate-pulse' : ''}`} aria-labelledby="baseline-title">
      <h2 id="baseline-title" className="text-sm font-semibold">Im Vergleich zu deinen letzten 30 Tagen</h2>
      <dl className="mt-3 divide-y divide-white/[0.06]">
        {rows.map(({ key, label, unit, digits, better, result }) => {
          const good = result?.level === better;
          const tone = !result?.level || result.level === 'usual' || !better ? 'text-secondary' : good ? 'text-[var(--sage-2)]' : 'text-[var(--amber)]';
          const when = !result || result.date === today ? '' : result.date === yesterday ? 'gestern' : new Date(`${result.date}T12:00:00Z`).toLocaleDateString('de-AT', { weekday: 'long', timeZone: 'UTC' });
          return (
            <div key={key} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 py-2.5 sm:flex">
              <dt className="text-sm text-secondary sm:w-24 sm:shrink-0">{label}{when && <span className="ml-1.5 text-xs text-muted sm:ml-0 sm:block">{when}</span>}</dt>
              <dd className="text-lg font-semibold tabular-nums sm:w-20 sm:shrink-0">{result ? `${number(result.value, digits)}${unit}` : '–'}</dd>
              <dd className={`col-span-2 min-w-0 text-sm tabular-nums ${tone}`}>
                {!result ? 'keine aktuelle Messung'
                  : result.average == null ? 'noch zu wenige Tage zum Vergleichen'
                    : result.level === 'usual' ? `wie üblich (Ø ${number(result.average, digits)}${unit})`
                      : `${number(Math.abs(result.delta!), digits)}${unit === ' %' ? ' Punkte' : unit} ${result.delta! > 0 ? 'über' : 'unter'} deinem Schnitt von ${number(result.average, digits)}${unit}`}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function BodyMetricCard({ weight }: { weight?: number }) {
  return (
    <div className="card">
      <div className="flex items-center justify-between mb-3">
        <span className="label">Gewicht</span>
      </div>
      <div className="text-3xl font-semibold text-primary">
        {weight != null ? `${weight.toLocaleString('de-DE')} kg` : '–'}
      </div>
      <p className="text-secondary text-xs mt-3 leading-relaxed">
        Aus WHOOP. Ältere Werte liefert WHOOP nicht nach, gespeichert wird ab dem ersten Abgleich.
      </p>
    </div>
  );
}
