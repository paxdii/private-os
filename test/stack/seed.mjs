// Füllt die Testdatenbank mit erfundenen, aber plausiblen Daten der letzten 150 Tage.
// Alles ist aus festen Formeln berechnet, zwei Läufe am selben Tag ergeben dasselbe.
import { DAILY_HABITS } from '../../lib/habits.ts';
import { levelForXP } from '../../lib/db.ts';
import { serviceJwt, STUB_URL } from './config.mjs';
import { readFileSync } from 'node:fs';
import { day, monday, rnd, TODAY, weekday } from './dates.mjs';

const DAYS = 150;
const round = (value, digits = 1) => Number(value.toFixed(digits));
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const TASK = { report: uuid(1), dentist: uuid(2), groceries: uuid(3), water: uuid(4), rent: uuid(5), inbox: uuid(6), late: uuid(7), done: uuid(8), week: uuid(9), idea: uuid(10) };
export const GOAL = { open: 'goal-open', week: 'goal-week', done: 'goal-done', pastOpen: 'goal-past-open', pastDone: 'goal-past-done', dropped: 'goal-dropped' };

/** Direkter Zugriff auf die Testdatenbank, an der App vorbei. */
export const rest = (path, init = {}) => fetch(`${STUB_URL}/rest/v1/${path}`, {
  ...init,
  headers: { 'content-type': 'application/json', 'content-profile': 'private', 'accept-profile': 'private', authorization: `Bearer ${serviceJwt()}`, prefer: 'resolution=merge-duplicates' },
});

async function insert(table, rows) {
  for (let i = 0; i < rows.length; i += 500) {
    const res = await rest(table, { method: 'POST', body: JSON.stringify(rows.slice(i, i + 500)) });
    if (!res.ok) throw new Error(`Testdaten für ${table}: ${res.status} ${await res.text()}`);
  }
}
const docs = (table, entries) => insert(table, entries.map(([doc_id, data]) => ({ doc_id, data })));

function habitDays() {
  const vacation = new Set([40, 41, 42, 43, 44].map((n) => day(-n)));
  return Array.from({ length: DAYS }, (_, i) => i).filter((ago) => ago !== 19).map((ago) => {
    const date = day(-ago);
    if (vacation.has(date)) return [date, { date, habits: {}, vacation: true, vacationLabel: 'Testurlaub' }];
    const today = ago === 0;
    const habits = Object.fromEntries(DAILY_HABITS.map((habit, h) => [habit.key, today ? h < 3 : rnd(ago * 11 + h * 3) < (h === 0 ? 1.1 : 0.78 - (ago > 60 ? 0.12 : 0))]));
    const week = monday(date);
    const wd = weekday(date);
    const weekSeed = Date.parse(week) / 604800000;
    const gymTotal = today || week === monday(TODAY) ? Math.min(2, wd) : 2 + Math.floor(rnd(weekSeed) * 2.4);
    habits.reflexion = week !== monday(TODAY) && rnd(weekSeed + 5) > 0.25;
    habits.lesen = rnd(weekSeed + 9) > 0.4;
    return [date, {
      date, habits, mood: today ? 7 : 4 + Math.floor(rnd(ago * 7 + 1) * 6), gymWeek: gymTotal, saunaWeek: rnd(weekSeed + 2) > 0.5 ? 1 : 0,
      ...(today ? {} : { schritte: Math.round(4200 + rnd(ago * 5) * 9000), gewicht: round(79.6 + ago * 0.018 + rnd(ago) * 0.6) }),
      ...(ago % 2 === 0 ? { dankbar: 'Ein ruhiger Morgen, gutes Essen, ein Anruf von Freunden.', intention: 'Eins nach dem anderen.' } : {}),
      ...(ago % 2 === 0 && !today ? { gutGemacht: 'Früh angefangen und den Bericht fertig gemacht.', besserMorgen: 'Handy eher weglegen.' } : {}),
    }];
  });
}

