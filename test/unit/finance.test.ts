import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FinanceActivity } from '@/lib/finance/types';
import { chargesOutsideGains, stepReturn, timeWeightedReturn, xirr } from '@/lib/finance/returns';
import { selectPeriod } from '@/lib/finance/period';
import { quoteAge, quotesDue } from '@/lib/finance/prices';

let n = 0;
const tx = (type: FinanceActivity['type'], date: string, amount: number, extra: Partial<FinanceActivity> = {}): FinanceActivity =>
  ({ id: String(++n), type, datetime: `${date}T12:00:00Z`, amount, ...extra });
const close = (actual: number | null, expected: number, tolerance = 0.005) =>
  assert.ok(actual != null && Math.abs(actual - expected) <= tolerance, `${actual} statt ${expected}`);

test('Gebühren und Steuern eines Verkaufs werden nur einmal abgezogen', () => {
  // Kauf 1000 + 10 Gebühr, Verkauf 1200 − 10 Gebühr − 50 Steuer.
  // In der Tasche bleiben 1140 − 1010 = 130 €.
  const rows = [
    tx('buy', '2026-01-10', 1000, { fee: 10 }),
    tx('sell', '2026-06-10', 1200, { fee: 10, tax: 50, realizedGainNet: 130 }),
  ];
  assert.equal(chargesOutsideGains(rows), 0);
});

test('Abzüge auf Dividenden, Zinsen und reine Gebührenbuchungen zählen als Kosten', () => {
  const rows = [
    tx('dividend', '2026-03-01', 100, { tax: 27.5 }),
    tx('interest', '2026-03-31', 20, { tax: 5 }),
    tx('fees_taxes', '2026-04-01', 12),
  ];
  assert.equal(chargesOutsideGains(rows), 44.5);
});

test('Rendite p. a.: 1000 € werden in genau einem Jahr zu 1100 €', () => {
  const at = Date.parse('2026-01-01T12:00:00Z') + 31_557_600_000;
  close(xirr([tx('buy', '2026-01-01', 1000)], 1100, at), 10);
});

test('Rendite p. a. berücksichtigt Gebühren', () => {
  const at = Date.parse('2026-01-01T12:00:00Z') + 31_557_600_000;
  // 1000 gezahlt (990 + 10 Gebühr), 1000 wert: genau null.
  close(xirr([tx('buy', '2026-01-01', 990, { fee: 10 })], 1000, at), 0);
});

test('Ein- und Auszahlungen auf Cash gehören nicht in die Rendite der Anlagen', () => {
  const at = Date.parse('2026-01-01T12:00:00Z') + 31_557_600_000;
  const rows = [tx('buy', '2026-01-01', 1000), tx('deposit', '2026-02-01', 5000), tx('withdrawal', '2026-03-01', 1000)];
  close(xirr(rows, 1100, at), 10);
});

test('Zinsen zählen in Schritt- und Zeitraumrendite gleich', () => {
  const from = { date: '2026-01-01', value: 1000 };
  const to = { date: '2026-01-31', value: 1000 };
  const rows = [tx('interest', '2026-01-15', 10, { tax: 2.5 })];
  close(stepReturn(rows, from, to), 0.0075, 1e-9);
  const view = selectPeriod([from, to], rows, 'ALL', '2026-01-31');
  close(view.netGain, 7.5, 1e-9);
});

test('Zeitgewichtete Rendite rechnet Käufe heraus und lässt den Wechsel der Kursquelle neutral', () => {
  const series = [
    { date: '2026-01-01', value: 1000 },
    { date: '2026-02-01', value: 1100 }, // +10 %
    { date: '2026-03-01', value: 2100 }, // 1000 € zugekauft, 0 %
    { date: '2026-04-01', value: 1900 }, // Wechsel der Kursquelle, zählt nicht
    { date: '2026-05-01', value: 2090 }, // +10 %
  ];
  const rows = [tx('buy', '2026-02-15', 1000)];
  close(timeWeightedReturn(series, rows, '2026-04-01'), 0.21, 1e-9);
  assert.equal(timeWeightedReturn(series.slice(0, 1), rows), null);
});

const TTL = 20 * 60_000;
const quote = (priceEur: number, fetchedAt?: number) => ({ priceEur, currency: 'EUR', asOf: 0, ...(fetchedAt ? { fetchedAt } : {}) });

test('Ein gescheiterter Kursabruf macht nur diesen Kurs alt', () => {
  const now = 100 * TTL;
  const cache = { source: 'yahoo', fetchedAt: now, quotes: { A: quote(10, now), B: quote(20, now - 3 * TTL) }, tried: { A: now, B: now } };
  assert.deepEqual(quoteAge(['A', 'B'], cache, now), { staleIds: ['B'], fetchedAt: now - 3 * TTL });
  // Gerade erst versucht: nicht bei jedem Seitenaufruf erneut anfragen.
  assert.deepEqual(quotesDue(['A', 'B'], cache, now), []);
  assert.deepEqual(quotesDue(['A', 'B'], cache, now + TTL), ['A', 'B']);
});

test('Alte Cache-Einträge ohne eigenen Zeitstempel bleiben gültig', () => {
  const now = 100 * TTL;
  const cache = { source: 'yahoo', fetchedAt: now - 1000, quotes: { A: quote(10) } };
  assert.deepEqual(quotesDue(['A', 'NEU'], cache, now), ['NEU']);
  assert.deepEqual(quoteAge(['A', 'NEU'], cache, now), { staleIds: ['NEU'], fetchedAt: now - 1000 });
});
