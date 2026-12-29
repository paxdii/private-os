import { NextResponse } from 'next/server';
import { levelForXP, xpForNextLevel } from '@/lib/db';
import { getTotalXP, xpEntriesSince } from '@/lib/xpStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Read only. XP is booked where the achievement is saved, see lib/xpStore.ts.
export async function GET() {
  const [totalXP, recent] = await Promise.all([getTotalXP(), xpEntriesSince(Date.now() - 7 * 86_400_000)]);
  const level = levelForXP(totalXP);
  const nextLevelXP = xpForNextLevel(level);
  const currentLevelXP = level === 0 ? 0 : xpForNextLevel(level - 1);
  const plusXP = recent.reduce((sum, entry) => sum + Math.max(0, entry.xpGained || 0), 0);
  const minusXP = recent.reduce((sum, entry) => sum + Math.min(0, entry.xpGained || 0), 0);

  return NextResponse.json({
    totalXP,
    level,
    nextLevelXP,
    progressXP: totalXP - currentLevelXP,
    neededXP: nextLevelXP - currentLevelXP,
    recent,
    summary7d: {
      plusXP,
      minusXP,
      netXP: plusXP + minusXP,
    },
  });
}
