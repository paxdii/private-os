// Goals ("Ziele") storage — self-hosted Supabase (`private.goals`, doc_id/data
// jsonb). Migrated off Notion 2026-07-09; Notion "Ziele" DB kept as a backup.
import { db } from './db';
import { appToday } from './date';

export type GoalStatus = 'offen' | 'erledigt' | 'abgebrochen';
export type GoalCategory = 'Business' | 'Health' | 'Personal' | 'Sonstiges';
export type GoalPeriod = 'week' | 'month';

export type Goal = {
  id: string;
  title: string;
  month: string;       // YYYY-MM-01, or the Monday for a weekly goal
  status: GoalStatus;
  pinned: boolean;
  category?: GoalCategory;
  period?: GoalPeriod;
  createdAt?: string;
};

const GOALS = 'goals';
const DEFAULT_STATUS: GoalStatus = 'offen';

function snapToGoal(id: string, d: Record<string, any> | undefined): Goal {
  const data = d || {};
  const statusName = data.status;
  const status: GoalStatus = ['offen', 'erledigt', 'abgebrochen'].includes(statusName) ? statusName : DEFAULT_STATUS;
  return {
    id,
    title: data.title || '(ohne Titel)',
    month: data.month || '',
    status,
    pinned: !!data.pinned,
    category: data.category as GoalCategory | undefined,
    period: data.period === 'week' ? 'week' : 'month',
    createdAt: data.createdAt,
  };
}

/** Every goal, or those of one month. Completed ones included, so ratios stay true. */
export async function listGoals(monthISO?: string): Promise<Goal[]> {
  const base = db().collection(GOALS);
  const q = monthISO
    ? base
        .where('month', '>=', `${monthISO.slice(0, 7)}-01`)
        .where('month', '<=', `${monthISO.slice(0, 7)}-31`)
        .orderBy('month', 'desc')
    : base.orderBy('month', 'desc');
  const snap = await q.get();
  return snap.docs.map((s) => snapToGoal(s.id, s.data()));
}

/** Goals of one month plus the weekly ones from the month before that reach into it. */
export async function listGoalsIn(monthISO: string): Promise<Goal[]> {
  const start = `${monthISO.slice(0, 7)}-01`;
  const before = new Date(Date.parse(`${start}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 7);
  const [own, earlier] = await Promise.all([listGoals(monthISO), listGoals(before)]);
  return [...own, ...earlier.filter((goal) => goal.period === 'week' && goalPeriodEnd(goal) >= start)];
}

/** Pinned goals still worth showing: not given up, and not completed in an earlier period. */
export async function listPinnedGoals(): Promise<Goal[]> {
  const snap = await db().collection(GOALS).where('pinned', '==', true).orderBy('month', 'desc').get();
  const today = appToday();
  return snap.docs
    .map((s) => snapToGoal(s.id, s.data()))
    .filter((g) => g.status === 'offen' || (g.status === 'erledigt' && goalPeriodEnd(g) >= today));
}

export async function getGoal(id: string): Promise<Goal | null> {
  const snap = await db().collection(GOALS).doc(id).get();
  return snap.exists ? snapToGoal(snap.id, snap.data()) : null;
}

export async function createGoal(g: Partial<Goal>): Promise<{ id: string }> {
  const data: Record<string, any> = {
    title: g.title || 'Neues Ziel',
    month: g.month || `${appToday().slice(0, 7)}-01`,
    status: g.status || DEFAULT_STATUS,
    pinned: !!g.pinned,
    period: g.period || 'month',
    createdAt: new Date().toISOString(),
  };
  if (g.category) data.category = g.category;
  return db().collection(GOALS).add(data);
}

export async function updateGoal(id: string, patch: Partial<Goal>): Promise<{ id: string }> {
  const data: Record<string, any> = {};
  if (patch.title != null) data.title = patch.title;
  if (patch.month) data.month = patch.month;
  if (patch.status) data.status = patch.status;
  if (patch.pinned != null) data.pinned = !!patch.pinned;
  if (patch.category) data.category = patch.category;
  if (patch.period) data.period = patch.period;
  await db().collection(GOALS).doc(id).set(data, { merge: true });
  return { id };
}

export async function deleteGoal(id: string): Promise<void> {
  await db().collection(GOALS).doc(id).delete();
}

/** Last day of a goal's week or month, YYYY-MM-DD. */
export function goalPeriodEnd(goal: Pick<Goal, 'month' | 'period'>): string {
  const [y, m, d] = goal.month.slice(0, 10).split('-').map(Number);
  const end = goal.period === 'week'
    ? new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 6))
    : new Date(Date.UTC(y, m || 1, 0));
  return end.toISOString().slice(0, 10);
}