function whoop() {
  return Array.from({ length: DAYS }, (_, ago) => {
    const date = day(-ago);
    const wave = Math.sin(ago / 9) * 9;
    const hrv = round(64 + wave + (rnd(ago * 3) - 0.5) * 16, 1);
    const sleepHours = round(7.1 + (rnd(ago * 13) - 0.45) * 1.9);
    const asleep = sleepHours * 60;
    return [date, {
      date, recovery: Math.round(Math.min(97, Math.max(18, 58 + wave * 1.8 + (rnd(ago * 17) - 0.5) * 34))), hrv, rhr: Math.round(54 - wave / 5 + rnd(ago) * 4),
      spo2: 96, skinTempC: 33.4, strain: ago === 0 ? 6.2 : round(6 + rnd(ago * 19) * 11), avgHr: 68, maxHr: 158, kilojoule: Math.round(9200 + rnd(ago) * 3500),
      steps: ago === 0 ? 4312 : Math.round(4200 + rnd(ago * 5) * 9000),
      sleepHours, sleepPerformance: Math.round(Math.min(100, sleepHours / 7.9 * 100)), sleepEfficiency: 91, sleepConsistency: Math.round(62 + rnd(ago * 23) * 28),
      respiratoryRate: 14.6, sleepLatencyMin: 9, sleepStages: { light: Math.round(asleep * 0.52), deep: Math.round(asleep * 0.22), rem: Math.round(asleep * 0.26), awake: 34 },
      disturbances: 7, sleepCycleCount: 5, bodyWeightKg: 79.8, heightMeter: 1.82, maxHeartRate: 193,
      workouts: rnd(ago * 29) > 0.55 ? [{ id: `w${ago}`, sportId: 45, start: `${date}T16:10:00.000Z`, end: `${date}T17:15:00.000Z`, durationMin: 65, strain: 10.4, avgHr: 128, maxHr: 166, kilojoule: 1900 }] : [],
      updatedAt: Date.now() - ago * 86400000,
    }];
  });
}

function history() {
  const cycles = [], sleeps = [], workouts = [], journal = [];
  for (let ago = DAYS + 320; ago > DAYS; ago--) {
    const date = day(-ago);
    const alcohol = rnd(ago * 31) > 0.82;
    const hrv = round(58 + Math.sin(ago / 14) * 8 + rnd(ago) * 9 - (alcohol ? 13 : 0));
    cycles.push([date, { date, start: `${date}T06:00:00Z`, recovery: Math.round(Math.max(15, 60 + Math.sin(ago / 14) * 15 + rnd(ago * 2) * 15 - (alcohol ? 24 : 0))), rhr: Math.round(56 - rnd(ago) * 4 + (alcohol ? 5 : 0)), hrv, strain: round(7 + rnd(ago * 3) * 9), skinTempC: 33.3, spo2: 96 }]);
    const asleep = 400 + rnd(ago * 5) * 90;
    sleeps.push([date, { date, nap: false, performance: 80 + Math.round(rnd(ago) * 15), respiratoryRate: 14.8, asleepMin: asleep, inBedMin: asleep + 40, lightMin: asleep * 0.52, deepMin: asleep * 0.22, remMin: asleep * 0.26, awakeMin: 40, efficiency: 90, consistency: 70 }]);
    if (ago % 3 === 0) workouts.push([`${date}-w`, { date, activity: ago % 2 ? 'Weightlifting' : 'Running', durationMin: 58, strain: 10.1 }]);
    journal.push([date, { date, answers: { 'Have any alcoholic drinks?': alcohol, 'Took creatine?': rnd(ago * 7) > 0.4, 'Viewed a screen device in bed?': rnd(ago * 9) > 0.5 } }]);
  }
  return { cycles, sleeps, workouts, journal };
}

function xp() {
  let total = 0;
  const out = [];
  for (let ago = 90; ago >= 0; ago--) {
    for (let n = 0; n < (ago === 0 ? 3 : 6); n++) {
      const habit = DAILY_HABITS[n].key;
      const miss = ago > 0 && rnd(ago * 41 + n) > 0.93;
      const xpGained = miss ? -18 : 40;
      total = Math.max(0, total + xpGained);
      const date = day(-ago);
      const key = miss ? `${date}:${habit}:penalty` : `${date}:${habit}`;
      out.push([`xp-${ago}-${n}`, { date, habit: miss ? `${habit}_missed` : habit, xpGained, totalXP: total, level: levelForXP(total), createdAt: Date.now() - ago * 86400000 - (7 - n) * 60000, idempotencyKey: key }]);
    }
  }
  return out;
}

