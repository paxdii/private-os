// XP / Level — the gamification layer on top of habits, goals and reflections.
import { levelForXP, xpForNextLevel, type XPEntry } from '@/lib/db';
import { xpLabel } from '@/lib/xp';
import { getTotalXP, xpEntriesSince } from '@/lib/xpStore';
import type { Warnings } from '../envelope';
import { compact, de, ratioPct, sentences } from '../format';

export async function buildXP(warn: Warnings, opts: { days?: number } = {}) {
  const days = opts.days ?? 7;
  const [totalXP, recent] = await Promise.all([
    warn.guard<number | null>('xp.total', () => getTotalXP(), null),
    warn.guard<XPEntry[]>('xp.log', () => xpEntriesSince(Date.now() - days * 86_400_000), []),
  ]);
  if (totalXP == null) return { available: false, status: 'unavailable', summary: 'Der XP-Stand konnte nicht gelesen werden.' };

  const level = levelForXP(totalXP);
  const nextLevelXP = xpForNextLevel(level);
  const currentLevelXP = level === 0 ? 0 : xpForNextLevel(level - 1);
  const gained = recent.reduce((n, e) => n + Math.max(0, e.xpGained || 0), 0);
  const reversed = recent.reduce((n, e) => n + Math.min(0, e.xpGained || 0), 0);
  const progress = ratioPct(totalXP - currentLevelXP, nextLevelXP - currentLevelXP);

  return compact({
    available: true,
    status: 'ok',
    level,
    total_xp: totalXP,
    xp_into_level: totalXP - currentLevelXP,
    xp_needed_for_level: nextLevelXP - currentLevelXP,
    xp_to_next_level: Math.max(0, nextLevelXP - totalXP),
    level_progress_pct: progress,
    period: {
      days,
      gained_xp: gained,
      // Only corrections: XP is never deducted for something left undone.
      reversed_xp: reversed,
      lost_xp: reversed,
      net_xp: gained + reversed,
      events: recent.length,
    },
    recent_events: recent.slice(0, 20).map((e) => compact({ date: e.date, source: xpLabel(e.habit), xp: e.xpGained })),
    summary: sentences(
      `Level ${level} mit ${de(totalXP, 0)} XP, noch ${de(Math.max(0, nextLevelXP - totalXP), 0)} XP bis Level ${level + 1} (${de(progress ?? 0, 0)} % geschafft).`,
      recent.length
        ? `In den letzten ${days} Tagen ${de(gained, 0)} XP gesammelt${reversed ? `, ${de(-reversed, 0)} XP durch Korrekturen zurückgenommen` : ''}.`
        : `In den letzten ${days} Tagen kamen keine XP dazu.`,
    ),
  });
}
