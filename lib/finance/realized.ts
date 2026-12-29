// Realized gains per sale, grouped by position — the "Verlauf" of closed trades.
import type { FinanceActivity } from './types';

export type RealizedSale = {
  id: string;
  key: string;           // position key (assetId, else identifier or name)
  assetId?: string;
  name: string;
  identifier?: string;
  datetime: string;
  shares: number;
  proceedsEur: number;   // net of fees and taxes
  costEur: number;       // average cost of the sold shares
  gainEur: number;
  gainPct: number | null; // 0..1, null without a cost basis
  buyPrice: TradePrice | null;  // average purchase price per share, without fees
  sellPrice: TradePrice | null;
};

/** Price per share. `usd` is only set for assets that trade in dollars; `exact` when it was booked in dollars. */
export type TradePrice = { eur: number; usd?: number; exact?: boolean };

export type RealizedGroup = {
  key: string;
  assetId?: string;
  name: string;
  identifier?: string;
  sales: RealizedSale[];
  sharesSold: number;
  proceedsEur: number;
  gainEur: number;
  gainPct: number | null;
  lastSale: string;
  closed: boolean;       // no shares left after the last sale
};

// US shares and coins are quoted in dollars. Everything else (certificates,
// European shares, funds) was bought at a euro price and stays in euros.
function tradesInDollars(rows: FinanceActivity[], cryptoIds?: Set<string>): boolean {
  return rows.some((tx) => tx.currency === 'USD' || /^US[A-Z0-9]{9}\d$/.test(tx.identifier || '') || (!!tx.assetId && !!cryptoIds?.has(tx.assetId)));
}

// Dollars per euro for one trade: the booked rate, else that day's rate.
function dollarsPerEuro(tx: FinanceActivity): number | undefined {
  if (tx.currency === 'USD') return tx.amountOriginal && tx.amount ? Math.abs(tx.amountOriginal / tx.amount) : undefined;
  return tx.usdRate;
}

// Replays the ledger per position with average cost, the same method the
// asset recalculation uses. A gain stored on the sale itself (imported from
// Parqet) wins over the replay, since older buys may be missing there.
export function realizedHistory(activities: FinanceActivity[], cryptoIds?: Set<string>): RealizedGroup[] {
  const byKey = new Map<string, FinanceActivity[]>();
  for (const a of activities) {
    if (!['buy', 'sell', 'transfer_in', 'transfer_out'].includes(a.type)) continue;
    const key = a.assetId || a.identifier || a.name || '';
    if (!key) continue;
    byKey.set(key, [...(byKey.get(key) || []), a]);
  }

  const groups: RealizedGroup[] = [];
  for (const [key, rows] of byKey) {
    rows.sort((a, b) => a.datetime.localeCompare(b.datetime));
    let shares = 0;
    let cost = 0;
    // The same average without fees, in both currencies, for the price per share.
    let paidEur = 0;
    let paidUsd: number | undefined = tradesInDollars(rows, cryptoIds) ? 0 : undefined;
    const dollars = paidUsd != null;
    let exact = true;
    const sales: RealizedSale[] = [];
    for (const tx of rows) {
      const qty = Math.abs(Number(tx.shares) || 0);
      const fees = Math.abs(Number(tx.fee) || 0) + Math.abs(Number(tx.tax) || 0);
      if (tx.type === 'buy' || tx.type === 'transfer_in') {
        shares += qty;
        if (tx.type === 'buy') {
          cost += Math.abs(tx.amount) + fees;
          paidEur += Math.abs(tx.amount);
          const rate = dollarsPerEuro(tx);
          paidUsd = paidUsd != null && rate ? paidUsd + Math.abs(tx.amount) * rate : undefined;
          if (tx.currency !== 'USD') exact = false;
        }
        continue;
      }
      const removed = Math.min(shares, qty);
      const avg = shares > 0 ? cost / shares : 0;
      const soldCost = avg * removed;
      const avgEur = shares > 0 ? paidEur / shares : 0;
      const avgUsd = shares > 0 && paidUsd != null ? paidUsd / shares : undefined;
      paidEur = Math.max(0, paidEur - avgEur * removed);
      if (paidUsd != null) paidUsd = Math.max(0, paidUsd - (avgUsd || 0) * removed);
      shares = Math.max(0, shares - qty);
      cost = Math.max(0, cost - soldCost);
      if (tx.type !== 'sell') continue;
      const proceeds = Math.abs(tx.amount) - fees;
      const gain = tx.realizedGainNet != null ? tx.realizedGainNet : proceeds - soldCost;
      const basis = proceeds - gain;
      // An imported gain can rest on other lots than the plain average; scaling
      // keeps the price in line with the cost basis shown next to it.
      const scale = soldCost > 0.005 ? basis / soldCost : 0;
      const sellRate = dollars ? dollarsPerEuro(tx) : undefined;
      const sellEur = tx.price ?? (qty > 0 ? Math.abs(tx.amount) / qty : 0);
      sales.push({
        id: tx.id, key, assetId: tx.assetId, name: rows[rows.length - 1].name || tx.name || key, identifier: tx.identifier, datetime: tx.datetime, shares: qty, proceedsEur: proceeds, costEur: basis, gainEur: gain,
        gainPct: basis > 0.005 ? gain / basis : null,
        buyPrice: avgEur * scale > 0 ? { eur: avgEur * scale, usd: avgUsd ? avgUsd * scale : undefined, exact } : null,
        sellPrice: qty > 0 ? { eur: sellEur, usd: sellRate ? sellEur * sellRate : undefined, exact: tx.currency === 'USD' } : null,
      });
    }
    if (!sales.length) continue;
    const last = rows[rows.length - 1];
    const proceedsEur = sales.reduce((s, x) => s + x.proceedsEur, 0);
    const gainEur = sales.reduce((s, x) => s + x.gainEur, 0);
    const basis = proceedsEur - gainEur;
    sales.reverse();
    groups.push({
      key, assetId: last.assetId, name: last.name || key, identifier: last.identifier,
      sales, sharesSold: sales.reduce((s, x) => s + x.shares, 0), proceedsEur, gainEur,
      gainPct: basis > 0.005 ? gainEur / basis : null,
      lastSale: sales[0].datetime, closed: shares <= 1e-10,
    });
  }
  return groups.sort((a, b) => b.lastSale.localeCompare(a.lastSale));
}

