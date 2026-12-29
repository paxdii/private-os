// Server-side XP ledger. Every award and reversal runs through settleXP, no
// matter whether a tap in the app or an assistant triggered it.
import { createHash } from 'node:crypto';
import { XP_LOG, levelForXP, type XPEntry } from './db';
import { supa } from './supabase';
import { xpDelta } from './xp';

const MAX_ATTEMPTS = 8;
const UNIQUE_VIOLATION = '23505';

type Row = { doc_id: string; data: XPEntry };

async function latestEntry(): Promise<{ id: string; totalXP: number }> {
  const { data, error } = await supa()
    .from(XP_LOG)
    .select('doc_id,data')
    .order('data->createdAt', { ascending: false, nullsFirst: false })
    .limit(1);
  if (error) throw error;
  const row = data?.[0] as Row | undefined;
  return { id: row?.doc_id ?? '', totalXP: row?.data.totalXP || 0 };
}

export async function getTotalXP(): Promise<number> {
  return (await latestEntry()).totalXP;
}

/** Entries created since `since` (ms), newest first. */
export async function xpEntriesSince(since: number): Promise<XPEntry[]> {
  const out: XPEntry[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa().from(XP_LOG).select('doc_id,data')
      .gte('data->createdAt', since)
      .order('data->createdAt', { ascending: false }).order('doc_id')
      .range(from, from + 999);
    if (error) throw error;
    out.push(...(data as Row[]).map((row) => row.data));
    if (data.length < 1000) return out;
  }
}

/** Everything booked for one achievement: new entries by `subject`, older ones by their key. */
async function entriesFor(subject: string, earlierKeys: string[]): Promise<XPEntry[]> {
  const table = () => supa().from(XP_LOG).select('doc_id,data');
  const [bySubject, byKey] = await Promise.all([
    table().eq('data->>subject', subject),
    table().in('data->>idempotencyKey', [subject, `${subject}:penalty`, ...earlierKeys]),
  ]);
  if (bySubject.error) throw bySubject.error;
  if (byKey.error) throw byKey.error;
  const rows = new Map([...(bySubject.data as Row[]), ...(byKey.data as Row[])].map((row) => [row.doc_id, row.data]));
  return [...rows.values()];
}

export type Settlement = {
  /** Names the achievement once, e.g. "2026-12-24:lesen". Its entries always add up to its state. */
  subject: string;
  /** Shown in the XP history, see xpLabel(). */
  source: string;
  active: boolean;
  amount: number;
  date: string;
  /** Keys that older entries for the same achievement were stored under. */
  earlierKeys?: string[];
};

export type XPChange = { source: string; xp: number; duplicate: boolean };

/** Bring the ledger in line with one achievement. Safe to repeat and to run in parallel. */
export async function settleXP(input: Settlement): Promise<XPChange> {
  // The running total lives on the newest entry, so two awards at once (the last
  // habit and the perfect day land together) would both build on the same total
  // and one would vanish. Each entry's id is derived from its predecessor: the
  // second writer hits the primary key, reads everything again and tries anew.
  // The predecessor must be read first — anything written after it is then caught.
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const latest = await latestEntry();
    const xp = xpDelta(await entriesFor(input.subject, input.earlierKeys ?? []), input.active, input.amount);
    const source = xp < 0 ? `${input.source}_missed` : input.source;
    if (!xp) return { source, xp: 0, duplicate: true };

    const totalXP = Math.max(0, latest.totalXP + xp);
    const entry: XPEntry = {
      date: input.date, habit: source, xpGained: xp, totalXP, level: levelForXP(totalXP),
      createdAt: Date.now(), subject: input.subject,
    };
    const docId = createHash('sha256').update(`after:${latest.id}`).digest('hex').slice(0, 20);
    const { error } = await supa().from(XP_LOG).insert({ doc_id: docId, data: entry });
    if (error?.code === UNIQUE_VIOLATION) continue;
    if (error) throw error;
    return { source, xp, duplicate: false };
  }
  throw new Error('xp_award_conflict');
}
