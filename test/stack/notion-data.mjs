// Erfundene Abos und Reflexionen für den Notion-Nachbau.
import { day, monday, TODAY } from './dates.mjs';

export function notionData() {
  const anchor = (offset) => day(offset);
  return {
    subscriptions: [
      { id: 'abo-1', service: 'Musik-Streaming', amount: 11.99, interval: 'Monatlich', status: 'Aktiv', category: 'Unterhaltung', anchor: anchor(-28) },
      { id: 'abo-2', service: 'Fitnessstudio', amount: 39.9, interval: 'Monatlich', status: 'Aktiv', category: 'Gesundheit', anchor: anchor(-25) },
      { id: 'abo-3', service: 'Autoversicherung', amount: 312.5, interval: 'Quartalsweise', status: 'Aktiv', category: 'Versicherung', anchor: anchor(-86) },
      { id: 'abo-4', service: 'Cloud-Speicher', amount: 99, interval: 'Jährlich', status: 'Aktiv', category: 'Software', anchor: anchor(-200) },
      { id: 'abo-5', service: 'Altes Magazin', amount: 8, interval: 'Monatlich', status: 'Inaktiv', category: 'Unterhaltung', anchor: anchor(-10) },
      { id: 'abo-6', service: 'Ohne Datum', amount: 5, interval: 'Monatlich', status: 'Aktiv', category: 'Sonstiges', anchor: null },
    ],
    reflections: Array.from({ length: 14 }, (_, i) => {
      const date = day(6, monday(day(-7 * (i + 1), TODAY)));
      return {
        id: `reflect-${i}`, date, type: 'Woche', title: `Wochenreflexion ${date}`,
        text: `## Was lief gut?\n\nTesteintrag ${i + 1}: drei Trainings geschafft und zwei Abende ohne Bildschirm.\n\n- Früher schlafen gegangen\n\n- Einkauf für die Woche geplant\n\n## Was nehme ich mit?\n\nFeste Zeiten helfen mir mehr als lange Listen.`,
      };
    }),
  };
}
