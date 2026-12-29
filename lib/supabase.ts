// Server-side Supabase client for the self-hosted instance.
//
// All private-dashboard data lives in the `private` Postgres schema (one table
// per former Firestore collection, shape: `doc_id text pk, data jsonb`). We talk
// to it through PostgREST over HTTPS — the only port exposed by the VPS — using
// the service/secret key, so RLS is bypassed and this must NEVER run client-side.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Generic params are loosened because the client targets the non-default
// `private` schema (createClient would otherwise infer the `public` default).
let client: SupabaseClient<any, any, any> | null = null;

export function supa(): SupabaseClient<any, any, any> {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  // Prefer the modern secret key; fall back to the legacy service_role JWT.
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Supabase env vars missing (SUPABASE_URL / SUPABASE_SECRET_KEY)');
  }
  client = createClient(url, key, {
    // A server that accepts the connection but never answers must not block a page.
    db: { schema: 'private', timeout: 15_000 },
    auth: { persistSession: false, autoRefreshToken: false },
    // Next.js patches global fetch and caches GET requests in its Data Cache —
    // even inside `dynamic = 'force-dynamic'` route handlers. supabase-js reads
    // are GETs to PostgREST, so without this a stale snapshot can be served
    // indefinitely (e.g. the Health page's days=180 query returning week-old
    // WHOOP data). Force every PostgREST call to bypass the cache; this data is
    // tiny and always wants to be fresh.
    global: {
      fetch: fetchOnceMore,
    },
  });
  // The library waits 1 + 2 + 4 seconds before it reports a failed read, and one
  // answer often needs several reads in a row: with the database down the daily
  // brief took 21 seconds to say so. fetchOnceMore covers the short hiccup instead.
  (client as unknown as { rest: { retry?: boolean } }).rest.retry = false;
  return client;
}

/** Reads get a second try after a moment, writes never do. */
async function fetchOnceMore(input: any, init?: any): Promise<Response> {
  const attempt = () => fetch(input, { ...init, cache: 'no-store' });
  if ((init?.method ?? 'GET') !== 'GET') return attempt();
  try {
    const res = await attempt();
    if (res.status !== 503 && res.status !== 520) return res;
  } catch (error) {
    if (init?.signal?.aborted) throw error;
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  return attempt();
}
