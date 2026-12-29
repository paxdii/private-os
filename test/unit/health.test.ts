import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseline, patterns, patternText, type BodyDay } from '@/lib/health/baseline';

const TODAY = '2026-12-24';
const day = (ago: number) => new Date(Date.parse(`${TODAY}T12:00:00Z`) - ago * 86_400_000).toISOString().slice(0, 10);

test('baseline: the measured day is not part of its own average', () => {
  const rows: BodyDay[] = [{ date: TODAY, hrv: 90 }, ...Array.from({ length: 10 }, (_, i) => ({ date: day(i + 1), hrv: i % 2 ? 58 : 62 }))];
  const result = baseline(rows, 'hrv', TODAY)!;
  assert.deepEqual([result.average, result.delta, result.level, result.days], [60, 30, 'higher', 10]);
});

test('baseline: small swings are usual, few measurements give no verdict', () => {
  const rows: BodyDay[] = [{ date: TODAY, recovery: 61 }, ...Array.from({ length: 10 }, (_, i) => ({ date: day(i + 1), recovery: i % 2 ? 50 : 70 }))];
  assert.equal(baseline(rows, 'recovery', TODAY)!.level, 'usual');
  const few = baseline(rows.slice(0, 5), 'recovery', TODAY)!;
  assert.deepEqual([few.value, few.average, few.level], [61, null, null]);
});

test('baseline: says which day the value is from and drops stale ones', () => {
  assert.equal(baseline([{ date: day(1), rhr: 52 }, { date: TODAY, strain: 4 }], 'rhr', TODAY)!.date, day(1));
  assert.equal(baseline([{ date: day(3), rhr: 52 }], 'rhr', TODAY), null);
});

test('patterns: compares groups, needs enough days, marks chance as chance', () => {
  const clear: BodyDay[] = Array.from({ length: 40 }, (_, i) => ({ date: day(i), sleepHours: i % 2 ? 8 : 6, recovery: (i % 2 ? 70 : 50) + (i % 3) }));
  const [sleep] = patterns(clear, TODAY);
  assert.deepEqual([sleep.withDays, sleep.withoutDays, sleep.clear, Math.round(sleep.difference)], [20, 20, true, 20]);
  assert.match(patternText(sleep), /ab 7 Stunden .* 71 %, nach kürzeren bei 51 % \(20 gegen 20 Tage\)\.$/);
  const noise: BodyDay[] = Array.from({ length: 40 }, (_, i) => ({ date: day(i), sleepHours: i % 2 ? 8 : 6, recovery: 40 + ((i * 17) % 41) }));
  assert.equal(patterns(noise, TODAY)[0].clear, false);
  assert.match(patternText(patterns(noise, TODAY)[0]), /zu klein/);
  assert.deepEqual(patterns(clear.slice(0, 12), TODAY), []);
});

test('patterns: strain belongs to the morning after', () => {
  const rows: BodyDay[] = Array.from({ length: 40 }, (_, i) => ({ date: day(i), strain: i % 2 ? 16 : 8, recovery: i % 2 ? 70 : 45 }));
  const strain = patterns(rows, TODAY).find((p) => p.key === 'strain_recovery')!;
  assert.equal(Math.round(strain.withAverage), 45, 'the day after a hard day');
});
