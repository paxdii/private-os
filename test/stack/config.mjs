// Isolierte Testumgebung: eigene Datenbank, erfundene Daten, keine echten Keys.
// Alle Werte hier sind reine Testwerte und nur auf diesem Rechner gültig.
import { createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

export const DOCKER = {
  network: 'private-os-test',
  db: 'private-os-test-db',
  rest: 'private-os-test-rest',
  dbImage: process.env.TEST_POSTGRES_IMAGE || 'postgres:17-alpine',
  restImage: process.env.TEST_POSTGREST_IMAGE || 'public.ecr.aws/supabase/postgrest:v16.8',
};
export const PORTS = { rest: 55330, stub: 55331, app: Number(process.env.TEST_APP_PORT) || 3100 };
export const STUB_URL = `http://127.0.0.1:${PORTS.stub}`;
export const APP_URL = `http://localhost:${PORTS.app}`;

export const PIN = '135790';
export const TOKENS = {
  full: 'test-only-agent-token-full-0123456789abcdef',
  second: 'test-only-agent-token-second-0123456789abcd',
  read: 'test-only-agent-token-read-0123456789abcdef',
};
const JWT_SECRET = 'test-only-jwt-secret-with-at-least-32-characters';
export { JWT_SECRET };

const b64 = (value) => Buffer.from(value).toString('base64url');
export function serviceJwt() {
  const body = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify({ role: 'service_role', iss: 'test' }))}`;
  return `${body}.${createHmac('sha256', JWT_SECRET).update(body).digest('base64url')}`;
}

/**
 * Umgebung für die App im Testlauf. Next.js lädt .env.local auch hier, gibt aber
 * bereits gesetzten Variablen den Vorrang. Darum wird jeder Name aus .env.local
 * zuerst geleert: So kann kein echter Key in den Testlauf geraten.
 */
export function appEnv() {
  const env = { ...process.env };
  for (const file of ['.env', '.env.local', '.env.development', '.env.development.local', '.env.production', '.env.production.local']) {
    if (!existsSync(file)) continue;
    for (const match of readFileSync(file, 'utf8').matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/gm)) env[match[1]] = '';
  }
  return {
    ...env,
    SUPABASE_URL: STUB_URL,
    SUPABASE_SECRET_KEY: serviceJwt(),
    SUPABASE_SERVICE_ROLE_KEY: '',
    DASHBOARD_PIN: PIN,
    NEXT_PUBLIC_PIN_LENGTH: String(PIN.length),
    SESSION_SECRET: 'test-only-session-secret-0123456789',
    MCP_OAUTH_SECRET: 'test-only-oauth-secret-0123456789abcdef',
    CRON_SECRET: 'test-only-cron-secret',
    AGENT_API_TOKEN: TOKENS.full,
    AGENT_API_GROK_TOKEN: TOKENS.second,
    AGENT_API_READ_TOKEN: TOKENS.read,
    AGENT_API_WRITE_ENABLED: 'true',
    NOTION_TOKEN: 'test-only-notion-token',
    NOTION_API_KEY: '',
    NOTION_API_URL: `${STUB_URL}/notion`,
    NOTION_REFLECT_DB_ID: 'reflect-db',
    NOTION_ABO_DB_ID: 'abo-db',
  };
}
