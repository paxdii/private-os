// Time-weighted portfolio returns. Purchases, sales and cash movements all
// change the recorded portfolio value without being a gain, so every step
// between two value points is cleared of them before the steps are chained.
import type { FinanceActivity, ValuePoint } from './types';

/** Net money put into the portfolio after `from`, up to and including `to`. Fees and taxes count as cost. */
function externalFlow(activities: FinanceActivity[], from: string, to: string) {
  return activities.reduce((sum, item) => {
    const date = item.datetime.slice(0, 10);
    if (date <= from || date > to) return sum;
    const amount = Math.abs(item.amount || 0);
    const charges = Math.abs(item.fee || 0) + Math.abs(item.tax || 0);
    if (item.type === 'buy' || item.type === 'deposit' || item.type === 'transfer_in') return sum + amount + charges;
    if (item.type === 'sell' || item.type === 'withdrawal' || item.type === 'transfer_out') return sum - amount + charges;
    // Paid out, not part of the recorded value: money the portfolio earned.
    if (item.type === 'dividend' || item.type === 'interest') return sum - amount + charges;
    if (item.type === 'fees_taxes') return sum + amount + charges;
    return sum + charges;
  }, 0);
}

/**
 * Return between two neighbouring value points. The imported history and the
 * ledger's own valuation use different price sources, so the one step across
 * `cutoverDate` is treated as flat instead of as a gain or loss.
 */
export function stepReturn(activities: FinanceActivity[], from: ValuePoint, to: ValuePoint, cutoverDate?: string | null): number {
  if (cutoverDate && from.date < cutoverDate && to.date >= cutoverDate) return 0;
  return (to.value - from.value - externalFlow(activities, from.date, to.date)) / from.value;
}

export type YearReturn = { year: number; result: number; from: string; to: string };

/** Return per calendar year, from the last value of the year before to the last value of the year. */
export function yearlyReturns(series: ValuePoint[], activities: FinanceActivity[], cutoverDate?: string | null): YearReturn[] {
  const points = series.filter((point) => Number.isFinite(point.value) && point.value > 0).sort((a, b) => a.date.localeCompare(b.date));
  const years = new Map<number, YearReturn>();
  for (let i = 1; i < points.length; i++) {
    const year = Number(points[i].date.slice(0, 4));
    const entry = years.get(year) || { year, result: 0, from: points[i - 1].date, to: points[i].date };
    entry.result = (1 + entry.result) * (1 + stepReturn(activities, points[i - 1], points[i], cutoverDate)) - 1;
    entry.to = points[i].date;
    years.set(year, entry);
  }
  return [...years.values()];
}

/** Whole-period return, all steps chained (0..1). Null with fewer than two values. */
export function timeWeightedReturn(series: ValuePoint[], activities: FinanceActivity[], cutoverDate?: string | null): number | null {
  const points = series.filter((point) => Number.isFinite(point.value) && point.value > 0).sort((a, b) => a.date.localeCompare(b.date));
  if (points.length < 2) return null;
  let growth = 1;
  for (let i = 1; i < points.length; i++) growth *= 1 + stepReturn(activities, points[i - 1], points[i], cutoverDate);
  return growth - 1;
}

/**
 * Fees and taxes that no realised or unrealised gain contains yet. A sale's gain
 * is already net of its charges and a purchase's charges are part of the cost
 * basis, so subtracting those again would count them twice.
 */
export function chargesOutsideGains(activities: FinanceActivity[]): number {
  return activities.reduce((sum, item) => {
    const charges = Math.abs(item.fee || 0) + Math.abs(item.tax || 0);
    if (item.type === 'fees_taxes') return sum + Math.abs(item.amount || 0) + charges;
    return item.type === 'dividend' || item.type === 'interest' ? sum + charges : sum;
  }, 0);
}

const YEAR_MS = 31_557_600_000;

/**
 * Money-weighted return per year in percent (IZF). Covers what was bought and
 * sold: cash has no purchase, so neither its balance nor its deposits belong
 * here. `value` is today's worth of the same holdings.
 */
export function xirr(activities: FinanceActivity[], value: number, now = Date.now()): number | null {
  const flows = activities.flatMap((item) => {
    const date = Date.parse(item.datetime);
    if (!Number.isFinite(date)) return [];
    const amount = Math.abs(item.amount || 0);
    const charges = Math.abs(item.fee || 0) + Math.abs(item.tax || 0);
    if (item.type === 'buy' || item.type === 'transfer_in' || item.type === 'fees_taxes') return [{ date, amount: -(amount + charges) }];
    if (item.type === 'sell' || item.type === 'transfer_out' || item.type === 'dividend' || item.type === 'interest') return [{ date, amount: amount - charges }];
    return [];
  });
  if (!flows.length || value < 0) return null;
  flows.push({ date: now, amount: value });
  flows.sort((a, b) => a.date - b.date);
  const first = flows[0].date;
  const npv = (rate: number) => flows.reduce((sum, flow) => sum + flow.amount / Math.pow(1 + rate, (flow.date - first) / YEAR_MS), 0);
  let low = -0.9999, high = 10;
  if (!(npv(low) * npv(high) <= 0)) return null;
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    if (npv(low) * npv(mid) <= 0) high = mid; else low = mid;
  }
  return ((low + high) / 2) * 100;
}
