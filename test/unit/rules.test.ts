import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAILY_HABITS, WEEKLY_HABITS, countedDays, dailyHabitsOn, habitTotals, weeklyValue } from '@/lib/habits';
import { goalPeriodEnd } from '@/lib/goals';
import { buildUpcoming, startOfToday } from '@/lib/subscriptions/schedule';
import { xpDelta, xpLabel } from '@/lib/xp';

const at = (iso: string, run: () => void) => {
  const real = Date.now;
  const RealDate = Date;
  const fixed = RealDate.parse(iso);
  // appToday() reads Date.now(); nothing else here depends on the clock.
  Date.now = () => fixed;
  try { run(); } finally { Date.now = real; }
};

test('XP: tick, untick and tick again always end at one award', () => {
  const book: { xpGained: number; createdAt: number }[] = [];
  const settle = (active: boolean, amount = 30) => {
    const xp = xpDelta(book, active, amount);
    if (xp) book.push({ xpGained: xp, createdAt: book.length + 1 });
    return xp;
  };
  assert.equal(settle(true), 30);
  assert.equal(settle(true), 0, 'the same request again books nothing');
  assert.equal(settle(false), -30);
  assert.equal(settle(false), 0);
  assert.equal(settle(true), 30);
  assert.equal(book.reduce((sum, entry) => sum + entry.xpGained, 0), 30);
});

test('XP: a grown streak does not raise an award that was already given', () => {
  assert.equal(xpDelta([{ xpGained: 30, createdAt: 1 }], true, 52), 0);
});

test('XP: old entries with a partial penalty are settled without a loss', () => {
  const old = [{ xpGained: 30, createdAt: 1 }, { xpGained: -18, createdAt: 2 }];
  assert.equal(xpDelta(old, true, 30), 18, 'ticking again tops up to the full award');
  assert.equal(xpDelta(old, false, 30), -12, 'the rest is taken back');
  assert.equal(xpDelta([{ xpGained: -18, createdAt: 1 }], false, 30), 0, 'never below zero');
});

test('XP: every source has a readable German label', () => {
  for (const habit of [...DAILY_HABITS, ...WEEKLY_HABITS]) assert.equal(xpLabel(habit.key), habit.label);
  assert.match(xpLabel(`${DAILY_HABITS[0].key}_missed`), /zurückgenommen/);
  assert.doesNotMatch(xpLabel('goal_completed'), /_/);
});

test('goals: a week ends on Sunday, a month on its last day', () => {
  assert.equal(goalPeriodEnd({ period: 'week', month: '2026-12-21' }), '2026-12-27');
  assert.equal(goalPeriodEnd({ period: 'month', month: '2026-02-01' }), '2026-02-28');
  assert.equal(goalPeriodEnd({ period: 'month', month: '2028-02-01' }), '2028-02-29');
});

test('weekly habits: counter takes the highest value, checkbox any tick', () => {
  const counter = WEEKLY_HABITS.find((habit) => habit.notionType === 'counter')!;
  const checkbox = WEEKLY_HABITS.find((habit) => habit.notionType !== 'counter')!;
  assert.equal(weeklyValue(counter, []), 0);
  assert.equal(weeklyValue(checkbox, [{ date: '2026-12-21', habits: {} }, { date: '2026-12-22', habits: { [checkbox.key]: true } }] as never), 1);
});

test('subscriptions: "today" is the day in Vienna, not in UTC', () => {
  // 23:30 UTC on 31 December is 00:30 in Vienna, still the app day of the 31st.
  at('2026-12-31T23:30:00Z', () => assert.equal(startOfToday().toISOString().slice(0, 10), '2026-12-31'));
  // One hour later the app day has turned over while UTC still says 1 January.
  at('2027-01-01T00:30:00Z', () => assert.equal(startOfToday().toISOString().slice(0, 10), '2027-01-01'));
  // In summer Vienna is two hours ahead: 23:30 UTC is already the next day.
  at('2026-07-14T23:30:00Z', () => {
    assert.equal(startOfToday().toISOString().slice(0, 10), '2026-07-15');
    const [next] = buildUpcoming([{ id: 'a', service: 'Test', amount: 5, interval: 'Monatlich', status: 'Aktiv', category: 'Test', anchor: '2026-01-15', yearlyEur: 60 }]);
    assert.deepEqual([next.dueDate, next.daysUntil], ['2026-07-15', 0]);
  });
});

test('habit rate: finished days only, without vacation, the future and the time before tracking', () => {
  const all = (date: string) => Object.fromEntries(dailyHabitsOn(date).map((habit) => [habit.key, true]));
  const days = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'];
  const today = '2026-12-24';
  const size = dailyHabitsOn(today).length;
  const rows = new Map([
    ['2026-12-21', { habits: all('2026-12-21') }],
    ['2026-12-22', { habits: {}, vacation: true }],
    ['2026-12-24', { habits: all(today) }],
  ]);
  // 21st complete, 22nd vacation, 23rd without an entry, 24th still running.
  assert.deepEqual(habitTotals(days, rows, today, '2026-12-21'), { done: size, possible: 2 * size, days: 2, perfect: 2 });
  assert.equal(habitTotals(days, rows, today).days, 3, 'without a first day the 20th counts as well');
  assert.deepEqual(habitTotals([today], rows, today), { done: 0, possible: 0, days: 0, perfect: 1 }, 'a rate of nothing, not of zero');
});

test('per habit: today counts once it is ticked, never as missed', () => {
  const habit = DAILY_HABITS.find((entry) => !entry.since)!;
  const days = ['2026-12-23', '2026-12-24'];
  assert.deepEqual(countedDays(habit, days, new Map(), '2026-12-24'), ['2026-12-23']);
  assert.deepEqual(countedDays(habit, days, new Map([['2026-12-24', { habits: { [habit.key]: true } }]]), '2026-12-24'), days);
});
