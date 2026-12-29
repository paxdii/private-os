import { NextRequest, NextResponse } from 'next/server';
import { symbolForIsin } from '@/lib/finance/trade';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Company logo for an ISIN, for positions stored without a ticker. Certificates
// and funds have none: 404, and the icon falls back to the initials.
export async function GET(req: NextRequest) {
  const isin = (req.nextUrl.searchParams.get('isin') || '').toUpperCase();
  try {
    const symbol = await symbolForIsin(isin);
    if (!symbol) return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'private, max-age=86400' } });
    return new NextResponse(null, {
      status: 302,
      headers: { Location: `https://financialmodelingprep.com/image-stock/${encodeURIComponent(symbol)}.png`, 'Cache-Control': 'private, max-age=2592000' },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
