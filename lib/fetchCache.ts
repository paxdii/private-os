'use client';
// Lightweight client-side data cache with stale-while-revalidate.
//
// - Module-level Map: survives client-side navigation, resets on hard reload.
//   Nothing is persisted to disk/localStorage, so the browser footprint stays tiny.
// - peekCache(): synchronous read of the last known value (ignores TTL) so a page
//   can paint instantly on re-navigation instead of flashing an empty state.
// - useCachedFetch(): SWR hook — paints cached data immediately, then revalidates
//   in the background and swaps in fresh values when the network resolves.
// - In-flight de-duplication: concurrent requests for the same URL share one fetch.
//   After a write (bustCache / refresh) nobody joins a request that started before
//   it, and an older answer never replaces a newer one.
// - Bounded size (LRU-ish) so the Map can't grow without limit.
import { useCallback, useEffect, useState } from 'react';

type Entry = { data: unknown; at: number; seq: number };

const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
const MAX_ENTRIES = 60;
let sequence = 0;
// Requests numbered up to here started before the last write to that prefix.
const busted: { prefix: string; seq: number }[] = [];
const outdated = (url: string, seq: number) => busted.some((b) => seq <= b.seq && url.startsWith(b.prefix));

function setEntry(url: string, data: unknown, seq: number) {
  if (outdated(url, seq) || (store.get(url)?.seq ?? 0) > seq) return;
  store.delete(url); // re-insert to move to the end (most-recently-used)
  store.set(url, { data, at: Date.now(), seq });
  if (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
}

/** Synchronous read of the last cached value (ignores TTL). Undefined if never fetched. */
export function peekCache<T>(url: string): T | undefined {
  return store.get(url)?.data as T | undefined;
}

async function doFetch<T>(url: string, force = false): Promise<T> {
  const existing = inflight.get(url);
  if (existing && !force) return existing as Promise<T>;
  const seq = ++sequence;
  const promise = (async () => {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) {
      const text = await r.text().catch(() => '');
      throw Object.assign(new Error(`HTTP ${r.status}: ${text.slice(0, 120)}`), { status: r.status });
    }
    const data = (await r.json()) as T;
    setEntry(url, data, seq);
    return data;
  })();
  inflight.set(url, promise);
  try {
    return (await promise) as T;
  } finally {
    if (inflight.get(url) === promise) inflight.delete(url);
  }
}

/** Returns cached data if still within ttl, otherwise fetches (de-duped). */
export async function fetchCached<T>(url: string, ttl = 60_000): Promise<T> {
  const hit = store.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.data as T;
  return doFetch<T>(url);
}

// Call before a reload that follows a mutation to get fresh data.
export function bustCache(urlPrefix: string) {
  for (const k of [...store.keys()]) if (k.startsWith(urlPrefix)) store.delete(k);
  for (const k of [...inflight.keys()]) if (k.startsWith(urlPrefix)) inflight.delete(k);
  const known = busted.find((b) => b.prefix === urlPrefix);
  if (known) known.seq = sequence;
  else busted.push({ prefix: urlPrefix, seq: sequence });
}

type CachedFetchResult<T> = {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
  /** Force a fresh fetch, bypassing the TTL. */
  refresh: () => Promise<void>;
};

/**
 * Stale-while-revalidate fetch hook.
 * Paints the cached value immediately (no empty flash on re-navigation), then
 * revalidates in the background. Pass `null` as url to disable.
 */
export function useCachedFetch<T>(url: string | null, ttl = 60_000): CachedFetchResult<T> {
  // The answer is kept together with its URL: after switching to another day the
  // previous day's data must never be shown under the new one.
  const [result, setResult] = useState<{ url: string; data?: T; error: Error | null } | null>(null);

  const revalidate = useCallback(
    async (force: boolean) => {
      if (!url) return;
      try {
        const data = force ? await doFetch<T>(url, true) : await fetchCached<T>(url, ttl);
        // A slower, older answer must not undo a newer one that is already cached.
        setResult({ url, data: peekCache<T>(url) ?? data, error: null });
      } catch (e) {
        setResult((prev) => ({ url, data: prev?.url === url ? prev.data : peekCache<T>(url), error: e as Error }));
      }
    },
    [url, ttl],
  );

  useEffect(() => { void revalidate(false); }, [revalidate]);
  const refresh = useCallback(() => revalidate(true), [revalidate]);

  const own = url && result?.url === url ? result : null;
  const data = own ? own.data : url ? peekCache<T>(url) : undefined;
  return { data, loading: !!url && data === undefined && !own?.error, error: own?.error ?? null, refresh };
}
