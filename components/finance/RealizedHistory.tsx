'use client';
import { useEffect, useMemo, useState } from 'react';
import { appToday } from '@/lib/date';
import { useCachedFetch } from '@/lib/fetchCache';
import type { FinanceActivity, FinanceAsset, Position, ValuePoint } from '@/lib/finance/types';
import { bucketByPeriod, purchases, realizedSales, type Purchase, type RealizedSale, type TradePrice } from '@/lib/finance/realized';
import { yearlyReturns } from '@/lib/finance/returns';
import { eur, money, signedEur, signedPct, gainColor } from './format';
import { Money } from './Privacy';
import { AssetIcon } from './AssetIcon';

type PositionGroup = { key: string; name: string; assetId?: string; identifier?: string; sales: RealizedSale[]; gainEur: number; gainPct: number | null };
type BuyGroup = { key: string; name: string; assetId?: string; identifier?: string; buys: Purchase[]; paidEur: number };
type Entry = { kind: 'sale'; datetime: string; sale: RealizedSale } | { kind: 'buy'; datetime: string; buy: Purchase };

const SHOW_BUYS_KEY = 'finance-history-buys';
const salesOf = (entries: Entry[]) => entries.flatMap((entry) => entry.kind === 'sale' ? [entry.sale] : []);
const buysOf = (entries: Entry[]) => entries.flatMap((entry) => entry.kind === 'buy' ? [entry.buy] : []);

function buysByPosition(buys: Purchase[]): BuyGroup[] {
  const map = new Map<string, Purchase[]>();
  for (const buy of buys) map.set(buy.key, [...(map.get(buy.key) || []), buy]);
  return [...map.entries()].map(([key, list]) => ({
    key, name: list[0].name, assetId: list[0].assetId, identifier: list[0].identifier, buys: list, paidEur: list.reduce((sum, buy) => sum + buy.paidEur, 0),
  }));
}

function byPosition(sales: RealizedSale[]): PositionGroup[] {
  const map = new Map<string, RealizedSale[]>();
  for (const sale of sales) map.set(sale.key, [...(map.get(sale.key) || []), sale]);
  return [...map.entries()].map(([key, list]) => {
    const gainEur = list.reduce((sum, s) => sum + s.gainEur, 0);
    const basis = list.reduce((sum, s) => sum + s.costEur, 0);
    return { key, name: list[0].name, assetId: list[0].assetId, identifier: list[0].identifier, sales: list, gainEur, gainPct: basis > 0.005 ? gainEur / basis : null };
  }).sort((a, b) => b.sales[0].datetime.localeCompare(a.sales[0].datetime));
}

