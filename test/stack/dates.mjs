// Datumshilfen für die Testdaten, alles relativ zum heutigen App-Tag (Wechsel um 01:00 Wien).
import { appToday } from '../../lib/date.ts';

export const TODAY = appToday();
export const day = (offset, from = TODAY) => {
  const d = new Date(`${from}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
export const weekday = (iso) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7; // Montag = 0
export const monday = (iso) => day(-weekday(iso), iso);
/** Fester Zufall: gleiche Eingabe, gleiche Zahl zwischen 0 und 1. */
export const rnd = (seed) => { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); };