/** Every sale with its gain, newest first. */
export function realizedSales(activities: FinanceActivity[], cryptoIds?: Set<string>): RealizedSale[] {
  return realizedHistory(activities, cryptoIds).flatMap((group) => group.sales.map((sale) => ({ ...sale, name: group.name })))
    .sort((a, b) => b.datetime.localeCompare(a.datetime));
}

export type Purchase = {
  id: string;
  key: string;           // same position key as the sales
  assetId?: string;
  name: string;
  identifier?: string;
  datetime: string;
  shares: number;
  price: TradePrice | null; // per share, without fees
  paidEur: number;       // including fees and taxes
  chargesEur: number;
};

/** Every purchase, newest first. */
export function purchases(activities: FinanceActivity[], cryptoIds?: Set<string>): Purchase[] {
  return activities.filter((tx) => tx.type === 'buy').flatMap((tx): Purchase[] => {
    const key = tx.assetId || tx.identifier || tx.name || '';
    if (!key) return [];
    const shares = Math.abs(Number(tx.shares) || 0);
    const chargesEur = Math.abs(Number(tx.fee) || 0) + Math.abs(Number(tx.tax) || 0);
    const eur = tx.price ?? (shares > 0 ? Math.abs(tx.amount) / shares : 0);
    const rate = tradesInDollars([tx], cryptoIds) ? dollarsPerEuro(tx) : undefined;
    return [{
      id: tx.id, key, assetId: tx.assetId, name: tx.name || key, identifier: tx.identifier, datetime: tx.datetime, shares,
      price: eur > 0 ? { eur, usd: rate ? eur * rate : undefined, exact: tx.currency === 'USD' } : null,
      paidEur: Math.abs(tx.amount) + chargesEur, chargesEur,
    }];
  }).sort((a, b) => b.datetime.localeCompare(a.datetime));
}

export type Bucket<T> = { id: string; label: string; year: number; items: T[] };

/**
 * Trades of the current year split into recent periods (this week, last week,
 * this month …); earlier years get one bucket each. `today` is YYYY-MM-DD.
 */
export function bucketByPeriod<T extends { datetime: string }>(items: T[], today: string): Bucket<T>[] {
  const day = (iso: string) => iso.slice(0, 10);
  const t = new Date(`${today}T12:00:00Z`);
  const year = t.getUTCFullYear();
  const shift = (days: number) => { const d = new Date(t); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
  const weekStart = shift(-((t.getUTCDay() + 6) % 7));
  const lastWeekStart = shift(-((t.getUTCDay() + 6) % 7) - 7);
  const month = t.getUTCMonth();
  const monthStart = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const lastMonthStart = month === 0 ? `${year}-01-01` : `${year}-${String(month).padStart(2, '0')}-01`;
  const quarterStart = `${year}-${String(Math.floor(month / 3) * 3 + 1).padStart(2, '0')}-01`;
  const recent: [string, string, string][] = [
    ['week', 'Diese Woche', weekStart],
    ['last-week', 'Letzte Woche', lastWeekStart],
    ['month', 'Diesen Monat', monthStart],
    ['last-month', 'Letzten Monat', lastMonthStart],
    ['quarter', 'Dieses Quartal', quarterStart],
    ['year', `Früher in ${year}`, `${year}-01-01`],
  ];
  const buckets = new Map<string, Bucket<T>>();
  for (const item of items) {
    const d = day(item.datetime);
    const itemYear = Number(d.slice(0, 4));
    let id = String(itemYear);
    let label = String(itemYear);
    if (itemYear === year) {
      const hit = recent.find(([, , from]) => d >= from) || recent[recent.length - 1];
      [id, label] = hit;
    }
    if (!buckets.has(id)) buckets.set(id, { id, label, year: itemYear, items: [] });
    buckets.get(id)!.items.push(item);
  }
  const order = (b: Bucket<T>) => b.year === year ? recent.findIndex(([id]) => id === b.id) : 100 + (year - b.year);
  return [...buckets.values()].sort((a, b) => order(a) - order(b));
}
