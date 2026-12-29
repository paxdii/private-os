// "morgen 14:30 Zahnarzt" → title, day and time. Understands only what is written
// unambiguously; everything else stays in the title.
const TIME = /(?:^|\s)(?:um\s+)?([01]?\d|2[0-3])(?::([0-5]\d)(?:\s*uhr)?|\s*uhr)(?=\s|$)/i;
const DAY_WORDS: Record<string, number> = { heute: 0, morgen: 1, übermorgen: 2 };
const DAY = /^(heute|morgen|übermorgen)(?=\s)|(?<=\s)(heute|morgen|übermorgen)$/i;

export type QuickTask = { title: string; date: string; time: string | null };

export function parseQuickTask(text: string, today: string): QuickTask {
  let title = text.trim();
  let time: string | null = null;
  const clock = TIME.exec(title);
  if (clock) {
    time = `${clock[1].padStart(2, '0')}:${clock[2] ?? '00'}`;
    title = `${title.slice(0, clock.index)} ${title.slice(clock.index + clock[0].length)}`.trim();
  }
  let date = today;
  const day = DAY.exec(title);
  if (day) {
    const shifted = new Date(`${today}T12:00:00Z`);
    shifted.setUTCDate(shifted.getUTCDate() + DAY_WORDS[day[0].toLowerCase()]);
    date = shifted.toISOString().slice(0, 10);
    title = title.replace(DAY, '');
  }
  title = title.replace(/\s+/g, ' ').trim();
  // "morgen" alone is a title, not a date without a task.
  return title ? { title, date, time } : { title: text.trim(), date: today, time: null };
}
