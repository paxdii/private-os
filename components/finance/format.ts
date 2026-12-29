// Shared formatting + design tokens for the Finance tab.
import type { AssetClass, FinanceActivity } from '@/lib/finance/types';

export function eur(n: number, opts: { decimals?: boolean } = {}): string {
  return new Intl.NumberFormat('de-AT', {
    style: 'currency', currency: 'EUR',
    minimumFractionDigits: opts.decimals ? 2 : 0,
    maximumFractionDigits: opts.decimals ? 2 : 0,
  }).format(Number.isFinite(n) ? n : 0);
}

// German decimals everywhere: "€ 141,20" next to "+11.0%" reads like two apps.
const decimal = (n: number, digits: number) =>
  n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });

// Compact for axis ticks: 17,6k
export function eurCompact(n: number): string {
  if (Math.abs(n) >= 1000) return `${decimal(n / 1000, n % 1000 === 0 ? 0 : 1)}k`;
  return `${Math.round(n)}`;
}

export function pct(fraction: number, digits = 1): string {
  return `${decimal(fraction * 100, digits)}\u00a0%`;
}

export function signedPct(fraction: number, digits = 1): string {
  return `${fraction >= 0 ? '+' : ''}${pct(fraction, digits)}`;
}

/** Axis tick for a day: "Mai 26" */
export function monthTick(date: string): string {
  const month = new Date(`${date}T12:00:00Z`).toLocaleDateString('de-AT', { month: 'short', timeZone: 'UTC' });
  return `${month.replace('.', '')} ${date.slice(2, 4)}`;
}

const DAY = 86_400_000;
export const dayTime = (point: { date: string }) => Date.parse(`${point.date}T12:00:00Z`);
export const dayLabel = (time: number) => new Date(time).toLocaleDateString('de-AT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Props for an x-axis on which a month is as wide as a month. Snapshots are not
 *  evenly spaced, so one slot per point would squeeze sparse stretches together. */
export function timeAxis(points: { date: string }[]) {
  const from = points.length ? dayTime(points[0]) : 0;
  const to = points.length ? dayTime(points[points.length - 1]) : 0;
  const days = (to - from) / DAY;
  const byMonth = days > 75;
  const ticks: number[] = [];
  if (byMonth) {
    const step = [1, 2, 3, 6, 12, 24].find((months) => days / 30.4 / months <= 8) ?? 60;
    const start = new Date(from);
    for (let month = start.getUTCMonth() + 1; ; month++) {
      const tick = new Date(Date.UTC(start.getUTCFullYear(), month, 1, 12));
      if (tick.getTime() > to) break;
      if ((tick.getUTCFullYear() * 12 + tick.getUTCMonth()) % step === 0) ticks.push(tick.getTime());
    }
  } else {
    const step = Math.max(1, Math.ceil(days / 6));
    for (let time = from; time <= to; time += step * DAY) ticks.push(time);
  }
  return {
    dataKey: dayTime, type: 'number' as const, scale: 'time' as const, domain: ['dataMin', 'dataMax'] as [string, string], ticks,
    tickFormatter: (time: number) => {
      const date = new Date(time).toISOString().slice(0, 10);
      return byMonth ? monthTick(date) : new Date(time).toLocaleDateString('de-AT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    },
  };
}

export function signedEur(n: number): string {
  return `${n >= 0 ? '+' : ''}${eur(n, { decimals: true })}`;
}

// Status colors only (STYLE.md): green gains / red losses; neutral otherwise.
export function gainColor(v: number | null | undefined): string {
  if (v == null || v === 0) return 'var(--fg)';
  return v > 0 ? 'var(--success)' : 'var(--error)';
}

// Asset-class differentiation in charts/legends. Drawn from the four Tactile
// accents plus one desaturated step, so a five-slice donut still reads as one
// palette rather than a rainbow. Ordered by how much of the portfolio each
// class typically holds, so the two largest slices are the furthest apart in hue.
export const CLASS_COLOR: Record<AssetClass, string> = {
  stocks: '#7d93b0', // slate
  etf:    '#7ba888', // sage
  crypto: '#e8a33d', // amber
  metals: '#c97b5a', // clay
  cash:   '#6f6a70', // neutral — cash is the absence of a position
};

export const CLASS_LABEL: Record<AssetClass, string> = {
  stocks: 'Aktien', etf: 'ETFs', crypto: 'Krypto', metals: 'Edelmetalle', cash: 'Cash',
};

// Prices in the currency they are quoted in. Sub-unit coins (FET at 0.20)
// need more than two decimals to be readable.
export function money(n: number, currency = 'EUR', opts: { decimals?: number } = {}): string {
  const digits = opts.decimals ?? (Math.abs(n) < 1 ? 4 : 2);
  return new Intl.NumberFormat('de-AT', {
    style: 'currency', currency, minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits,
  }).format(Number.isFinite(n) ? n : 0);
}

// The other currency of a trade: what was typed when it was booked in dollars,
// otherwise the euro values at that day's exchange rate.
export function foreignValue(activity: FinanceActivity): { price?: string; amount?: string } {
  const { currency, usdRate } = activity;
  if (currency && currency !== 'EUR') return {
    price: activity.priceOriginal != null ? money(activity.priceOriginal, currency) : undefined,
    amount: activity.amountOriginal != null ? money(activity.amountOriginal, currency) : undefined,
  };
  if (!usdRate) return {};
  return {
    price: activity.price != null ? `≈ ${money(activity.price * usdRate, 'USD')}` : undefined,
    amount: activity.amount ? `≈ ${money(activity.amount * usdRate, 'USD')}` : undefined,
  };
}

/** "€ 2.008,68 (≈ $ 2.330,10)" */
export function priceBoth(activity: FinanceActivity): string {
  const foreign = foreignValue(activity).price;
  if (activity.price == null) return foreign || '';
  return foreign ? `${money(activity.price)} (${foreign})` : money(activity.price);
}
