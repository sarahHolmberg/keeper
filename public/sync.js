// SyncEngine: local-first sync. Every local change goes into an outbox and is sent when online.
// To keep server requests (and Netlify credits) low, there is no timed polling:
//  - changes are sent a couple of seconds after you stop editing, and right away when the app is closed or hidden;
//  - sending also brings back everything that changed elsewhere, in the same request;
//  - the app fetches on open, when you come back to it (focus), and when the network returns.
// Merge rule: for each id, the higher updatedAt wins.
// `remote` is anything with pull(since) and push(body, since): MockRemoteStore or RemoteStore (Netlify).

const QUIET_MS = 2000; // wait this long after the last edit before sending
const FRESH_MS = 2000; // coming back within 2s of a sync (e.g. focus + visibility firing together) does not fetch again

export class SyncEngine {
  constructor({ remote, meta, getRecord, allKeys, onPull, onStatus = () => {} }) {
    Object.assign(this, { remote, meta, getRecord, allKeys, onPull, onStatus });
    this.outbox = new Set(); // "c:<id>" or "t:<id>"
    this.since = 0;
    this.fails = 0;
    this.last = 0;
    this.busy = null;
    this.timer = 0;
    this.stopped = false;
  }

  async start() {
    const [outbox, since] = await Promise.all([this.meta.getMeta('outbox'), this.meta.getMeta('since')]);
    for (const k of outbox || []) this.outbox.add(k);
    this.since = since || 0;
    // First sync from this device: send everything it has.
    if (!this.since) for (const k of this.allKeys()) this.outbox.add(k);
    const back = () => { if (Date.now() - this.last > FRESH_MS) this.schedule(0); };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') back();
      else if (this.outbox.size) this.run(); // leaving the app: send now
    });
    addEventListener('focus', back);
    addEventListener('online', () => this.schedule(0));
    addEventListener('pagehide', () => { if (this.outbox.size) this.run(); });
    return this.run();
  }

  mark(kind, id) {
    this.outbox.add(kind + ':' + id);
    this.saveOutbox();
    this.schedule(QUIET_MS);
  }

  // Saved once per batch of changes (e.g. an imported list), not once per task.
  saveOutbox() {
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => this.meta.setMeta('outbox', [...this.outbox]).catch(() => {}), 0);
  }

  schedule(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), ms); }

  status(extra) { this.onStatus({ pending: this.outbox.size, ...extra }); }

  run() {
    if (this.stopped) return Promise.resolve();
    if (this.busy) { this.again = true; return this.busy; }
    clearTimeout(this.timer);
    if (!navigator.onLine) { this.status({ offline: true }); return Promise.resolve(); }
    this.busy = (async () => {
      try {
        do { this.again = false; await this.exchange(); } while (this.again && this.outbox.size);
        this.fails = 0;
        this.last = Date.now();
        this.status({ ok: true, last: this.last });
      } catch (e) {
        if (e.auth) { this.stopped = true; this.status({ auth: true }); return; }
        this.fails++;
        this.status({ ok: false, error: e.message });
        this.schedule(Math.min(300000, 2000 * 2 ** this.fails)); // back off: 4s, 8s, 16s ... 5 min
      } finally {
        this.busy = null;
      }
    })();
    return this.busy;
  }

  // One request: send the outbox (and get changes back), or just fetch changes.
  async exchange() {
    const body = { categories: [], tasks: [] };
    const sent = new Map();
    for (const k of this.outbox) {
      const r = this.getRecord(k[0], k.slice(2));
      if (!r) { this.outbox.delete(k); continue; }
      (k[0] === 'c' ? body.categories : body.tasks).push({ ...r });
      sent.set(k, r.updatedAt);
    }
    const res = sent.size ? await this.remote.push(body, this.since) : await this.remote.pull(this.since);
    // Only clear what didn't change again while the request was in flight.
    for (const [k, u] of sent) if (this.getRecord(k[0], k.slice(2))?.updatedAt === u) this.outbox.delete(k);
    if (sent.size) this.saveOutbox();
    if (res.categories || res.tasks) {
      this.onPull(res);
      this.since = res.serverTime;
      await this.meta.setMeta('since', this.since);
    }
  }

  // "Remove sync code": forget the server position so the next sync sends everything again.
  async reset() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.meta.setMeta('since', 0);
  }
}
