// Today's body values against the person's own recent days, and patterns between
// two of them. Pure, shared by the Health page and the agent API, so both say the
// same thing about the same numbers.

export type BodyDay = { date: string; recovery?: number; hrv?: number; rhr?: number; strain?: number; sleepHours?: number };
export type BodyMetric = 'recovery' | 'hrv' | 'rhr' | 'strain' | 'sleepHours';

const DAY_MS = 86_400_000;
const at = (date: string) => Date.parse(`${date}T12:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY_MS);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const variance = (values: number[]) => { const m = mean(values); return values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1); };

/** Fewer measurements than this make an average that says nothing. */
export const MIN_BASELINE_DAYS = 7;

export type Baseline = {
  /** The day the value was measured on. */
  date: string;
  value: number;
  average: number | null;
  /** How many of the preceding days carried a measurement. */
  days: number;
  delta: number | null;
  /** `usual` while the value lies within half a standard deviation of the average. */
  level: 'higher' | 'lower' | 'usual' | null;
};

/**
 * The newest measurement up to `date` (at most `maxAge` days old) compared with the
 * `window` days before it. The measured day itself is not part of its own average.
 */
export function baseline(rows: BodyDay[], metric: BodyMetric, date: string, { window = 30, maxAge = 2 } = {}): Baseline | null {
  const measured = rows.filter((row) => isNumber(row[metric]) && row.date <= date).sort((a, b) => b.date.localeCompare(a.date));
  const latest = measured[0];
  if (!latest || daysBetween(latest.date, date) > maxAge) return null;
  const value = latest[metric]!;
  const before = measured.filter((row) => { const age = daysBetween(row.date, latest.date); return age > 0 && age <= window; }).map((row) => row[metric]!);
  if (before.length < MIN_BASELINE_DAYS) return { date: latest.date, value, average: null, days: before.length, delta: null, level: null };
  const average = mean(before);
  const delta = value - average;
  const usual = Math.abs(delta) <= Math.sqrt(variance(before)) / 2;
  return { date: latest.date, value, average, days: before.length, delta, level: usual ? 'usual' : delta > 0 ? 'higher' : 'lower' };
}

export type Pattern = {
  key: 'sleep_recovery' | 'strain_recovery';
  withDays: number; withoutDays: number;
  withAverage: number; withoutAverage: number;
  difference: number;
  /** The difference is larger than twice its standard error, so probably not chance. */
  clear: boolean;
};

const MIN_GROUP = 10;
export const LONG_NIGHT_HOURS = 7;
export const HARD_DAY_STRAIN = 14;

function split(key: Pattern['key'], pairs: { hit: boolean; value: number }[]): Pattern | null {
  const yes = pairs.filter((p) => p.hit).map((p) => p.value);
  const no = pairs.filter((p) => !p.hit).map((p) => p.value);
  if (yes.length < MIN_GROUP || no.length < MIN_GROUP) return null;
  const difference = mean(yes) - mean(no);
  const error = Math.sqrt(variance(yes) / yes.length + variance(no) / no.length);
  return { key, withDays: yes.length, withoutDays: no.length, withAverage: mean(yes), withoutAverage: mean(no), difference, clear: Math.abs(difference) > 2 * error };
}

/** What tends to occur together. Observations only: they do not say what caused what. */
export function patterns(rows: BodyDay[], date: string, window = 90): Pattern[] {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const recent = rows.filter((row) => { const age = daysBetween(row.date, date); return age >= 0 && age < window; });
  const previous = (day: string) => byDate.get(new Date(at(day) - DAY_MS).toISOString().slice(0, 10));
  return [
    split('sleep_recovery', recent.filter((r) => isNumber(r.recovery) && isNumber(r.sleepHours)).map((r) => ({ hit: r.sleepHours! >= LONG_NIGHT_HOURS, value: r.recovery! }))),
    split('strain_recovery', recent.flatMap((r) => { const strain = previous(r.date)?.strain; return isNumber(r.recovery) && isNumber(strain) ? [{ hit: strain >= HARD_DAY_STRAIN, value: r.recovery }] : []; })),
  ].filter((p): p is Pattern => !!p);
}

export function patternText(p: Pattern): string {
  const [when, otherwise] = p.key === 'sleep_recovery'
    ? [`Nach Nächten ab ${LONG_NIGHT_HOURS} Stunden`, 'nach kürzeren']
    : [`Am Tag nach hoher Belastung (ab ${HARD_DAY_STRAIN})`, 'sonst'];
  const numbers = `lag deine Erholung im Schnitt bei ${Math.round(p.withAverage)} %, ${otherwise} bei ${Math.round(p.withoutAverage)} %`;
  return `${when} ${numbers} (${p.withDays} gegen ${p.withoutDays} Tage).${p.clear ? '' : ' Der Unterschied ist zu klein, um etwas daraus zu schließen.'}`;
}
