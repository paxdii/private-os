'use client';
import { Ring } from './Ring';
import { RecoveryRing } from './RecoveryRing';

type Day = { date?: string; recovery?: number; strain?: number; sleepHours?: number; sleepPerformance?: number; hrv?: number; rhr?: number };

export function WhoopHero({ day, loading, failed }: { day: Day | null; loading?: boolean; failed?: boolean }) {
  const empty = !day;
  const sleepValue = day?.sleepPerformance != null
    ? day.sleepPerformance / 100
    : day?.sleepHours != null
      ? Math.min(1, day.sleepHours / 8)
      : 0;
  return (
    <div className="card">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">WHOOP</span>
          {/* Live dot only when fresh data is present — a stalled sync (no current
              row) must not look "live", which previously masked week-old values. */}
          <span
            className={`w-2 h-2 rounded-full ${empty ? 'bg-secondary/40' : 'bg-green pulse-dot'}`}
            aria-hidden
          />
        </div>
        {day?.date
          ? <span className="text-xs text-secondary">{new Date(`${day.date}T12:00:00Z`).toLocaleDateString('de-AT', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>
          : <span className="text-xs text-secondary">{loading ? 'Lädt …' : failed ? 'Nicht erreichbar' : 'Keine aktuellen Daten'}</span>}
      </div>
      <div className="grid grid-cols-3 gap-3 xl:gap-6">
        <RingStat
          value={sleepValue}
          color="#7d93b0"
          big={day?.sleepPerformance != null ? `${Math.round(day.sleepPerformance)} %` : day?.sleepHours != null ? `${day.sleepHours.toLocaleString('de-AT')} h` : '–'}
          label="Schlaf"
        />
        <div className="flex min-w-0 items-center justify-center text-center">
          <RecoveryRing recovery={day?.recovery} size={120} />
        </div>
        <RingStat
          value={Math.min(1, (day?.strain ?? 0) / 21)}
          color="#c97b5a"
          big={day?.strain != null ? day.strain.toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–'}
          label="Belastung"
        />
      </div>
      <div className="grid grid-cols-3 gap-3 mt-6 pt-5 border-t border-border text-xs">
        <Mini label="HRV" value={day?.hrv != null ? `${Math.round(day.hrv)} ms` : '–'} />
        <Mini label="Ruhepuls" value={day?.rhr != null ? `${Math.round(day.rhr)} bpm` : '–'} />
        <Mini label="Schlafdauer" value={day?.sleepHours != null ? `${day.sleepHours.toLocaleString('de-AT')} h` : '–'} />
      </div>
    </div>
  );
}

function RingStat({ value, color, big, label }: { value: number; color: string; big: string; label: string }) {
  return (
    <div className="flex min-w-0 items-center justify-center text-center">
      <Ring value={value} color={color} size={120} stroke={10} label={big} sublabel={label} />
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-center">
      <div className="font-semibold text-primary">{value}</div>
      <div className="label mt-1">{label}</div>
    </div>
  );
}
