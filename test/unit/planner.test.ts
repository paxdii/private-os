import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayAgenda, finishedOn, nextEntry, openSince } from '@/lib/todo/agenda';
import { parseQuickTask } from '@/lib/todo/quick';
import type { CalendarEvent, Task } from '@/lib/todo/types';

const DAY = '2026-12-24'; // a Thursday
let order = 0;
const task = (patch: Partial<Task>): Task => ({
  id: `t${++order}`, title: 'Aufgabe', priority: 'none', date: DAY, slot: 'anytime', time: null, duration: 30, repeat: 'none', reminder: null,
  notes: '', subtasks: [], done: false, completedDates: [], order, emoji: '', theme: 'general', ...patch,
});
const event = (patch: Partial<CalendarEvent>): CalendarEvent => ({ id: `e${++order}`, feedId: 'f', title: 'Termin', date: DAY, time: '10:00', end: '11:00', duration: 60, location: '', ...patch });

test('agenda: clock times first, then priority, done last', () => {
  const agenda = dayAgenda([
    task({ id: 'low', priority: 'low' }), task({ id: 'high', priority: 'high' }), task({ id: 'late', time: '16:00', slot: 'afternoon' }),
    task({ id: 'done', time: '08:00', done: true }), task({ id: 'other-day', date: '2026-12-25' }), task({ id: 'inbox', date: null }),
    task({ id: 'deleted', deletedAt: '2026-12-23T10:00:00Z' }),
  ], [event({ id: 'meeting' }), event({ id: 'holiday', time: null, end: null }), event({ id: 'tomorrow', date: '2026-12-25' })], DAY);
  assert.deepEqual(agenda.entries.map((entry) => entry.id), ['meeting', 'late', 'high', 'low', 'done']);
  assert.deepEqual(agenda.allDay.map((e) => e.id), ['holiday']);
  assert.deepEqual([agenda.total, agenda.open, agenda.done, agenda.openMinutes, agenda.eventMinutes], [4, 3, 1, 90, 60]);
});

test('agenda: a recurring task counts per day', () => {
  const daily = task({ repeat: 'daily', date: '2026-12-20', completedDates: ['2026-12-23'] });
  assert.equal(dayAgenda([daily], [], '2026-12-23').done, 1);
  assert.equal(dayAgenda([daily], [], DAY).open, 1);
});

test('agenda: next is what is running or comes next', () => {
  const agenda = dayAgenda([task({ id: 'morning', time: '08:00', slot: 'morning' }), task({ id: 'evening', time: '19:00', slot: 'evening' })], [event({})], DAY);
  assert.equal(nextEntry(agenda, 10 * 60 + 30)?.kind, 'event', 'still running');
  assert.equal(nextEntry(agenda, 12 * 60)?.id, 'evening');
  assert.equal(nextEntry(agenda, 22 * 60), null);
});

test('agenda: carried over tasks say since when', () => {
  assert.equal(dayAgenda([task({ rolledFrom: '2026-12-21' }), task({ rolledFrom: null })], [], DAY).carried, 1);
  assert.equal(openSince('2026-12-23', DAY), 'seit gestern offen');
  assert.equal(openSince('2026-12-21', DAY), 'seit Montag offen');
  assert.match(openSince('2026-12-02', DAY), /^seit 2\. Dez\.? offen$/);
});

test('finished day: before 01:00 still belongs to the evening before', () => {
  assert.deepEqual(finishedOn(task({ done: true, completedAt: '2026-12-24T23:30:00Z' })), ['2026-12-24']);
  assert.deepEqual(finishedOn(task({ done: true, completedAt: '2026-12-25T00:30:00Z' })), ['2026-12-25']);
  assert.deepEqual(finishedOn(task({ done: true })), [DAY]);
  assert.deepEqual(finishedOn(task({ done: false })), []);
});

test('quick entry: understands only what is unambiguous', () => {
  const parse = (text: string) => { const { title, date, time } = parseQuickTask(text, DAY); return [title, date, time]; };
  assert.deepEqual(parse('Einkaufen'), ['Einkaufen', DAY, null]);
  assert.deepEqual(parse('14:30 Zahnarzt'), ['Zahnarzt', DAY, '14:30']);
  assert.deepEqual(parse('Zahnarzt um 9 Uhr'), ['Zahnarzt', DAY, '09:00']);
  assert.deepEqual(parse('morgen 8:15 Uhr Laufen'), ['Laufen', '2026-12-25', '08:15']);
  assert.deepEqual(parse('Paket abholen übermorgen'), ['Paket abholen', '2026-12-26', null]);
  assert.deepEqual(parse('10 Bewerbungen lesen'), ['10 Bewerbungen lesen', DAY, null], 'a number is not a time');
  assert.deepEqual(parse('Guten Morgen Routine planen'), ['Guten Morgen Routine planen', DAY, null]);
  assert.deepEqual(parse('morgen'), ['morgen', DAY, null]);
  assert.deepEqual(parse('25:00 Test'), ['25:00 Test', DAY, null]);
});
