// Ein lokaler Server, der im Testlauf Supabase und Notion ersetzt:
//   /rest/v1/*   leitet an das Test-PostgREST weiter
//   /notion/v1/* kleiner Nachbau der benutzten Notion-Endpunkte, nur im Speicher
//   /control     Ausfälle und Verzögerung schalten, Anfragen zählen
import { createServer } from 'node:http';
import { PORTS } from './config.mjs';
import { notionData } from './notion-data.mjs';

const state = { down: new Set(), delayMs: 0, log: [] };
let notion = notionData();

const readBody = async (req) => { const chunks = []; for await (const c of req) chunks.push(c); return Buffer.concat(chunks); };
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};
const plain = (text) => [{ type: 'text', text: { content: text }, plain_text: text }];
const withPlain = (rich = []) => rich.map((r) => ({ ...r, type: 'text', plain_text: r.plain_text ?? r.text?.content ?? '' }));

const REFLECT_PROPS = { Name: { type: 'title' }, Datum: { type: 'date' }, Typ: { type: 'select' }, Periode: { type: 'rich_text' } };

function reflectRow(e) {
  return { object: 'page', id: e.id, created_time: `${e.date}T18:00:00.000Z`, properties: {
    Name: { type: 'title', title: plain(e.title) }, Datum: { type: 'date', date: { start: e.date } },
    Typ: { type: 'select', select: { name: e.type } }, Periode: { type: 'rich_text', rich_text: [] },
  } };
}
function aboRow(s) {
  return { object: 'page', id: s.id, properties: {
    Service: { type: 'title', title: plain(s.service) }, Kosten: { type: 'number', number: s.amount },
    Intervall: { type: 'select', select: { name: s.interval } }, Status: { type: 'status', status: { name: s.status } },
    Kategorie: { type: 'select', select: { name: s.category } },
    'Verlängerung': { type: 'date', date: s.anchor ? { start: s.anchor } : null },
  } };
}
function matches(e, filter) {
  if (!filter) return true;
  if (filter.and) return filter.and.every((f) => matches(e, f));
  if (filter.property === 'Typ') return e.type === filter.select.equals;
  if (filter.date?.on_or_after) return e.date >= filter.date.on_or_after;
  if (filter.date?.on_or_before) return e.date <= filter.date.on_or_before;
  return true;
}
const blocksOf = (e) => e.blocks ??= e.text.split('\n\n').map((t, i) => {
  const type = t.startsWith('## ') ? 'heading_2' : t.startsWith('- ') ? 'bulleted_list_item' : 'paragraph';
  return { object: 'block', id: `${e.id}-b${i}`, type, [type]: { rich_text: plain(t.replace(/^(## |- )/, '')) } };
});
const addBlocks = (e, children = []) => {
  blocksOf(e).push(...children.map((b, i) => ({ ...b, id: `${e.id}-n${Date.now()}-${i}`, [b.type]: { rich_text: withPlain(b[b.type]?.rich_text) } })));
};

function handleNotion(method, path, body) {
  let m;
  if ((m = /^databases\/([^/]+)$/.exec(path)) && method === 'GET') return { object: 'database', id: m[1], properties: REFLECT_PROPS };
  if ((m = /^databases\/([^/]+)\/query$/.exec(path))) {
    const abo = m[1] === 'abo-db';
    const all = abo ? notion.subscriptions
      : notion.reflections.filter((e) => matches(e, body.filter)).sort((a, b) => b.date.localeCompare(a.date));
    const from = Number(body.start_cursor) || 0;
    const size = body.page_size || 100;
    const more = from + size < all.length;
    return { object: 'list', results: all.slice(from, from + size).map(abo ? aboRow : reflectRow), has_more: more, next_cursor: more ? String(from + size) : null };
  }
  if ((m = /^blocks\/([^/]+)\/children$/.exec(path))) {
    const entry = notion.reflections.find((e) => e.id === m[1]);
    if (!entry) return null;
    if (method === 'PATCH') addBlocks(entry, body.children);
    return { object: 'list', results: blocksOf(entry), has_more: false, next_cursor: null };
  }
  if ((m = /^blocks\/([^/]+)$/.exec(path)) && method === 'PATCH') {
    const entry = notion.reflections.find((e) => m[1].startsWith(`${e.id}-`));
    if (entry && body.archived) entry.blocks = blocksOf(entry).filter((b) => b.id !== m[1]);
    return { object: 'block', id: m[1] };
  }
  if (path === 'pages' && method === 'POST') {
    const p = body.properties;
    const entry = { id: `reflect-${Date.now()}`, date: p.Datum.date.start, title: p.Name.title[0].text.content, type: p.Typ?.select?.name ?? 'Woche', text: '', blocks: [] };
    addBlocks(entry, body.children);
    notion.reflections.push(entry);
    return reflectRow(entry);
  }
  if ((m = /^pages\/([^/]+)$/.exec(path)) && method === 'PATCH') {
    const entry = notion.reflections.find((e) => e.id === m[1]);
    if (!entry) return null;
    if (body.properties?.Name) entry.title = body.properties.Name.title[0].text.content;
    return reflectRow(entry);
  }
  return null;
}

export function startStub() {
  const server = createServer(async (req, res) => {
    try {
      const body = await readBody(req);
      if (req.url === '/control') {
        if (req.method === 'POST') {
          const next = JSON.parse(body.toString() || '{}');
          if (next.down) state.down = new Set(next.down);
          if (next.delayMs != null) state.delayMs = next.delayMs;
          if (next.resetLog) state.log = [];
          if (next.resetNotion) notion = notionData();
        }
        return send(res, 200, { down: [...state.down], delayMs: state.delayMs, count: state.log.length, log: state.log });
      }
      const target = req.url.startsWith('/notion/') ? 'notion' : 'supabase';
      state.log.push(`${req.method} ${decodeURIComponent(req.url)}`.slice(0, 300));
      if (state.log.length > 5000) state.log.shift();
      if (state.delayMs) await new Promise((r) => setTimeout(r, state.delayMs));
      if (state.down.has(target)) return send(res, 503, { object: 'error', status: 503, code: 'service_unavailable', message: `${target} ist im Test abgeschaltet` });
      if (target === 'notion') {
        const path = req.url.replace(/^\/notion\/v1\//, '').split('?')[0];
        const out = handleNotion(req.method, path, body.length ? JSON.parse(body.toString()) : {});
        return out ? send(res, 200, out) : send(res, 404, { object: 'error', status: 404, code: 'object_not_found', message: 'not found' });
      }
      if (!req.url.startsWith('/rest/v1/')) return send(res, 404, { message: 'not found' });
      const headers = { ...req.headers };
      for (const h of ['host', 'connection', 'content-length', 'accept-encoding', 'transfer-encoding']) delete headers[h];
      const upstream = await fetch(`http://127.0.0.1:${PORTS.rest}${req.url.slice('/rest/v1'.length)}`, {
        method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
      });
      const out = Buffer.from(await upstream.arrayBuffer());
      const pass = Object.fromEntries([...upstream.headers].filter(([k]) => ['content-type', 'content-range', 'location', 'preference-applied'].includes(k)));
      res.writeHead(upstream.status, pass);
      res.end(out);
    } catch (error) {
      if (!res.headersSent) send(res, 502, { message: String(error?.message || error) });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORTS.stub, '127.0.0.1', () => resolve(server));
  });
}
