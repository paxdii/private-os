// Schreibende Agent-API und MCP: Wiederholungen, gleichzeitige Änderungen, Rechte.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import { DAILY_HABITS, WEEKLY_HABITS, dailyHabitsOn } from '../../lib/habits.ts';
import { agent, control, rpc, tool, ui } from './client.mjs';
import { TOKENS } from '../stack/config.mjs';
import { day, monday, TODAY } from '../stack/dates.mjs';
import { GOAL, seed, TASK } from '../stack/seed.mjs';

before(async () => { await control({ down: [], delayMs: 0, resetNotion: true }); await seed(); });
const totalXP = async () => (await ui('/api/xp')).json.totalXP;
const tasksOf = async (title) => (await ui('/api/todo')).json.tasks.filter((task) => task.title === title);

test('eine Aufgabe zweimal anlegen ergibt eine Aufgabe', async () => {
  const input = { title: 'Fahrrad abholen', date: day(1), time: '16:00' };
  const first = await tool('todo_create', input);
  const again = await tool('todo_create', input);
  assert.equal(first.data.data.created, true);
  assert.equal(again.data.data.created, false);
  assert.equal(again.data.data.task.id, first.data.data.task.id);
  assert.equal(again.data.warnings[0].source, 'todo.duplicate');
  assert.equal((await tasksOf(input.title)).length, 1);
  const wanted = await tool('todo_create', { ...input, allow_duplicate: true });
  assert.equal(wanted.data.data.created, true);
  assert.equal((await tasksOf(input.title)).length, 2);
});

test('dieselbe id ist eine Wiederholung, aber nur für dieselbe Aufgabe', async () => {
  const id = randomUUID();
  assert.equal((await agent('todo', { method: 'POST', body: { id, title: 'Paket aufgeben' } })).json.data.created, true);
  assert.equal((await agent('todo', { method: 'POST', body: { id, title: 'Paket aufgeben' } })).json.data.created, false);
  const other = await agent('todo', { method: 'POST', body: { id, title: 'Etwas anderes' } });
  assert.equal(other.status, 409);
  assert.equal(other.json.error.code, 'todo_exists');
});

test('anlegen, verschieben, erledigen: die App zeigt jeden Schritt', async () => {
  const { data } = await tool('todo_create', { title: 'Vertrag prüfen', date: TODAY });
  const { id } = data.data.task;
  const moved = await tool('todo_update', { id, date: day(2), time: '10:15' });
  assert.deepEqual([moved.data.data.task.date, moved.data.data.task.time, moved.data.data.task.slot], [day(2), '10:15', 'morning']);
  assert.ok(moved.data.data.changed_fields.includes('date'));
  assert.equal((await tool('todo_update', { id, date: day(2) })).data.data.changed, false, 'nichts geändert wird auch so gemeldet');
  await tool('todo_update', { id, done: true });
  const [shown] = await tasksOf('Vertrag prüfen');
  assert.equal(shown.done, true);
  assert.equal(shown.date, day(2));
});

test('eine wiederkehrende Aufgabe wird je Termin erledigt', async () => {
  const today = await tool('todo_update', { id: TASK.water, done: true });
  assert.ok(today.data.data.task.completedDates.includes(TODAY));
  assert.equal(today.data.data.task.done, false, 'die Reihe selbst läuft weiter');
  const earlier = await tool('todo_update', { id: TASK.water, done: false, occurrence: day(-1) });
  assert.ok(!earlier.data.data.task.completedDates.includes(day(-1)));
  assert.ok(earlier.data.data.task.completedDates.includes(TODAY));
  const wrong = await tool('todo_update', { id: TASK.week, done: true, occurrence: day(1) === TODAY ? day(2) : day(-300) });
  assert.equal(wrong.isError, true);
  assert.match(wrong.text, /not_scheduled/);
});

test('App und Assistent haken gleichzeitig verschiedene Termine ab, keiner geht verloren', async () => {
  await seed();
  const dates = [-13, -14, -15, -16, -17].map((offset) => day(offset));
  await Promise.all(dates.map((occurrence, i) => (i % 2
    ? tool('todo_update', { id: TASK.water, done: true, occurrence })
    : ui('/api/todo', { method: 'PATCH', body: { id: TASK.water, done: true, occurrence } }))));
  const [task] = await tasksOf('Pflanzen gießen');
  for (const date of dates) assert.ok(task.completedDates.includes(date), date);
});

test('Gewohnheit setzen, wiederholen, zurücknehmen: XP geht auf den Punkt auf', async () => {
  await seed();
  const { habits = {} } = (await ui(`/api/habits?date=${TODAY}`)).json.day;
  const open = dailyHabitsOn(TODAY).find((habit) => !habits[habit.key]).key;
  const start = await totalXP();
  const done = await tool('habit_set_daily', { habit: open, done: true });
  assert.equal(done.data.data.changed, true);
  const gained = done.data.data.xp.reduce((sum, entry) => sum + entry.xp, 0);
  assert.ok(gained > 0);
  assert.equal(await totalXP(), start + gained);
  assert.equal((await tool('habit_set_daily', { habit: open, done: true })).data.data.changed, false);
  assert.equal(await totalXP(), start + gained, 'zweimal derselbe Aufruf gibt einmal XP');
  assert.equal((await ui(`/api/habits?date=${TODAY}`)).json.day.habits[open], true, 'die App sieht die Änderung');
  await tool('habit_set_daily', { habit: open, done: false });
  assert.equal(await totalXP(), start, 'Zurücknehmen kostet nicht mehr, als es gebracht hat');
});