// Closed trades, on request together with the purchases: the current year split
// into recent periods, older years folded away.
export function RealizedHistory({ activities, assets, series, cutoverDate, benchmark = true }: {
  activities: FinanceActivity[]; assets: FinanceAsset[]; series: ValuePoint[]; cutoverDate?: string | null; benchmark?: boolean;
}) {
  const today = appToday();
  const year = Number(today.slice(0, 4));
  const [showBuys, setShowBuys] = useState(false);
  useEffect(() => { try { setShowBuys(localStorage.getItem(SHOW_BUYS_KEY) === '1'); } catch { /* private mode */ } }, []);
  const cryptoIds = useMemo(() => new Set(assets.filter((asset) => asset.cls === 'crypto').map((asset) => asset.id)), [assets]);
  const sales = useMemo(() => realizedSales(activities, cryptoIds), [activities, cryptoIds]);
  const buys = useMemo(() => purchases(activities, cryptoIds), [activities, cryptoIds]);
  const buckets = useMemo(() => bucketByPeriod<Entry>([
    ...sales.map((sale) => ({ kind: 'sale' as const, datetime: sale.datetime, sale })),
    ...(showBuys ? buys.map((buy) => ({ kind: 'buy' as const, datetime: buy.datetime, buy })) : []),
  ], today), [sales, buys, showBuys, today]);
  const [openYears, setOpenYears] = useState<Set<number>>(() => new Set([year]));
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const assetById = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);

  const sum = (list: RealizedSale[]) => list.reduce((total, sale) => total + sale.gainEur, 0);
  const total = sum(sales);
  const thisYear = sales.filter((sale) => sale.datetime.startsWith(String(year)));
  const wins = sales.filter((sale) => sale.gainEur > 0).length;
  // Years without a trade still have a return, so gaps since the first one are listed too.
  const tradeYears = buckets.map((bucket) => bucket.year);
  const firstYear = Math.min(...tradeYears);
  const returns = useMemo(() => yearlyReturns(series, activities, cutoverDate).filter((entry) => entry.year >= firstYear), [series, activities, cutoverDate, firstYear]);
  const returnOf = new Map(returns.map((entry) => [entry.year, entry]));
  const years = [...new Set([...tradeYears, ...returnOf.keys()])].sort((a, b) => b - a);
  const dates = [...new Set(returns.flatMap((entry) => [entry.from, entry.to]))].sort().join(',');
  const index = useCachedFetch<{ values?: Record<string, number> }>(benchmark && dates ? `/api/finance/benchmark?dates=${dates}` : null, 60 * 60_000).data?.values;
  // The index over exactly the days the portfolio's own year is measured on.
  const indexReturn = (y: number) => {
    const entry = returnOf.get(y);
    const from = entry && index?.[entry.from];
    const to = entry && index?.[entry.to];
    return from && to ? to / from - 1 : null;
  };

  function toggle<T>(set: Set<T>, value: T, update: (next: Set<T>) => void) {
    const next = new Set(set);
    if (next.has(value)) next.delete(value); else next.add(value);
    update(next);
  }

  function chooseBuys(next: boolean) {
    setShowBuys(next);
    try { localStorage.setItem(SHOW_BUYS_KEY, next ? '1' : '0'); } catch { /* private mode */ }
  }

  function iconFor(group: Pick<PositionGroup, 'name' | 'assetId' | 'identifier'>): Position {
    const asset = group.assetId ? assetById.get(group.assetId) : undefined;
    return { name: group.name, cls: asset?.cls || 'stocks', valueEur: 0, source: 'portfolio', identifier: asset?.identifier || group.identifier, symbol: asset?.symbol || asset?.yahooSymbol, coinId: asset?.coinId };
  }

  function saleRow(bucketId: string, group: PositionGroup) {
    const rowKey = `${bucketId}:${group.key}`;
    const expanded = openRows.has(rowKey);
    return <div key={rowKey} className="finance-history__row-wrap">
      <button type="button" className="finance-history__row" aria-expanded={expanded} onClick={() => toggle(openRows, rowKey, setOpenRows)}>
        <AssetIcon position={iconFor(group)} size={34} />
        <span className="min-w-0 flex-1">
          <strong>{group.name}</strong>
          <small>{group.sales.length > 1 ? `${group.sales.length} Verkäufe · zuletzt ` : 'Verkauft am '}{fmtDate(group.sales[0].datetime)}</small>
        </span>
        <span className="finance-history__amount">
          <Money><span style={{ color: gainColor(group.gainEur) }}>{signedEur(group.gainEur)}</span></Money>
          {group.gainPct != null && <span className={`finance-history__pill ${group.gainEur >= 0 ? 'is-up' : 'is-down'}`}>{signedPct(group.gainPct)}</span>}
        </span>
      </button>
      {expanded && <ul className="finance-history__sales">
        {group.sales.map((sale) => <li key={sale.id}>
          <span className="min-w-0 flex-1">
            <b>{fmtDate(sale.datetime)}</b>
            {(sale.buyPrice || sale.sellPrice) && <small className="finance-history__prices">
              {sale.buyPrice && <span>Kauf {priceText(sale.buyPrice)}</span>}
              {sale.sellPrice && <span>Verkauf {priceText(sale.sellPrice)}</span>}
            </small>}
            <small>{sale.shares.toLocaleString('de-AT', { maximumFractionDigits: 8 })} Anteile · Erlös <Money>{eur(sale.proceedsEur, { decimals: true })}</Money> · Einstand <Money>{eur(sale.costEur, { decimals: true })}</Money></small>
          </span>
          <span className="finance-history__amount">
            <Money><span style={{ color: gainColor(sale.gainEur) }}>{signedEur(sale.gainEur)}</span></Money>
            {sale.gainPct != null && <small style={{ color: gainColor(sale.gainPct) }}>{signedPct(sale.gainPct)}</small>}
          </span>
        </li>)}
      </ul>}
    </div>;
  }

  function buyRow(bucketId: string, group: BuyGroup) {
    const rowKey = `${bucketId}:buy:${group.key}`;
    const expanded = openRows.has(rowKey);
    const unit = assetById.get(group.assetId || '')?.cls === 'metals' ? 'Stück' : 'Anteile';
    return <div key={rowKey} className="finance-history__row-wrap">
      <button type="button" className="finance-history__row" aria-expanded={expanded} onClick={() => toggle(openRows, rowKey, setOpenRows)}>
        <AssetIcon position={iconFor(group)} size={34} />
        <span className="min-w-0 flex-1">
          <strong>{group.name}</strong>
          <small>{group.buys.length > 1 ? `${group.buys.length} Käufe · zuletzt ` : 'Gekauft am '}{fmtDate(group.buys[0].datetime)}</small>
        </span>
        <span className="finance-history__amount">
          <Money>{eur(group.paidEur, { decimals: true })}</Money>
          <span className="finance-history__pill is-buy">Kauf</span>
        </span>
      </button>
      {expanded && <ul className="finance-history__sales">
        {group.buys.map((buy) => <li key={buy.id}>
          <span className="min-w-0 flex-1">
            <b>{fmtDate(buy.datetime)}</b>
            {buy.price && <small className="finance-history__prices"><span>Kauf {priceText(buy.price)}</span></small>}
            <small>{buy.shares.toLocaleString('de-AT', { maximumFractionDigits: 8 })} {unit}{buy.chargesEur > 0 && <> · Gebühren und Steuern <Money>{eur(buy.chargesEur, { decimals: true })}</Money></>}</small>
          </span>
          <span className="finance-history__amount"><Money>{eur(buy.paidEur, { decimals: true })}</Money></span>
        </li>)}
      </ul>}
    </div>;
  }

  return <section className="finance-panel finance-history">
    <div className="finance-panel-head">
      <div>
        <h2>Verlauf</h2>
        <p className="finance-history__sub">{showBuys ? 'Alle Käufe und Verkäufe' : 'Realisierte Gewinne und Verluste aus Verkäufen'}</p>
      </div>
      {!!buys.length && <div className="finance-seg" role="group" aria-label="Was der Verlauf zeigt">
        {([[false, 'Verkäufe'], [true, 'Alle']] as const).map(([key, label]) => (
          <button key={label} type="button" className={showBuys === key ? 'is-active' : ''} aria-pressed={showBuys === key} onClick={() => chooseBuys(key)}>{label}</button>
        ))}
      </div>}
    </div>

    {!buckets.length ? <p className="text-secondary text-sm">Noch keine Verkäufe erfasst.</p> : <>
      {!!sales.length && <div className="finance-history__stats">
        <div><span>{year}</span><Money><strong style={{ color: gainColor(sum(thisYear)) }}>{signedEur(sum(thisYear))}</strong></Money><small>{thisYear.length} {thisYear.length === 1 ? 'Verkauf' : 'Verkäufe'}</small></div>
        <div><span>Gesamt</span><Money><strong style={{ color: gainColor(total) }}>{signedEur(total)}</strong></Money><small>{sales.length} Verkäufe</small></div>
        <div><span>Trefferquote</span><strong>{Math.round((wins / sales.length) * 100)} %</strong><small>{wins} im Plus · {sales.length - wins} im Minus</small></div>
      </div>}

      <div className="finance-history__years">
        {years.map((y) => {
          const yearBuckets = buckets.filter((bucket) => bucket.year === y);
          const yearSales = yearBuckets.flatMap((bucket) => salesOf(bucket.items));
          const yearBuys = yearBuckets.flatMap((bucket) => buysOf(bucket.items));
          const trades = yearSales.length + yearBuys.length;
          const open = openYears.has(y) && trades > 0;
          const own = returnOf.get(y)?.result;
          const market = indexReturn(y);
          return <div key={y} className={`finance-history__year${open ? ' is-open' : ''}`}>
            <button type="button" className="finance-history__year-head" aria-expanded={open} disabled={!trades} onClick={() => toggle(openYears, y, setOpenYears)}>
              <span className="finance-realized-chevron" data-open={open} aria-hidden style={trades ? undefined : { visibility: 'hidden' }}>›</span>
              <strong>{y}</strong>
              <span className="finance-history__count">{countText(yearSales.length, yearBuys.length, showBuys)}</span>
              <span className="finance-history__figures">
                <span><small>Rendite</small><b style={{ color: gainColor(own) }}>{own == null ? '—' : signedPct(own)}</b></span>
                <span><small>S&amp;P 500</small><b>{market == null ? '—' : signedPct(market)}</b></span>
                <span><small>Realisiert</small><Money><b style={{ color: gainColor(yearSales.length ? sum(yearSales) : null) }}>{yearSales.length ? signedEur(sum(yearSales)) : '—'}</b></Money></span>
              </span>
            </button>
            {open && yearBuckets.map((bucket) => {
              const bucketSales = salesOf(bucket.items);
              // Newest first across both kinds; a position bought and sold in the period gets one row each.
              const rows = [
                ...byPosition(bucketSales).map((group) => ({ at: group.sales[0].datetime, node: saleRow(bucket.id, group) })),
                ...buysByPosition(buysOf(bucket.items)).map((group) => ({ at: group.buys[0].datetime, node: buyRow(bucket.id, group) })),
              ].sort((a, b) => b.at.localeCompare(a.at));
              return <div key={bucket.id} className="finance-history__bucket">
                {y === year && <div className="finance-history__bucket-head">
                  <span>{bucket.label}</span>
                  {!!bucketSales.length && <Money><span style={{ color: gainColor(sum(bucketSales)) }}>{signedEur(sum(bucketSales))}</span></Money>}
                </div>}
                {rows.map((row) => row.node)}
              </div>;
            })}
          </div>;
        })}
      </div>
      <p className="finance-footnote">Realisiert: nach Gebühren und Steuern, Einstand zum Durchschnittspreis. Kaufpreis je Anteil im Durchschnitt, Preise ohne Gebühren, ≈ Dollar zum Wechselkurs des Handelstags. Rendite: Wertänderung des ganzen Portfolios inklusive nicht verkaufter Positionen, Käufe, Verkäufe und Ein- und Auszahlungen herausgerechnet. S&amp;P 500 in Euro mit Dividenden, {year} bis heute.</p>
    </>}
  </section>;
}

function countText(sales: number, buys: number, showBuys: boolean): string {
  const parts = [
    sales ? `${sales} ${sales === 1 ? 'Verkauf' : 'Verkäufe'}` : '',
    buys ? `${buys} ${buys === 1 ? 'Kauf' : 'Käufe'}` : '',
  ].filter(Boolean);
  return parts.join(' · ') || (showBuys ? 'Keine Käufe oder Verkäufe' : 'Keine Verkäufe');
}

// The quoted currency first, the euro price behind it.
function priceText({ eur: euros, usd, exact }: TradePrice): string {
  return usd ? `${exact ? '' : '≈ '}${money(usd, 'USD')} (${money(euros)})` : money(euros);
}

function fmtDate(iso: string): string {
  const d = iso.slice(0, 10).split('-');
  return d.length === 3 ? `${d[2]}.${d[1]}.${d[0]}` : iso;
}
