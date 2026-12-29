import { agentRoute, agentWriteRoute } from '@/lib/agent/handler';
import { parseDate, resolveRange } from '@/lib/agent/range';
import { buildGoals } from '@/lib/agent/domains/goals';
import { monthParam } from '@/lib/agent/params';
import { AgentError } from '@/lib/agent/envelope';
import { optionalBoolean, optionalString, oneOf, rejectUnknown, requireString } from '@/lib/agent/write/body';
import {
  createGoal, updateGoal, GOAL_CATEGORIES, GOAL_PERIODS, GOAL_STATUSES,
} from '@/lib/agent/write/goals';
import { appToday } from '@/lib/date';
import { isoWeekDates } from '@/lib/habitsStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = agentRoute(async ({ params, warn }) => {
  const range = resolveRange(params, 1);
  return buildGoals(range, warn, { month: monthParam(params, 'month') });
});

// Body: { title, period?: "month"|"week", month?: "YYYY-MM", week_of?: "YYYY-MM-DD", category?, pinned? }
export const POST = agentWriteRoute(async ({ body }) => {
  rejectUnknown(body, ['title', 'period', 'month', 'week_of', 'category', 'pinned']);
  const period = oneOf(body, 'period', GOAL_PERIODS, false) ?? 'month';
  const month = optionalString(body, 'month');
  if (month && !/^\d{4}-\d{2}$/.test(month)) {
    throw new AgentError('invalid_param', '"month" muss das Format YYYY-MM haben.', 400);
  }
  const weekOf = optionalString(body, 'week_of');
  if (period === 'week' && month) throw new AgentError('invalid_param', 'Ein Wochenziel braucht "week_of" (irgendein Tag der Woche) statt "month".', 400);
  if (period === 'month' && weekOf) throw new AgentError('invalid_param', '"week_of" gilt nur für Wochenziele (period "week").', 400);
  return createGoal({
    title: requireString(body, 'title', { max: 300 }),
    // Weekly goals start on the Monday of their week, monthly ones on the first.
    month: period === 'week' ? isoWeekDates(weekOf ? parseDate(weekOf, 'week_of') : appToday())[0] : `${month ?? appToday().slice(0, 7)}-01`,
    period,
    category: oneOf(body, 'category', GOAL_CATEGORIES, false),
    pinned: optionalBoolean(body, 'pinned'),
  });
});

// Body: { id, status?, title?, pinned?, category? } — the id comes from GET /goals.
export const PATCH = agentWriteRoute(async ({ body }) => {
  rejectUnknown(body, ['id', 'status', 'title', 'pinned', 'category']);
  return updateGoal({
    id: requireString(body, 'id'),
    title: optionalString(body, 'title', { max: 300 }),
    status: oneOf(body, 'status', GOAL_STATUSES, false),
    pinned: optionalBoolean(body, 'pinned'),
    category: oneOf(body, 'category', GOAL_CATEGORIES, false),
  });
});
