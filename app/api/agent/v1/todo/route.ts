import { agentRoute, agentWriteRoute } from '@/lib/agent/handler';
import { AgentError } from '@/lib/agent/envelope';
import { createTask, deleteTask, findRecentTwin, getTask, listTasks, rollOverTasks, TodoError, updateTask } from '@/lib/todo/store';
import { isCarried } from '@/lib/todo/agenda';
import { doneOn, occursOn } from '@/lib/todo/schedule';
import { appToday } from '@/lib/date';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function agentError(error: unknown): never {
  if (error instanceof TodoError) throw new AgentError(error.code, error.message, error.status);
  throw error;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PARAMS = new Set(['include_deleted', 'date', 'open', 'inbox']);

// Filters keep an agent's context small: `date=today` answers "what is on my
// plate today" (recurring tasks included) without shipping the whole list.
export const GET = agentRoute(async ({ params }) => {
  const unknown = [...params.keys()].filter(key => !PARAMS.has(key));
  if (unknown.length) throw new AgentError('invalid_param', `Unbekannte Parameter: ${unknown.join(', ')}. Erlaubt: ${[...PARAMS].join(', ')}.`);
  const includeDeleted = params.get('include_deleted') === '1';
  const rawDate = params.get('date');
  const date = rawDate === 'today' ? appToday() : rawDate === 'tomorrow' ? (() => { const d = new Date(`${appToday()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })() : rawDate;
  if (date && !DATE.test(date)) throw new AgentError('invalid_param', 'date muss YYYY-MM-DD, today oder tomorrow sein.');
  try {
    await rollOverTasks();
    let tasks = await listTasks(includeDeleted);
    if (date) tasks = tasks.filter(task => occursOn(task, date)).map(task => ({ ...task, doneOnDate: doneOn(task, date) }));
    if (params.get('inbox') === '1') tasks = tasks.filter(task => !task.date);
    if (params.get('open') === '1') tasks = tasks.filter(task => !task.deletedAt && !doneOn(task, date ?? undefined));
    const open = tasks.filter(task => !task.deletedAt && !doneOn(task, date ?? undefined)).length;
    const carried = tasks.filter(task => !task.deletedAt && !doneOn(task, date ?? undefined) && isCarried(task, date ?? appToday())).length;
    return {
      tasks, count: tasks.length, open_count: open, carried_over_count: carried, ...(date ? { date } : {}),
      summary: `${open === 1 ? '1 offene Aufgabe' : `${open} offene Aufgaben`}${date ? ` am ${date}` : ''}${carried ? `, davon ${carried} von früheren Tagen` : ''}.`,
    };
  } catch (error) { agentError(error); }
});

// An agent whose call timed out tries again. The same task must not appear twice:
// the same id, or the same open title, day and time within ten minutes, returns
// the task that is already there.
export const POST = agentWriteRoute(async ({ body, warn }) => {
  const { allow_duplicate: allowDuplicate, ...input } = body;
  if (allowDuplicate !== undefined && typeof allowDuplicate !== 'boolean') throw new AgentError('invalid_param', 'allow_duplicate muss true oder false sein.');
  try {
    if (!allowDuplicate && input.id === undefined) {
      const twin = await findRecentTwin(input);
      if (twin) {
        warn.add('todo.duplicate', 'Diese Aufgabe wurde in den letzten zehn Minuten schon angelegt. Es wurde keine zweite erstellt. Mit allow_duplicate=true trotzdem anlegen.');
        return { created: false, task: twin };
      }
    }
    return { created: true, task: await createTask(input) };
  } catch (error) {
    if (error instanceof TodoError && error.code === 'todo_exists') {
      const existing = await getTask(input.id as string, true).catch(() => null);
      if (existing && !existing.deletedAt && existing.title === String(input.title ?? '').trim()) return { created: false, task: existing };
    }
    agentError(error);
  }
});

export const PATCH = agentWriteRoute(async ({ body }) => {
  const { id, ...patch } = body;
  try {
    const before = await getTask(id as string);
    const task = await updateTask(id as string, patch);
    const changedFields = (Object.keys(task) as (keyof typeof task)[]).filter(key => key !== 'completedAt' && JSON.stringify(task[key]) !== JSON.stringify(before[key]));
    return { changed: changedFields.length > 0, changed_fields: changedFields, task };
  } catch (error) { agentError(error); }
});

// Soft-delete: the row remains in Supabase and can be restored.
export const DELETE = agentWriteRoute(async ({ body }) => {
  if (Object.keys(body).some(key => key !== 'id')) throw new AgentError('unknown_field', 'Nur id ist erlaubt.');
  try { await deleteTask(body.id as string); return { deleted: true, id: body.id, recoverable: true }; }
  catch (error) { agentError(error); }
});
