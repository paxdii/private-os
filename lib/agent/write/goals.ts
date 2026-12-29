// Goal write actions — create a goal, change its status, pin it.
//
// Completing a goal earns XP, reopening takes exactly that back. Letting a goal
// go costs nothing: dropping what no longer fits is a decision, not a failure.
// Deletion is deliberately absent: it is the one goal operation an agent cannot
// undo, and nothing in a briefing workflow needs it.
import {
  createGoal as storeCreateGoal, updateGoal as storeUpdateGoal, getGoal, listGoals,
  type Goal, type GoalCategory, type GoalPeriod, type GoalStatus,
} from '@/lib/goals';
import { goalCompletionXP } from '@/lib/xp';
import { settleXP, type XPChange } from '@/lib/xpStore';
import { AgentError } from '../envelope';
import { compact } from '../format';

export const GOAL_STATUSES = ['offen', 'erledigt', 'abgebrochen'] as const;
export const GOAL_CATEGORIES = ['Business', 'Health', 'Personal', 'Sonstiges'] as const;
export const GOAL_PERIODS = ['week', 'month'] as const;

function shape(g: Goal) {
  return compact({
    id: g.id,
    title: g.title,
    period: g.period === 'week' ? 'Woche' : 'Monat',
    period_start: g.month,
    category: g.category,
    status: g.status,
    pinned: g.pinned,
  });
}

async function findGoal(id: string): Promise<Goal> {
  const goal = await getGoal(id);
  if (!goal) throw new AgentError('goal_not_found', `Kein Ziel mit der id "${id}" gefunden. Die ids liefert get_goals.`, 404);
  return goal;
}

export async function createGoal(input: {
  title: string;
  month: string;
  period: GoalPeriod;
  category?: GoalCategory;
  pinned?: boolean;
}) {
  // A repeated call must not add the same goal twice.
  const twin = (await listGoals(input.month)).find((goal) => goal.status === 'offen' && goal.title === input.title
    && goal.month === input.month && goal.period === input.period);
  if (twin) return { created: false, goal: shape(twin) };
  const { id } = await storeCreateGoal({
    title: input.title,
    month: input.month,
    period: input.period,
    category: input.category,
    pinned: input.pinned ?? false,
    status: 'offen',
  });
  const goal = await findGoal(id);
  return { created: true, goal: shape(goal) };
}

export async function updateGoal(input: {
  id: string;
  title?: string;
  status?: GoalStatus;
  pinned?: boolean;
  category?: GoalCategory;
}) {
  const before = await findGoal(input.id);

  const patch: Partial<Goal> = {};
  if (input.title != null) patch.title = input.title;
  if (input.status != null) patch.status = input.status;
  if (input.pinned != null) patch.pinned = input.pinned;
  if (input.category != null) patch.category = input.category;
  if (!Object.keys(patch).length) {
    throw new AgentError('nothing_to_update', 'Es wurde kein zu änderndes Feld übergeben.', 400);
  }

  await storeUpdateGoal(input.id, patch);
  const after = await findGoal(input.id);

  const xp: XPChange[] = [];
  let xpError: string | undefined;
  if ((before.status === 'erledigt') !== (after.status === 'erledigt')) {
    try {
      xp.push(await settleXP({
        subject: `goal:${input.id}:completed`, source: 'goal_completed', date: before.month,
        active: after.status === 'erledigt', amount: goalCompletionXP(),
      }));
    } catch (error) {
      console.error('[xp] settle failed', error instanceof Error ? error.message : error);
      xpError = 'Das Ziel ist gespeichert, aber die XP konnten nicht verbucht werden.';
    }
  }

  return {
    changed: (Object.keys(patch) as (keyof Goal)[]).some((key) => patch[key] !== before[key]),
    previous_status: before.status,
    goal: shape(after),
    xp,
    xp_error: xpError,
  };
}
