// Feature flags for the Finance tab. Each external integration is optional and
// stays inert until the relevant env vars are present so the page
// renders cleanly with zero keys configured.

// CoinGecko's demo tier needs no key, so manual crypto pricing is always on.
// An optional key lifts rate limits when present.
export const COINGECKO_KEY = process.env.COINGECKO_API_KEY || '';
export const COINGECKO_ENABLED = true;

export const METALS_DEV_KEY = process.env.METALS_DEV_API_KEY || '';
export const METALS_ENABLED = !!METALS_DEV_KEY;

// Reading broker files via the OpenAI API.
export const OPENAI_KEY = process.env.OPENAI_API_KEY || '';
export const AI_ENABLED = !!OPENAI_KEY;
export const AI_MODEL = process.env.OPENAI_MODEL || 'gpt-6.1-terra';

// Shared secret the business dashboard presents when writing the bridge doc.
export const BRIDGE_WRITE_TOKEN = process.env.BUSINESS_BRIDGE_TOKEN || '';
export const BRIDGE_WRITE_ENABLED = !!BRIDGE_WRITE_TOKEN;

// How long cached prices stay fresh before a refresh is attempted.
export const PRICE_TTL_MS = 20 * 60 * 1000; // 20 min
