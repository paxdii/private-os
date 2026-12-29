// Fällt eine Quelle aus, muss das zu erkennen sein: "nicht lesbar" ist nicht "nichts da".
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { agent, control, ui } from './client.mjs';
import { seed } from '../stack/seed.mjs';

before(async () => { await seed(); await control({ down: [], delayMs: 0, resetNotion: true }); });
after(() => control({ down: [], delayMs: 0 }));

test('Notion aus: Abos und Reflexionen sind unbekannt, der Rest bleibt da', async () => {
  await control({ down: ['notion'] });
  const { json, status } = await agent('daily-brief');
  assert.equal(status, 200);
  assert.equal(json.data.sources.subscriptions, 'unavailable');
  assert.equal(json.data.sources.tasks, 'ok');
  assert.equal(json.data.sources.habits, 'ok');
  assert.ok(json.warnings.some((warning) => warning.kind === 'unavailable' && warning.source.startsWith('subscriptions')));
  assert.doesNotMatch(json.data.summary, /Keine Abbuchung/);
  const week = await agent('weekly-review');
  assert.equal(week.json.data.sources.subscriptions, 'unavailable');
  assert.ok(week.json.data.habits.done > 0);
  await control({ down: [] });
});

test('Datenbank aus: keine erfundenen Nullen', async () => {
  await control({ down: ['supabase'] });
  const started = Date.now();
  const { json, status } = await agent('daily-brief');
  assert.equal(status, 200);
  assert.ok(Date.now() - started < 8000, `Die Antwort kam erst nach ${Date.now() - started} ms`);
  for (const source of ['tasks', 'health', 'habits', 'goals', 'finance', 'xp']) assert.equal(json.data.sources[source], 'unavailable', source);
  assert.equal(json.data.tasks.open_count, undefined);
  assert.equal(json.data.sources.subscriptions, 'ok');
  assert.doesNotMatch(json.data.summary, /Alle Aufgaben|Keine Aufgaben|Synchronisation steht/);
  const week = await agent('weekly-review');
  assert.equal(week.json.data.habits, undefined);
  assert.equal(week.json.data.tasks, undefined);
  assert.equal(week.json.data.sources.health, 'unavailable');
  assert.ok((await ui('/api/todo')).status >= 500, 'die App bekommt einen Fehler, keine leere Liste');
  await control({ down: [] });
});

test('danach ist alles wieder da', async () => {
  const { json } = await agent('daily-brief');
  assert.equal(json.data.sources.tasks, 'ok');
  assert.equal(json.data.sources.subscriptions, 'ok');
});
