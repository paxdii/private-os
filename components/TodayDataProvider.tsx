'use client';
// Shared "today" data fetched once and reused across pages.
//
// WHOOP-today shows up on multiple screens; without this each page would refetch
// it on mount. Mounted in the root layout, this provider keeps the
// data warm in the SWR cache across navigation, so revisiting a page is instant.
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useCachedFetch } from '@/lib/fetchCache';

export type WhoopToday = {
  date?: string;
  bodyWeightKg?: number;
  recovery?: number;
  strain?: number;
  sleepHours?: number;
  sleepPerformance?: number;
  hrv?: number;
  rhr?: number;
} | null;

type TodayData = {
  whoopToday: WhoopToday;
  whoopLoading: boolean;
  refresh: () => void;
};

const TodayContext = createContext<TodayData | null>(null);

export function TodayDataProvider({ children }: { children: ReactNode }) {
  const whoop = useCachedFetch<{ day: WhoopToday }>('/api/whoop/daily?today=1', 5 * 60_000);
  const refreshWhoop = whoop.refresh;

  // Stay fresh after mutations elsewhere (WHOOP sync) — mirrors the
  // existing `xp:changed` event pattern. The cache is already busted by the emitter,
  // so these refreshes hit the network only when data actually changed.
  useEffect(() => {
    const onWhoop = () => void refreshWhoop();
    window.addEventListener('whoop:changed', onWhoop);
    return () => {
      window.removeEventListener('whoop:changed', onWhoop);
    };
  }, [refreshWhoop]);

  const value: TodayData = {
    whoopToday: whoop.data?.day ?? null,
    whoopLoading: whoop.loading,
    refresh: () => {
      void refreshWhoop();
    },
  };

  return <TodayContext.Provider value={value}>{children}</TodayContext.Provider>;
}

export function useTodayData(): TodayData {
  const ctx = useContext(TodayContext);
  if (!ctx) throw new Error('useTodayData must be used within TodayDataProvider');
  return ctx;
}
