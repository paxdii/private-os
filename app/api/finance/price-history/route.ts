import { NextRequest, NextResponse } from 'next/server';
import { listAssets } from '@/lib/finance/portfolio';
import { COINGECKO_KEY } from '@/lib/finance/config';
import { cryptoYahooSymbol, fxHistory, fxRate } from '@/lib/finance/prices';
import { resolveMarketAsset, searchMarketAssets } from '@/lib/finance/asset-search';
import { tradingViewUrl } from '@/lib/finance/tradingview';
import type { FinanceAsset } from '@/lib/finance/types';
import type { ChartPeriod, FinancePeriod } from '@/lib/finance/period';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RANGES: Record<FinancePeriod, { yahoo: string; coinDays: number }> = {
  '1W': { yahoo: '5d', coinDays: 7 },
  '1M': { yahoo: '1mo', coinDays: 30 },
  '3M': { yahoo: '3mo', coinDays: 90 },
  '6M': { yahoo: '6mo', coinDays: 180 },
  '1Y': { yahoo: '1y', coinDays: 365 },
  '3Y': { yahoo: '3y', coinDays: 1095 },
  YTD: { yahoo: '1y', coinDays: 365 },
  ALL: { yahoo: 'max', coinDays: 365 },
};

type PricePoint = { date: string; value: number; open?: number; high?: number; low?: number };

// Merges neighbouring days into one candle, so a long period stays readable.
// The group carries its last day's date and close.
// How much time one candle covers, e.g. "1 Tag" or "2 Wochen".
function candleLabel(points: PricePoint[], query: string, max = 320) {
  const step = Math.max(1, Math.ceil(points.length / max));
  return query.includes('interval=1wk')
    ? `${step} ${step === 1 ? 'Woche' : 'Wochen'}`
    : `${step} ${step === 1 ? 'Tag' : 'Tage'}`;
}

function sample(points: PricePoint[], max = 320): PricePoint[] {
  if (points.length <= max) return points;
  const step = Math.ceil(points.length / max);
  const groups: PricePoint[] = [];
  for (let index = 0; index < points.length; index += step) {
    const group = points.slice(index, index + step);
    const last = group[group.length - 1];
    groups.push(group.every(isCandle)
      ? { ...last, open: group[0].open, high: Math.max(...group.map((point) => point.high!)), low: Math.min(...group.map((point) => point.low!)) }
      : { date: last.date, value: last.value });
  }
  return groups;
}

function isCandle(point: PricePoint) {
  return point.open != null && point.high != null && point.low != null;
}

function scalePoint(point: PricePoint, factor: number): PricePoint {
  return isCandle(point)
    ? { date: point.date, value: point.value * factor, open: point.open! * factor, high: point.high! * factor, low: point.low! * factor }
    : { date: point.date, value: point.value * factor };
}

async function yahooSeries(symbol: string, query: string) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`;
  const response = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' }, next: { revalidate: 3600 } });
  if (!response.ok) throw new Error(`Kursquelle antwortet mit HTTP ${response.status}`);
  const result = (await response.json())?.chart?.result?.[0];
  const timestamps: number[] = result?.timestamp || [];
  const quote: Partial<Record<'open' | 'high' | 'low' | 'close', (number | null)[]>> = result?.indicators?.quote?.[0] || {};
  const quoted = String(result?.meta?.currency || 'EUR');
  const pence = quoted === 'GBp' || quoted === 'GBX';
  const points = timestamps.flatMap((timestamp, index): PricePoint[] => {
    const value = quote.close?.[index];
    if (typeof value !== 'number' || !Number.isFinite(value)) return [];
    const open = quote.open?.[index] ?? value;
    const point = {
      date: new Date(timestamp * 1000).toISOString().slice(0, 10), value, open,
      high: Math.max(quote.high?.[index] ?? value, open, value),
      low: Math.min(quote.low?.[index] ?? value, open, value),
    };
    return [pence ? scalePoint(point, 0.01) : point];
  });
  return { points, currency: pence ? 'GBP' : quoted };
}

// Yahoo quotes some regional listings (e.g. Stuttgart) without any history. The
// ISIN then leads to another listing of the same security that has one.
async function listedSeries(asset: Partial<FinanceAsset>, yahooSymbol: string | undefined, query: string) {
  let failure: unknown;
  if (yahooSymbol) {
    try {
      const series = await yahooSeries(yahooSymbol, query);
      if (series.points.length > 1) return { ...series, symbol: yahooSymbol };
    } catch (error) { failure = error; }
  }
  const isin = [asset.isin, asset.identifier, yahooSymbol?.split('.')[0]].find((value) => /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(value || ''));
  if (isin && (asset.cls === 'stocks' || asset.cls === 'etf')) {
    const listings = await searchMarketAssets(isin).catch(() => []);
    for (const { yahooSymbol: symbol } of listings.filter((item) => item.cls !== 'crypto' && item.yahooSymbol !== yahooSymbol).slice(0, 3)) {
      try {
        const series = await yahooSeries(symbol, query);
        if (series.points.length > 1) return { ...series, symbol };
      } catch { /* next listing */ }
    }
  }
  if (failure) throw failure;
  return null;
}

// Converts a series quoted in `from` into `to` with the day's exchange rate
// (last known rate for days the FX market has no close, e.g. crypto weekends).
async function convertSeries(points: PricePoint[], from: string, to: string, query: string) {
  if (from === to || !points.length) return points;
  const rates = await fxHistory(from, to, query);
  if (!rates.length) throw new Error(`Kein Wechselkurs ${from}/${to} verfügbar`);
  let index = 0;
  let rate = rates[0][1];
  return points.map((point) => {
    while (index < rates.length && rates[index][0] <= point.date) rate = rates[index++][1];
    return scalePoint(point, rate);
  });
}

// Yahoo query for a start date. Begins a week early, so a purchase on a day
// without trading still has a price to start from.
function sinceQuery(since: string) {
  const start = Date.parse(`${since}T00:00:00Z`) / 1000;
  const end = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`) / 1000 + 86400;
  return `period1=${start - 7 * 86400}&period2=${end}&interval=${end - start > 2 * 365 * 86400 ? '1wk' : '1d'}`;
}

function isPastDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Date.parse(value) <= Date.now();
}

function trimSince(points: PricePoint[], since: string) {
  const start = points.findLastIndex((point) => point.date <= since);
  return start > 0 ? points.slice(start) : points;
}

export async function GET(req: NextRequest) {
  const assetId = req.nextUrl.searchParams.get('assetId');
  const symbol = req.nextUrl.searchParams.get('symbol');
  const period = req.nextUrl.searchParams.get('period') as ChartPeriod;
  const since = req.nextUrl.searchParams.get('since') || '';
  const currency = (req.nextUrl.searchParams.get('currency') || 'EUR').toUpperCase();
  if ((!assetId && !symbol) || (period === 'SINCE' ? !isPastDay(since) : !Object.hasOwn(RANGES, period)) || !['EUR', 'USD'].includes(currency)) {
    return NextResponse.json({ ok: false, error: 'invalid_asset_or_period' }, { status: 400 });
  }
  try {
    const asset: Partial<FinanceAsset> | undefined = assetId
      ? (await listAssets()).find((item) => item.id === assetId)
      : await resolveMarketAsset(symbol!);
    if (!asset) return NextResponse.json({ ok: false, error: 'asset_not_found' }, { status: 404 });

    let points: PricePoint[] = [];
    let nativeCurrency = currency;
    let limited = false;
    let source: string | null = null;
    let listing: string | null = null;
    const query = period === 'SINCE' ? sinceQuery(since) : `range=${RANGES[period].yahoo}&interval=${period === 'ALL' ? '1wk' : '1d'}`;
    const coinDays = period === 'SINCE' ? Math.min(365, Math.ceil((Date.now() - Date.parse(since)) / 86_400_000) + 1) : RANGES[period].coinDays;
    const multiplier = asset.quoteMultiplier ?? 1;
    const yahooSymbol = asset.yahooSymbol || asset.metalYahooSymbol;

    if (!yahooSymbol && asset.cls === 'crypto' && asset.symbol) {
      // Yahoo quotes coins directly in either currency — no conversion needed.
      try {
        const series = await yahooSeries(cryptoYahooSymbol(asset.symbol, currency), query);
        listing = cryptoYahooSymbol(asset.symbol, currency);
        points = series.points.map((point) => scalePoint(point, multiplier));
        source = 'Yahoo Finance';
      } catch { points = []; }
    }
    const series = points.length ? null : await listedSeries(asset, yahooSymbol, query);
    if (series) {
      nativeCurrency = series.currency;
      listing = series.symbol;
      points = await convertSeries(series.points.map((point) => scalePoint(point, multiplier)), series.currency, currency, query);
      source = asset.cls === 'metals' ? 'Yahoo Finance · Futures-Richtkurs' : 'Yahoo Finance';
    } else if (!points.length && asset.coinId) {
      const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(asset.coinId)}/market_chart?vs_currency=${currency.toLowerCase()}&days=${coinDays}`;
      const headers: Record<string, string> = { accept: 'application/json' };
      if (COINGECKO_KEY) headers['x-cg-demo-api-key'] = COINGECKO_KEY;
      const response = await fetch(url, { headers, next: { revalidate: 3600 } });
      if (!response.ok) throw new Error(`Kursquelle antwortet mit HTTP ${response.status}`);
      const prices: [number, number][] = (await response.json())?.prices || [];
      limited = period === 'ALL' || period === 'SINCE' && coinDays === 365;
      const daily = new Map<string, number>();
      for (const [timestamp, value] of prices) {
        if (Number.isFinite(value)) daily.set(new Date(timestamp).toISOString().slice(0, 10), value);
      }
      points = [...daily].map(([date, value]) => ({ date, value }));
      source = 'CoinGecko';
    }
    if (period === 'YTD') points = points.filter((point) => point.date >= `${new Date().getUTCFullYear()}-01-01`);
    if (period === 'SINCE') points = trimSince(points, since);
    const averageEntry = asset.shares && asset.shares > 0 && asset.costEur != null
      ? asset.costEur / asset.shares * await fxRate('EUR', currency) : null;
    return NextResponse.json({
      ok: true, points: sample(points), candle: candleLabel(points, query), currency, nativeCurrency, limited, source, period, averageEntry,
      tradingViewUrl: listing ? tradingViewUrl(listing) : null,
    }, { headers: { 'Cache-Control': 'private, max-age=900' } });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'price_history_unavailable' }, { status: 502 });
  }
}
