'use client';
import { Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ValuePoint } from '@/lib/finance/types';
import { Candle, type CandleProps } from './Candle';
import { eur, eurCompact, monthTick } from './format';
import { usePrivacy } from './Privacy';

type Bucket = { date: string; value: number; open: number; high: number; low: number };

const DAY = 86_400_000;

// The portfolio has one value per day, so a candle spans a day, week, month or
// quarter depending on the period, and opens at the previous candle's close.
function bucketKey(date: string, size: 'day' | 'week' | 'month' | 'quarter') {
  if (size === 'day') return date;
  if (size === 'month') return date.slice(0, 7);
  if (size === 'quarter') return `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3)}`;
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}

export function candleSize(series: ValuePoint[]): 'day' | 'week' | 'month' | 'quarter' {
  if (series.length < 2) return 'day';
  const days = (Date.parse(series.at(-1)!.date) - Date.parse(series[0].date)) / DAY;
  return days <= 45 ? 'day' : days <= 400 ? 'week' : days <= 2200 ? 'month' : 'quarter';
}

export const CANDLE_LABEL = { day: '1 Tag', week: '1 Woche', month: '1 Monat', quarter: '1 Quartal' } as const;

function buckets(series: ValuePoint[]): Bucket[] {
  const size = candleSize(series);
  const out: Bucket[] = [];
  let key = '';
  for (const point of series) {
    const next = bucketKey(point.date, size);
    if (next !== key || !out.length) {
      const open = out.at(-1)?.value ?? point.value;
      out.push({ date: point.date, value: point.value, open, high: Math.max(open, point.value), low: Math.min(open, point.value) });
      key = next;
    } else {
      const bucket = out.at(-1)!;
      bucket.date = point.date;
      bucket.value = point.value;
      bucket.high = Math.max(bucket.high, point.value);
      bucket.low = Math.min(bucket.low, point.value);
    }
  }
  return out;
}

// Invested capital is left out here: its line would squash short-period candles.
export function ValueCandles({ series }: { series: ValuePoint[] }) {
  const { hidden } = usePrivacy();
  const data = buckets(series);
  const low = Math.min(...data.map((bucket) => bucket.low));
  const high = Math.max(...data.map((bucket) => bucket.high));
  const pad = (high - low) * 0.08 || high * 0.02;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
        <XAxis dataKey="date" tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 11 }} tickFormatter={(d) => monthTick(String(d))} minTickGap={40} axisLine={false} tickLine={false} />
        <YAxis tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 11 }} tickFormatter={(v) => (hidden ? '•••' : eurCompact(v))} width={48} axisLine={false} tickLine={false}
          domain={[Math.max(0, low - pad), high + pad]} tickCount={4} />
        <Tooltip cursor={{ fill: 'rgba(255,255,255,.05)' }} content={(props) => {
          const bucket = props.active ? props.payload?.[0]?.payload as Bucket | undefined : undefined;
          if (!bucket) return null;
          const show = (value: number) => hidden ? '•••' : eur(value, { decimals: true });
          const rows: [string, number][] = [['Eröffnung', bucket.open], ['Hoch', bucket.high], ['Tief', bucket.low], ['Schluss', bucket.value]];
          return <div className="finance-chart-tip">
            <span>bis {bucket.date}</span>
            {rows.map(([label, value]) => <div key={label}><span>{label}</span><strong>{show(value)}</strong></div>)}
          </div>;
        }} />
        <Bar dataKey={(bucket: Bucket) => [bucket.low, bucket.high]} shape={(props: unknown) => <Candle {...props as CandleProps} />} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
