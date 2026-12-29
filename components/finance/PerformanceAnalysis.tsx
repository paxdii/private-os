'use client';
import { useMemo } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { FinanceActivity, ValuePoint } from '@/lib/finance/types';
import { stepReturn } from '@/lib/finance/returns';
import { dayLabel, pct, signedPct, timeAxis } from './format';

export function PerformanceAnalysis({ series, activities, cutoverDate }: {
  series: ValuePoint[]; activities: FinanceActivity[]; cutoverDate?: string | null;
}) {
  const analytics = useMemo(() => {
    const points = [...series].filter((point) => Number.isFinite(point.value) && point.value > 0);
    const step = (from: ValuePoint, to: ValuePoint) => stepReturn(activities, from, to, cutoverDate);
    let index = 100;
    let peak = 100;
    const drawdown = points.map((point, position) => {
      const previous = points[position - 1];
      if (previous?.value) index *= 1 + step(previous, point);
      peak = Math.max(peak, index);
      return { date: point.date, value: peak > 0 ? (index / peak - 1) * 100 : 0 };
    });
    const monthly = new Map<string, { first: ValuePoint; last: ValuePoint; previous?: ValuePoint }>();
    points.forEach((point, position) => {
      const key = point.date.slice(0, 7);
      const existing = monthly.get(key);
      if (existing) existing.last = point;
      else monthly.set(key, { first: point, last: point, previous: points[position - 1] });
    });
    // Chain the daily steps so a month containing the cutover stays meaningful.
    const months = [...monthly].map(([month, bucket]) => {
      const inMonth = points.filter((point) => point.date.slice(0, 7) === month);
      const chain = bucket.previous ? [bucket.previous, ...inMonth] : inMonth;
      if (chain.length < 2) return { month, result: null };
      let growth = 1;
      for (let i = 1; i < chain.length; i++) growth *= 1 + step(chain[i - 1], chain[i]);
      return { month, result: growth - 1 };
    });
    return { drawdown, months, worst: drawdown.length ? Math.min(...drawdown.map((point) => point.value)) : null };
  }, [series, activities, cutoverDate]);

  return <section className="finance-panel finance-analysis">
    <div className="finance-panel-head"><h2>Monatsrenditen</h2></div>
    {analytics.months.length ? <div className="finance-heatmap" role="list" aria-label="Monatsrenditen">
      {analytics.months.map(({ month, result }) => <div key={month} role="listitem" className="finance-heatmap__cell" style={{ background: result == null ? undefined : result >= 0 ? `rgba(123,168,136,${Math.min(.45, .1 + Math.abs(result) * 1.2)})` : `rgba(201,123,90,${Math.min(.45, .1 + Math.abs(result) * 1.2)})` }}>
        <span>{monthLabel(month)}</span><strong>{result == null ? '—' : signedPct(result)}</strong>
      </div>)}
    </div> : <p className="text-secondary text-sm">Noch keine vergleichbaren Monatswerte.</p>}
    <p className="finance-footnote">Wertänderung je Monat, Käufe, Verkäufe und Ein- und Auszahlungen herausgerechnet.</p>
    <div className="finance-analysis__drawdown-head"><span>Größter Rückgang</span><strong>{analytics.worst == null ? '—' : signedPct(analytics.worst / 100)}</strong></div>
    {analytics.drawdown.length > 1 && <div className="finance-analysis__chart"><ResponsiveContainer width="100%" height="100%">
      <LineChart data={analytics.drawdown} margin={{ top: 5, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="rgba(255,255,255,.06)" />
        <XAxis {...timeAxis(analytics.drawdown)} minTickGap={24} tick={{ fill: 'rgba(255,255,255,.42)', fontSize: 10 }} axisLine={false} tickLine={false} />
        <YAxis width={48} tickCount={4} tickFormatter={(value) => pct(Number(value) / 100, (analytics.worst ?? 0) > -4 ? 1 : 0)} tick={{ fill: 'rgba(255,255,255,.42)', fontSize: 10 }} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={{ background: '#2a272b', border: 0, borderRadius: 12, boxShadow: '0 8px 24px rgba(0,0,0,.4)', fontSize: 12 }} labelFormatter={(time) => dayLabel(Number(time))} formatter={(value: number) => [pct(value / 100), 'Rückgang']} />
        <Line animationDuration={400} dataKey="value" type="monotone" stroke="#c97b5a" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer></div>}
  </section>;
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat('de-AT', { month: 'short', year: '2-digit' }).format(new Date(`${month}-15T12:00:00Z`));
}
