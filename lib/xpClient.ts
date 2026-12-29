'use client';
// One shared XP state for the desktop dock and the button in the mobile header.
import { useEffect, useSyncExternalStore } from 'react';

export type XPEntry = { date: string; habit: string; xpGained: number; totalXP: number; level: number; createdAt: number };
export type XPState = { totalXP: number; level: number; progressXP: number; neededXP: number; recent?: XPEntry[] };

let state: XPState | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function loadXP(): Promise<void> {
  loading ??= (async () => {
    try {
      const res = await fetch('/api/xp', { cache: 'no-store' });
      if (!res.ok) return;
      state = await res.json() as XPState;
      listeners.forEach((listener) => listener());
    } catch { /* the level is decoration; the next change loads it again */ }
  })().finally(() => { loading = null; });
  return loading;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useXP(): XPState | null {
  useEffect(() => { if (!state) void loadXP(); }, []);
  return useSyncExternalStore(subscribe, () => state, () => null);
}
