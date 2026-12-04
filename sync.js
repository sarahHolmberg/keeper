// SyncEngine: local-first sync. Every local change goes into an outbox and is pushed when online.
// Pull + merge happens on app open, on regaining focus, when the network comes back, and every
// 60 seconds while the app is visible. Merge rule: for each id, the higher updatedAt wins.
// `remote` is anything with pull(since) and push({categories, tasks}): MockRemoteStore now,
// RemoteStore (Netlify) in Phase 2.

export class SyncEngine {
  constructor({ remote, meta, getRecord, onPull, onStatus = () => {} }) {
    Object.assign(this, { remote, meta, getRecord, onPull, onStatus });
    this.outbox = new Set(); // "c:<id>" or "t:<id>"
    this.since = 0;
    this.fails = 0;
    this.busy = null;
    this.timer = 0;
  }

  async start() {
    const [outbox, since] = await Promise.all([this.meta.getMeta('outbox'), this.meta.getMeta('since')]);
    for (const k of outbox || []) this.outbox.add(k);
    this.since = since || 0;
    const soon = () => this.schedule(0);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && soon());
    addEventListener('focus', soon);
    addEventListener('online', soon);
    setInterval(() => document.visibilityState === 'visible' && this.run(), 60000);
    return this.run();
  }

  mark(kind, id) {
    this.outbox.add(kind + ':' + id);
    this.saveOutbox();
    this.schedule(800);
  }

  saveOutbox() { this.meta.setMeta('outbox', [...this.outbox]).catch(() => {}); }

  schedule(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), ms); }

  status(extra) { this.onStatus({ pending: this.outbox.size, ...extra }); }

  run() {
    if (this.busy) { this.again = true; return this.busy; }
    if (!navigator.onLine) { this.status({ offline: true }); return Promise.resolve(); }
    this.busy = (async () => {
      try {
        do { this.again = false; await this.push(); await this.pull(); } while (this.again);
        this.fails = 0;
        this.status({ ok: true, last: Date.now() });
      } catch (e) {
        this.fails++;
        this.status({ ok: false, error: e.message });
        this.schedule(Math.min(60000, 1000 * 2 ** this.fails)); // back off: 2s, 4s, 8s ... 60s
      } finally {
        this.busy = null;
      }
    })();
    return this.busy;
  }

  async push() {
    if (!this.outbox.size) return;
    const body = { categories: [], tasks: [] };
    const sent = new Map();
    for (const k of this.outbox) {
      const r = this.getRecord(k[0], k.slice(2));
      if (!r) { this.outbox.delete(k); continue; }
      (k[0] === 'c' ? body.categories : body.tasks).push({ ...r });
      sent.set(k, r.updatedAt);
    }
    if (sent.size) await this.remote.push(body);
    // Only clear what didn't change again while the request was in flight.
    for (const [k, u] of sent) if (this.getRecord(k[0], k.slice(2))?.updatedAt === u) this.outbox.delete(k);
    this.saveOutbox();
  }

  async pull() {
    const res = await this.remote.pull(this.since);
    this.onPull(res);
    this.since = res.serverTime;
    await this.meta.setMeta('since', this.since);
  }
}
