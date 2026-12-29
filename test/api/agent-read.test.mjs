// Lesende Agent-API: Zugang, Quellen-Status, gleiche Zahlen wie in der App.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { agent, control, tool, ui } from './client.mjs';
import { TOKENS } from '../stack/config.mjs';
import { day, monday, TODAY } from '../stack/dates.mjs';
import { rest, seed, TASK } from '../stack/seed.mjs';

before(async () => { await control({ down: [], delayMs: 0, resetNotion: true }); await seed(); });

test('ohne oder mit falschem Token gibt es nichts zu lesen', async () => {
  for (const path of ['index', 'daily-brief', 'weekly-review', 'todo', 'finance']) {
    const { status, json } = await agent(path, { token: 'falsch' });
    assert.equal(status, 401, path);
    assert.equal(json.data, undefined);
  }
  assert.equal((await ui('/api/review/week', { auth: false })).status, 401);
  assert.equal((await ui('/api/todo', { auth: false })).status, 401);
});

test('das Tagesbriefing enthält Aufgaben, offene Reste und den Status jeder Quelle', async () => {
  const { json } = await agent('daily-brief');
  const { data } = json;
  assert.equal(data.date, TODAY);
  for (const [source, status] of Object.entries(data.sources)) assert.ok(['ok', 'empty', 'stale', 'unavailable'].includes(status), `${source}: ${status}`);
  assert.equal(data.sources.tasks, 'ok');
  assert.equal(data.sources.calendar, 'empty', 'kein Kalender verbunden ist kein Ausfall');
  const late = data.tasks.schedule.find((entry) => entry.id === TASK.late);
  assert.equal(late.open_since, day(-3));
  assert.deepEqual(data.tasks.schedule.slice(0, 2).map((entry) => entry.time), ['09:30', '14:15']);
  assert.match(data.summary, /Aufgaben offen/);
});

test('Lesen verschiebt keine Aufgaben', async () => {
  await seed();
  await agent('daily-brief');
  await agent('weekly-review');
  const [stored] = await (await rest(`todo_tasks?id=eq.${TASK.late}&select=scheduled_date`)).json();
  assert.equal(stored.scheduled_date, day(-3));
});

test('die Wochenauswertung ist in App, API und MCP dieselbe', async () => {
  const [app, api, mcp] = [await ui('/api/review/week'), await agent('weekly-review'), await tool('get_weekly_review')];
  assert.deepEqual(app.json.review, api.json.data);
  assert.deepEqual(mcp.data.data, api.json.data);
  const { week, compared_with: compared, days, habits } = api.json.data;
  assert.equal(week.from, monday(TODAY));
  assert.equal(compared.to, day(-7), 'verglichen wird bis zum selben Wochentag');
  // Die Quote lässt sich aus den Tagen nachrechnen, der laufende Tag zählt nicht mit.
  const closed = days.filter((entry) => entry.date !== TODAY);
  const done = closed.reduce((sum, entry) => sum + entry.habits_done, 0);
  const possible = closed.reduce((sum, entry) => sum + entry.habits_possible, 0);
  assert.equal(habits.done, done);
  assert.equal(habits.possible, possible);
  if (possible) assert.equal(habits.completion_pct, Math.round(done / possible * 100));
});

test('eine abgeschlossene Woche umfasst sieben Tage, eine künftige gibt es nicht', async () => {
  const past = await agent(`weekly-review?date=${day(-7)}`);
  assert.equal(past.json.data.week.days, 7);
  assert.equal(past.json.data.week.running, false);
  assert.deepEqual(past.json.data.upcoming_charges, []);
  const future = await agent(`weekly-review?date=${day(8)}`);
  assert.equal(future.status, 400);
  assert.equal(future.json.error.code, 'future_date');
  assert.equal((await agent('weekly-review?date=morgen')).status, 400);
});

test('Gesundheit nennt Messtag, Vergleichswert und den laufenden Tag', async () => {
  const { json } = await agent(`health?date=${TODAY}`);
  const { snapshot, comparison, status } = json.data;
  assert.equal(status, 'ok');
  assert.equal(snapshot.is_current, true);
  assert.equal(snapshot.strain_is_partial, true);
  assert.equal(comparison.vs_yesterday.strain, undefined, 'ein halber Tag wird nicht mit einem ganzen verglichen');
  assert.ok(comparison.vs_usual.recovery_pct.days_measured >= 7);
});

test('der XP-Stand stimmt mit der App überein', async () => {
  const [app, api] = [await ui('/api/xp'), await agent('xp')];
  assert.equal(api.json.data.total_xp, app.json.totalXP);
  assert.equal(api.json.data.level, app.json.level);
});

test('der Index beschreibt jeden Endpunkt, den es gibt', async () => {
  const { json } = await agent('index', { token: TOKENS.read });
  const text = JSON.stringify(json.data);
  assert.match(text, /weekly-review/);
  assert.doesNotMatch(text, /Strafpunkte|deutlichen Abzug/);
});
