import { agentRoute } from '@/lib/agent/handler';
import { AgentError } from '@/lib/agent/envelope';
import { parseDate } from '@/lib/agent/range';
import { buildWeekReview } from '@/lib/agent/domains/week';
import { appToday } from '@/lib/date';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = agentRoute(async ({ params, warn }) => {
  const raw = params.get('date');
  const date = raw ? parseDate(raw, 'date') : appToday();
  if (date > appToday()) throw new AgentError('future_date', 'Diese Woche hat noch nicht begonnen.');
  return buildWeekReview(date, warn);
});