const month = (offset) => { const d = new Date(`${TODAY.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + offset); return d.toISOString().slice(0, 10); };
const goals = () => [
  [GOAL.open, { title: 'Zwölf Trainings im Monat', month: month(0), status: 'offen', pinned: true, period: 'month', category: 'Health', createdAt: `${month(0)}T08:00:00Z` }],
  [GOAL.week, { title: 'Zwei Kapitel lesen', month: monday(TODAY), status: 'offen', pinned: false, period: 'week', category: 'Personal', createdAt: `${monday(TODAY)}T08:00:00Z` }],
  [GOAL.done, { title: 'Steuerunterlagen sortieren', month: month(0), status: 'erledigt', pinned: false, period: 'month', category: 'Personal', createdAt: `${month(0)}T08:00:00Z` }],
  [GOAL.pastOpen, { title: 'Portfolio-Seite überarbeiten', month: month(-1), status: 'offen', pinned: false, period: 'month', category: 'Business', createdAt: `${month(-1)}T08:00:00Z` }],
  [GOAL.pastDone, { title: 'Zahnarzttermin ausmachen', month: month(-1), status: 'erledigt', pinned: false, period: 'month', category: 'Health', createdAt: `${month(-1)}T08:00:00Z` }],
  [GOAL.dropped, { title: 'Marathon anmelden', month: month(-1), status: 'abgebrochen', pinned: false, period: 'month', category: 'Health', createdAt: `${month(-1)}T08:00:00Z` }],
];

function tasks() {
  const base = { priority: 'none', scheduled_date: TODAY, slot: 'anytime', duration: 30, recurrence: 'none', notes: '', subtasks: [], done: false, completed_dates: [], sort_order: 0, emoji: '✨', theme: 'general', start_time: null, reminder: null };
  const past = (n, every = 1) => Array.from({ length: n }, (_, i) => day(-(i + 1) * every));
  return [
    { id: TASK.report, title: 'Quartalsbericht fertigstellen', priority: 'high', slot: 'morning', start_time: '09:30', duration: 90, emoji: '📊', theme: 'work', subtasks: [{ id: 's1', title: 'Zahlen prüfen', done: true }, { id: 's2', title: 'Fazit schreiben', done: false }] },
    { id: TASK.dentist, title: 'Zahnarzt', priority: 'medium', slot: 'afternoon', start_time: '14:15', duration: 45, emoji: '🦷', theme: 'health' },
    { id: TASK.groceries, title: 'Wocheneinkauf', slot: 'evening', duration: 40, emoji: '🛒', theme: 'home' },
    { id: TASK.water, title: 'Pflanzen gießen', slot: 'morning', duration: 10, recurrence: 'daily', scheduled_date: day(-20), completed_dates: past(12), emoji: '🪴', theme: 'home' },
    { id: TASK.rent, title: 'Miete prüfen', slot: 'anytime', duration: 5, recurrence: 'monthly', scheduled_date: day(-61), emoji: '🏠', theme: 'finance' },
    { id: TASK.inbox, title: 'Reise für Mai recherchieren', scheduled_date: null, emoji: '✈️', priority: 'low' },
    { id: TASK.idea, title: 'Neue Kopfhörer vergleichen', scheduled_date: null, emoji: '🎧' },
    { id: TASK.late, title: 'Rechnung an Versicherung schicken', scheduled_date: day(-3), slot: 'morning', duration: 15, priority: 'high', emoji: '📮', theme: 'finance' },
    { id: TASK.done, title: 'Wäsche', slot: 'morning', done: true, emoji: '🧺', theme: 'home' },
    { id: TASK.week, title: 'Wochenplanung', scheduled_date: day(-weekday(TODAY) - 7), recurrence: 'weekly', slot: 'morning', completed_dates: [monday(TODAY)], emoji: '🗓️', theme: 'work' },
    ...Array.from({ length: 5 }, (_, i) => ({ id: uuid(20 + i), title: ['Auto zum Service', 'Geschenk besorgen', 'Backup prüfen', 'Mit Lena telefonieren', 'Keller aufräumen'][i], scheduled_date: day(i + 1), slot: ['morning', 'afternoon', 'evening'][i % 3], emoji: '✨' })),
  ].map((t, i) => ({ ...base, sort_order: i, ...t }));
}

// Kursverläufe als feste Kurven; der letzte Punkt ist der heutige Kurs.
const PRICE = { 'VWCE.DE': [112, 141.2], 'SAP.DE': [168, 236.4], MSFT: [352, 412.6], 'BTC-EUR': [52000, 81250], 'SOL-EUR': [118, 96.4] };
const priceAt = (symbol, ago) => { const [from, to] = PRICE[symbol]; const t = 1 - Math.min(ago, 540) / 540; return (from + (to - from) * t) * (1 + (ago === 0 ? 0 : Math.sin(ago / 17 + symbol.length) * 0.035)); };

function finance() {
  const assets = [
    ['a-etf', { name: 'Vanguard FTSE All-World', cls: 'etf', identifier: 'IE00BK5BQT80', isin: 'IE00BK5BQT80', symbol: 'VWCE', yahooSymbol: 'VWCE.DE' }],
    ['a-sap', { name: 'SAP', cls: 'stocks', identifier: 'DE0007164600', isin: 'DE0007164600', symbol: 'SAP', yahooSymbol: 'SAP.DE' }],
    ['a-msft', { name: 'Microsoft', cls: 'stocks', identifier: 'US5949181045', isin: 'US5949181045', symbol: 'MSFT', yahooSymbol: 'MSFT' }],
    ['a-btc', { name: 'Bitcoin', cls: 'crypto', identifier: 'BTC', symbol: 'BTC', yahooSymbol: 'BTC-EUR', coinId: 'bitcoin' }],
    ['a-sol', { name: 'Solana', cls: 'crypto', identifier: 'SOL', symbol: 'SOL', yahooSymbol: 'SOL-EUR', coinId: 'solana' }],
    ['a-cash', { name: 'Tagesgeld', cls: 'cash', identifier: 'CASH', openingBalanceEur: 4200, openingBalanceDate: day(-500) }],
  ].map(([id, a]) => [id, { currency: 'EUR', active: true, importedDummy: false, shares: 0, costEur: 0, realizedEur: 0, quoteMultiplier: 1, createdAt: Date.now() - 500 * 86400000, updatedAt: Date.now(), ...a }]);
  const byId = Object.fromEntries(assets);
  const tx = [];
  const trade = (id, assetId, type, ago, shares, extra = {}) => {
    const price = round(priceAt(byId[assetId].yahooSymbol, ago), 2);
    tx.push([id, { assetId, type, datetime: `${day(-ago)}T10:00:00.000Z`, name: byId[assetId].name, identifier: byId[assetId].identifier, shares, price, amount: round(shares * price, 2), currency: 'EUR', fee: 1, tax: 0, createdAt: Date.now() - ago * 86400000, ...extra }]);
  };
  for (let m = 0; m < 17; m++) trade(`t-etf-${m}`, 'a-etf', 'buy', 505 - m * 30, 2.5);
  trade('t-sap-1', 'a-sap', 'buy', 420, 12);
  trade('t-sap-2', 'a-sap', 'sell', 95, 4, { tax: 18.4 });
  trade('t-msft-1', 'a-msft', 'buy', 300, 5, { fee: 2 });
  trade('t-msft-2', 'a-msft', 'sell', 30, 5, { fee: 2, tax: 9.1 });
  trade('t-btc-1', 'a-btc', 'buy', 260, 0.05);
  trade('t-sol-1', 'a-sol', 'buy', 210, 14);
  const cash = (id, type, ago, amount) => tx.push([id, { assetId: 'a-cash', type, datetime: `${day(-ago)}T09:00:00.000Z`, name: 'Tagesgeld', identifier: 'CASH', amount, currency: 'EUR', createdAt: Date.now() - ago * 86400000 }]);
  cash('t-cash-1', 'deposit', 200, 1500); cash('t-cash-2', 'withdrawal', 110, 600); cash('t-cash-3', 'deposit', 25, 800);
  tx.push(['t-div-1', { assetId: 'a-sap', type: 'dividend', datetime: `${day(-160)}T09:00:00.000Z`, name: 'SAP', identifier: 'DE0007164600', amount: 26.4, tax: 7.26, currency: 'EUR', createdAt: Date.now() - 160 * 86400000 }]);

  const heldAt = (assetId, ago) => tx.reduce((n, [, t]) => t.assetId !== assetId || t.datetime.slice(0, 10) > day(-ago) ? n : n + (t.type === 'buy' ? t.shares : t.type === 'sell' ? -t.shares : 0), 0);
  const cashAt = (ago) => 4200 + tx.reduce((n, [, t]) => t.assetId !== 'a-cash' || t.datetime.slice(0, 10) > day(-ago) ? n : n + (t.type === 'deposit' ? t.amount : -t.amount), 0);
  const values = [];
  for (let ago = 499; ago >= 1; ago -= ago > 160 ? 7 : 1) {
    const value = cashAt(ago) + assets.filter(([, a]) => a.yahooSymbol).reduce((n, [id, a]) => n + heldAt(id, ago) * priceAt(a.yahooSymbol, ago), 0);
    values.push([day(-ago), { value: round(value, 2), ...(ago <= 160 ? { updatedAt: Date.now() - ago * 86400000 } : { importedAt: Date.now() }) }]);
  }
  const quotes = Object.fromEntries(Object.keys(PRICE).map((symbol) => [symbol, { priceEur: priceAt(symbol, 0), previousCloseEur: priceAt(symbol, 0) * (symbol === 'SOL-EUR' ? 1.021 : 0.994), currency: symbol === 'MSFT' ? 'USD' : 'EUR', asOf: Date.now() }]));
  return { assets, tx, values, quotes };
}

export async function seed() {
  // Über die API statt über `docker exec`, das je nach Last mehrere Sekunden braucht.
  const tables = [...readFileSync('supabase/setup.sql', 'utf8').matchAll(/create table if not exists private\.(\w+)/g)].map((match) => match[1]);
  await Promise.all(tables.map(async (table) => {
    const res = await rest(`${table}?${table === 'todo_tasks' ? 'id' : 'doc_id'}=not.is.null`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`${table} leeren: ${res.status} ${await res.text()}`);
  }));
  const imported = history();
  const fin = finance();
  await Promise.all([
    docs('habits', habitDays()), docs('whoop_daily', whoop()), docs('xp_log', xp()), docs('goals', goals()), insert('todo_tasks', tasks()),
    docs('whoop_cycles', imported.cycles), docs('whoop_sleeps', imported.sleeps), docs('whoop_workouts', imported.workouts), docs('whoop_journal', imported.journal),
    docs('blood_tests', [
      ['b1', { date: day(-60), lab: 'Testlabor', label: 'Kontrolle', kind: 'blood', markers: [{ group: 'Vitamine', name: 'Vitamin D', key: 'vitamin_d', value: 27, unit: 'ng/ml', refLow: 30, refHigh: 100, flag: 'low' }, { group: 'Fette', name: 'HDL', key: 'hdl', value: 58, unit: 'mg/dl', refLow: 40, flag: 'ok' }] }],
      ['b2', { date: day(-420), lab: 'Testlabor', label: 'Basis', kind: 'blood', markers: [{ group: 'Vitamine', name: 'Vitamin D', key: 'vitamin_d', value: 19, unit: 'ng/ml', refLow: 30, refHigh: 100, flag: 'low' }, { group: 'Fette', name: 'HDL', key: 'hdl', value: 51, unit: 'mg/dl', refLow: 40, flag: 'ok' }] }],
    ]),
    docs('finance_assets', fin.assets), docs('finance_transactions', fin.tx), docs('finance_value_history', fin.values),
    // Ein weit in der Zukunft liegender Zeitstempel hält die Testkurse fest, es wird nichts live geladen.
    docs('finance_price_cache', [['yahoo', { source: 'yahoo', quotes: fin.quotes, fetchedAt: Date.now() + 30 * 86400000 }]]),
    docs('finance_savings_plan', [['current', { isin: 'IE00BK5BQT80', name: 'Vanguard FTSE All-World', monthlyEur: 320, interval: 'monthly', startDate: day(-505), updatedAt: Date.now() }]]),
    docs('finance_goals', [['fg-1', { name: 'Notgroschen', targetEur: 8000, savedEur: 5900, deadline: day(190), createdAt: Date.now() - 86400000 }]]),
    docs('finance_income', [[TODAY.slice(0, 7), { month: TODAY.slice(0, 7), amountEur: 2600, source: 'manual', updatedAt: Date.now() }]]),
  ]);
  process.env.SUPABASE_URL = STUB_URL;
  process.env.SUPABASE_SECRET_KEY = serviceJwt();
  const { recalculateAssetFromLedger } = await import('../../lib/finance/portfolio.ts');
  for (const [id] of fin.assets) await recalculateAssetFromLedger(id);
}
