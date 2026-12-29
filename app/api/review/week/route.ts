// The week in numbers for the Reflexion page. Same builder as the agent API.
import { NextRequest, NextResponse } from 'next/server';
import { COOKIE, verify } from '@/lib/auth';
import { AgentError, Warnings } from '@/lib/agent/envelope';
import { buildWeekReview } from '@/lib/agent/domains/week';
import { parseDate } from '@/lib/agent/range';
import { appToday } from '@/lib/date';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'cache-control': 'no-store, private' };

export async function GET(req: NextRequest) {
  if (!verify(req.cookies.get(COOKIE)?.value)) return NextResponse.json({ ok: false, error: 'Nicht angemeldet.' }, { status: 401, headers });
  try {
    const raw = req.nextUrl.searchParams.get('date');
    const date = raw ? parseDate(raw, 'date') : appToday();
    // The picker ends weeks on Sunday; a running week is meant, not the future.
    const warn = new Warnings();
    return NextResponse.json({ ok: true, review: await buildWeekReview(date > appToday() ? appToday() : date, warn) }, { headers });
  } catch (error) {
    if (error instanceof AgentError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status, headers });
    console.error('[review/week]', error);
    return NextResponse.json({ ok: false, error: 'Die Wochenauswertung konnte nicht geladen werden.' }, { status: 500, headers });
  }
}
