// Keeper sync API (Netlify Function + Netlify Blobs). Single user.
//   GET  /api/sync?since=<ts>  -> records the server received after `since`, plus serverTime
//   POST /api/sync             -> body { categories: [], tasks: [], since? }; merges each record with the
//                                 newest-updatedAt-wins rule; returns serverTime (and, when `since` is sent,
//                                 the records changed after it, so the app doesn't need a second request)
// Auth: header "Authorization: Bearer <KEEPER_TOKEN>". KEEPER_TOKEN is set in Netlify's environment variables.
// Short links: a task with a `code` (from a Link list) is also saved as its own tiny blob `link/<code>`,
// so /s/<code> (go.mjs) needs one small read. Written only when such a task changes.
// Storage: the whole state is one JSON blob. Each record keeps `_s`, the server clock when it was saved,
// so `since` never misses an edit made offline with an older updatedAt.
import { getStore } from '@netlify/blobs';
import { createHash, timingSafeEqual } from 'node:crypto';

const KEY = 'state';
const MAX_BODY = 2_000_000;
const empty = () => ({ clock: 0, categories: {}, tasks: {} });

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

const env = name => globalThis.Netlify?.env.get(name) ?? process.env[name];
const digest = s => createHash('sha256').update(String(s)).digest();
function authorized(req) {
  const secret = env('KEEPER_TOKEN');
  const m = (req.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/);
  return Boolean(secret && m && timingSafeEqual(digest(m[1].trim()), digest(secret)));
}

const str = (v, max) => typeof v === 'string' && v.length <= max;
const num = v => typeof v === 'number' && Number.isFinite(v);
const okCat = c => c && str(c.id, 100) && str(c.name, 200) && num(c.order) && num(c.take) && num(c.updatedAt);
const okTask = t => t && str(t.id, 100) && str(t.categoryId, 100) && str(t.text, 20000) && num(t.createdAt) && num(t.updatedAt);

const okCode = c => typeof c === 'string' && /^[a-z0-9-]{1,30}$/.test(c);
const okUrl = u => typeof u === 'string' && /^https?:\/\/\S+$/i.test(u.trim());

function changesSince(db, since) {
  const pick = map => Object.values(map).filter(r => r._s > since).map(({ _s, ...r }) => r);
  return { categories: pick(db.categories), tasks: pick(db.tasks) };
}

export default async req => {
  if (!authorized(req)) return json({ error: 'unauthorized' }, 401);
  const store = getStore({ name: 'keeper', consistency: 'strong' });

  if (req.method === 'GET') {
    const since = Number(new URL(req.url).searchParams.get('since')) || 0;
    const db = (await store.get(KEY, { type: 'json' })) || empty();
    return json({ ...changesSince(db, since), serverTime: db.clock });
  }

  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: 'too large' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'bad json' }, 400); }
  const incoming = [
    ['categories', Array.isArray(body.categories) ? body.categories.filter(okCat) : []],
    ['tasks', Array.isArray(body.tasks) ? body.tasks.filter(okTask) : []],
  ];

  // Read, merge, and write only if nobody else wrote in between (two devices at once); otherwise retry.
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, Math.random() * 40 * attempt)); // spread out retries
    const cur = await store.getWithMetadata(KEY, { type: 'json' });
    const db = cur?.data || empty();
    const stamp = Math.max(Date.now(), db.clock + 1);
    let changed = false;
    const links = [];
    for (const [kind, list] of incoming) {
      for (const r of list) {
        const old = db[kind][r.id];
        if (!old || r.updatedAt > old.updatedAt) {
          db[kind][r.id] = { ...r, _s: stamp };
          changed = true;
          if (kind === 'tasks' && okCode(r.code)) links.push(r);
        }
      }
    }
    if (changed) {
      db.clock = stamp;
      const res = await store.setJSON(KEY, db, cur ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
      if (!res.modified) continue;
      await Promise.all(links.map(t => t.deleted || !okUrl(t.text)
        ? store.delete('link/' + t.code)
        : store.setJSON('link/' + t.code, { url: t.text.trim() }))).catch(() => {});
    }
    const since = Number(body.since);
    return json({ ...(body.since != null && Number.isFinite(since) ? changesSince(db, since) : {}), serverTime: db.clock });
  }
  return json({ error: 'busy, try again' }, 503);
};
