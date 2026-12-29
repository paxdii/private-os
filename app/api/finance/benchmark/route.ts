import { NextRequest, NextResponse } from 'next/server';
import { fxHistory } from '@/lib/finance/prices';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// S&P 500 including dividends, in euros, on the requested days (last close on
// or before each). ?dates=2024-12-31,2025-12-31
export async function GET(req: NextRequest) {
  const dates = [...new Set((req.nextUrl.searchParams.get('dates') || '').split(',').filter(Boolean))].sort();
  if (!dates.length || dates.length > 60 || dates.some((date) => !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) {
    return NextResponse.json({ ok: false, error: 'invalid_dates' }, { status: 400 });
  }
  try {
    const start = Date.parse(`${dates[0]}T00:00:00Z`) / 1000 - 10 * 86400;
    const end = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`) / 1000 + 86400;
    const query = `period1=${start}&period2=${end}&interval=1d`;
    const [response, rates] = await Promise.all([
      fetch(`https://query1.finance.yahoo.com/v8/finance/chart/%5ESP500TR?${query}`, {
        headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' }, next: { revalidate: 3600 },
      }),
      fxHistory('USD', 'EUR', query),
    ]);
    if (!response.ok) throw new Error(`Kursquelle antwortet mit HTTP ${response.status}`);
    const result = (await response.json())?.chart?.result?.[0];
    const closes: (number | null)[] = result?.indicators?.quote?.[0]?.close || [];
    const days = ((result?.timestamp || []) as number[]).map((timestamp) => new Date(timestamp * 1000).toISOString().slice(0, 10));
    const values: Record<string, number> = {};
    for (const date of dates) {
      const index = days.findLastIndex((day, i) => day <= date && typeof closes[i] === 'number');
      const rate = rates.findLast(([day]) => day <= date)?.[1];
      if (index >= 0 && rate) values[date] = closes[index]! * rate;
    }
    return NextResponse.json({ ok: true, values }, { headers: { 'Cache-Control': 'private, max-age=900' } });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'benchmark_unavailable' }, { status: 502 });
  }
}
