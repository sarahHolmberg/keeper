// The fill algorithm: builds the main note from the category notes.
// Pure function, no side effects, so it can be unit tested with `node --test`.

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Oldest first; ties on createdAt are broken by id so the order is stable everywhere.
export const compareTasks = (a, b) => a.createdAt - b.createdAt || byId(a, b);

export function fill(categories, tasks) {
  const cats = categories.filter(c => !c.deleted).sort((a, b) => a.order - b.order || byId(a, b));
  const queues = new Map(cats.map(c => [c.id, []]));
  for (const t of tasks) if (!t.deleted && t.doneAt == null) queues.get(t.categoryId)?.push(t);

  const rounds = cats.map(c => ({
    take: Math.max(1, Math.floor(c.take) || 1),
    q: queues.get(c.id).sort(compareTasks),
    i: 0,
  }));

  const out = [];
  let left = rounds.reduce((n, r) => n + r.q.length, 0);
  while (left > 0) {
    for (const r of rounds) {
      const end = Math.min(r.i + r.take, r.q.length);
      while (r.i < end) { out.push(r.q[r.i++]); left--; }
    }
  }
  return out;
}