test('App und Assistent haken gleichzeitig verschiedene Gewohnheiten ab', async () => {
  await seed();
  const { habits = {} } = (await ui(`/api/habits?date=${TODAY}`)).json.day;
  const open = dailyHabitsOn(TODAY).filter((habit) => !habits[habit.key]).map((habit) => habit.key);
  const start = await totalXP();
  const answers = await Promise.all(open.map((key, i) => (i % 2
    ? tool('habit_set_daily', { habit: key, done: true }).then((r) => r.data.data.xp)
    : ui('/api/habits', { method: 'POST', body: { date: TODAY, habits: { [key]: true } } }).then((r) => r.json.xp))));
  const saved = (await ui(`/api/habits?date=${TODAY}`)).json.day.habits;
  for (const key of open) assert.equal(saved[key], true, key);
  const gained = answers.flat().reduce((sum, entry) => sum + entry.xp, 0);
  assert.equal(await totalXP(), start + gained, 'keine Buchung überschreibt eine andere');
  assert.equal(answers.flat().filter((entry) => entry.source === 'perfect_day' && entry.xp > 0).length, 1);
});

test('Wochengewohnheit: der Wert gilt für die ganze Woche und gibt einmal XP', async () => {
  await seed();
  const counter = WEEKLY_HABITS.find((habit) => habit.notionType === 'counter' && habit.target > 1);
  const reached = await tool('habit_set_weekly', { habit: counter.key, value: counter.target });
  assert.equal(reached.data.data.met, true);
  const after = await totalXP();
  await tool('habit_set_weekly', { habit: counter.key, value: counter.target + 1 });
  assert.equal(await totalXP(), after);
});

test('Ziele: doppelt anlegen, erledigen, wieder öffnen, fallen lassen', async () => {
  await seed();
  const first = await tool('goal_create', { title: 'Keller entrümpeln' });
  const again = await tool('goal_create', { title: 'Keller entrümpeln' });
  assert.equal(first.data.data.created, true);
  assert.equal(again.data.data.created, false);
  assert.equal(again.data.data.goal.id, first.data.data.goal.id);
  const start = await totalXP();
  await tool('goal_update', { id: GOAL.open, status: 'erledigt' });
  assert.ok(await totalXP() > start);
  await tool('goal_update', { id: GOAL.open, status: 'offen' });
  assert.equal(await totalXP(), start);
  await tool('goal_update', { id: GOAL.open, status: 'abgebrochen' });
  assert.equal(await totalXP(), start, 'ein Ziel fallen zu lassen kostet nichts');
});

test('ein Wochenziel gilt für seine Woche, nicht ab dem Monatsersten', async () => {
  const { data } = await tool('goal_create', { title: 'Drei Abende ohne Handy', period: 'week' });
  assert.equal(data.data.goal.period_start, monday(TODAY));
  const review = (await agent('weekly-review')).json.data;
  assert.equal(review.goals.open.find((goal) => goal.title === 'Drei Abende ohne Handy').ends, day(6, monday(TODAY)));
  assert.equal((await tool('goal_create', { title: 'x', period: 'week', month: '2026-01' })).isError, true);
});

test('dieselbe Dividende wird nicht zweimal gebucht', async () => {
  await seed();
  const input = { asset_id: 'a-sap', type: 'dividend', date: day(-2), amount: 12.5 };
  assert.equal((await tool('finance_add_trade', input)).isError, false);
  const again = await tool('finance_add_trade', input);
  assert.equal(again.isError, true);
  assert.match(again.text, /duplicate_trade/);
});

test('ungültige Eingaben ändern nichts und nennen den Grund', async () => {
  const cases = [
    ['todo', 'POST', { title: '' }], ['todo', 'POST', { title: 'x', date: '2026-02-30' }], ['todo', 'POST', { title: 'x', unsinn: 1 }],
    ['todo', 'PATCH', { id: 'keine-uuid', done: true }], ['habits/toggle', 'POST', { habit: 'gibtsnicht', done: true }],
    ['habits/toggle', 'POST', { habit: DAILY_HABITS[0].key, done: true, date: day(1) }], ['goals', 'PATCH', { id: GOAL.open, status: 'halb' }],
  ];
  for (const [path, method, body] of cases) {
    const { status, json } = await agent(path, { method, body });
    assert.ok(status >= 400 && status < 500, `${path} ${JSON.stringify(body)}: ${status}`);
    assert.ok(json.error.code && json.error.message);
    assert.notEqual(json.error.code, 'internal_error');
  }
});

test('mit dem Lese-Token gibt es keine Schreib-Werkzeuge', async () => {
  const { tools } = await rpc('tools/list', {}, TOKENS.read);
  assert.ok(tools.some((entry) => entry.name === 'get_weekly_review'));
  assert.ok(tools.every((entry) => entry.annotations.readOnlyHint), tools.filter((entry) => !entry.annotations.readOnlyHint).map((entry) => entry.name).join());
  assert.equal((await agent('todo', { method: 'POST', body: { title: 'x' }, token: TOKENS.read })).status, 401);
});

test('löschen ist weich und lässt sich zurücknehmen', async () => {
  await seed();
  await tool('todo_delete', { id: TASK.idea });
  assert.equal((await tasksOf('Neue Kopfhörer vergleichen')).length, 0);
  await tool('todo_restore', { id: TASK.idea });
  assert.equal((await tasksOf('Neue Kopfhörer vergleichen')).length, 1);
});
