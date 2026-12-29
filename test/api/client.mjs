// Kleine Hilfen für die API- und MCP-Tests gegen die Testumgebung.
import assert from 'node:assert/strict';
import { APP_URL, PIN, STUB_URL, TOKENS } from '../stack/config.mjs';

let cookie = '';
export async function login() {
  if (cookie) return cookie;
  const res = await fetch(`${APP_URL}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin: PIN }) });
  assert.equal(res.status, 200, 'Test-Login');
  cookie = res.headers.get('set-cookie').split(';')[0];
  return cookie;
}
/** Wie der Browser: mit Sitzungs-Cookie. */
export async function ui(path, { method = 'GET', body, auth = true } = {}) {
  const res = await fetch(`${APP_URL}${path}`, {
    method, redirect: 'manual',
    headers: { ...(auth ? { cookie: await login() } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* HTML oder leer */ }
  return { status: res.status, json, text, headers: res.headers };
}
// Das Limit gilt pro Token, deshalb wechseln sich zwei Schreib-Tokens ab.
let turn = 0;
export async function agent(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(`${APP_URL}/api/agent/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${token ?? [TOKENS.full, TOKENS.second][turn++ % 2]}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json() };
}
let id = 0;
export async function rpc(method, params, token = [TOKENS.full, TOKENS.second][turn++ % 2]) {
  const res = await fetch(`${APP_URL}/api/mcp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(`${json.error.code} ${json.error.message}`);
  return json.result;
}
/** Ein MCP-Werkzeug aufrufen. Liefert { isError, data }. */
export async function tool(name, args = {}, token) {
  const result = await rpc('tools/call', { name, arguments: args }, token);
  const text = result.content?.[0]?.text ?? '';
  let data = null;
  try { data = JSON.parse(text); } catch { /* reiner Text */ }
  return { isError: !!result.isError, data, text, structured: result.structuredContent };
}
export async function control(body) {
  const res = await fetch(`${STUB_URL}/control`, body ? { method: 'POST', body: JSON.stringify(body) } : {});
  return res.json();
}
