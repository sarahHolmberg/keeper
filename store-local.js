// LocalStore: the on-device source of truth, in IndexedDB (tiny hand-written wrapper).
// Object stores: categories, tasks (keyed by id) and meta (key/value).

const done = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export class LocalStore {
  constructor(name = 'keeper') { this.name = name; this.db = null; }

  open() {
    return (this.db ||= new Promise((res, rej) => {
      const r = indexedDB.open(this.name, 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('categories', { keyPath: 'id' });
        db.createObjectStore('tasks', { keyPath: 'id' });
        db.createObjectStore('meta');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  }

  async tx(stores, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction(stores, 'readwrite');
      fn(t);
      t.oncomplete = () => res();
      t.onerror = t.onabort = () => rej(t.error);
    });
  }

  async load() {
    const t = (await this.open()).transaction(['categories', 'tasks']);
    const [categories, tasks] = await Promise.all([
      done(t.objectStore('categories').getAll()),
      done(t.objectStore('tasks').getAll()),
    ]);
    return { categories, tasks };
  }

  saveCategory(c) { return this.tx('categories', t => t.objectStore('categories').put(c)); }
  saveTask(task) { return this.tx('tasks', t => t.objectStore('tasks').put(task)); }

  // Many records in one transaction (used for sync merges and imports).
  saveMany({ categories = [], tasks = [] }) {
    return this.tx(['categories', 'tasks'], t => {
      for (const c of categories) t.objectStore('categories').put(c);
      for (const x of tasks) t.objectStore('tasks').put(x);
    });
  }

  async getMeta(key) { return done((await this.open()).transaction('meta').objectStore('meta').get(key)); }
  setMeta(key, value) { return this.tx('meta', t => t.objectStore('meta').put(value, key)); }
}
