'use client';
import { Ring } from './Ring';

function colorForScore(score?: number): string {
  if (score == null) return '#2a272b';
  if (score >= 67) return '#7ba888';
  if (score >= 34) return '#e8a33d';
  return '#c97b5a';
}

/** Recovery as a ring in WHOOP's three zones: from 67 %, from 34 %, below. */
export function RecoveryRing({ recovery, size = 160 }: { recovery?: number; size?: number }) {
  return (
    <Ring
      value={(recovery ?? 0) / 100} size={size} stroke={10} color={colorForScore(recovery)} sublabel="Erholung"
      label={recovery == null ? '–' : `${Math.round(recovery)} %`}
    />
  );
}
