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

  // A server clock that always moves forward, so `since` never misses a record.
  tick(db) { return (db.clock = Math.max(Date.now(), db.clock + 1)); }

  async request(fn) {
    await sleep(150 + Math.random() * 250);
    const roll = Math.random();
    if (roll < 0.025) fail(); // request lost
    const out = fn();
    if (roll < 0.05) fail(); // reply lost (the server did save)
    return out;
  }

  // GET /api/sync?since=<ts>: records the server received after `since`.
  pull(since = 0) {
    return this.request(() => {
      const db = this.read();
      const pick = map => Object.values(map).filter(r => r._s > since).map(({ _s, ...r }) => r);
      const serverTime = this.tick(db);
      this.write(db);
      return { categories: pick(db.categories), tasks: pick(db.tasks), serverTime };
    });
  }

  // POST /api/sync: merge with the newest-updatedAt-wins rule.
  push({ categories = [], tasks = [] }) {
    const body = JSON.parse(JSON.stringify({ categories, tasks }));
    return this.request(() => {
      const db = this.read();
      const now = this.tick(db);
      for (const [kind, list] of [['categories', body.categories], ['tasks', body.tasks]]) {
        for (const r of list) {
          const cur = db[kind][r.id];
          if (!cur || r.updatedAt > cur.updatedAt) db[kind][r.id] = { ...r, _s: now };
        }
      }
      this.write(db);
      return { serverTime: now };
    });
  }
}
