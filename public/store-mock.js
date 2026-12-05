// MockRemoteStore: pretends to be the Phase 2 server (GET/POST /api/sync) so sync can be
// built and tested before Netlify exists. Turn on with ?mock=1.
// Data lives in one localStorage key, shared by every tab of this browser. Use ?mock=1&device=A
// and ?mock=1&device=B in two tabs to get two "devices" with separate local data.
// Adds 150-400 ms of latency and fails about 5% of requests (sometimes after saving, like a lost reply).

const KEY = 'keeper-mock-server';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = () => { throw new Error('Mock network failure'); };

export class MockRemoteStore {
  read() {
    try { return JSON.parse(localStorage.getItem(KEY)) || { clock: 0, categories: {}, tasks: {} }; }
    catch { return { clock: 0, categories: {}, tasks: {} }; }
  }

  write(db) { localStorage.setItem(KEY, JSON.stringify(db)); }

  async request(fn) {
    await sleep(150 + Math.random() * 250);
    const roll = Math.random();
    if (roll < 0.025) fail(); // request lost
    const out = fn();
    if (roll < 0.05) fail(); // reply lost (the server did save)
    return out;
  }

  changes(db, since) {
    const pick = map => Object.values(map).filter(r => r._s > since).map(({ _s, ...r }) => r);
    return { categories: pick(db.categories), tasks: pick(db.tasks) };
  }

  // GET /api/sync?since=<ts>: records the server received after `since`.
  pull(since = 0) {
    return this.request(() => {
      const db = this.read();
      return { ...this.changes(db, since), serverTime: db.clock };
    });
  }

  // POST /api/sync: merge with the newest-updatedAt-wins rule; also returns changes after `since`.
  push({ categories = [], tasks = [] }, since) {
    const body = JSON.parse(JSON.stringify({ categories, tasks }));
    return this.request(() => {
      const db = this.read();
      const now = Math.max(Date.now(), db.clock + 1);
      let changed = false;
      for (const [kind, list] of [['categories', body.categories], ['tasks', body.tasks]]) {
        for (const r of list) {
          const cur = db[kind][r.id];
          if (!cur || r.updatedAt > cur.updatedAt) { db[kind][r.id] = { ...r, _s: now }; changed = true; }
        }
      }
      if (changed) { db.clock = now; this.write(db); }
      return { ...(since != null ? this.changes(db, since) : {}), serverTime: db.clock };
    });
  }
}
