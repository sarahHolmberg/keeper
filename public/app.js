// Keeper: boot, state, routing, render.
// The full state lives in memory; the UI renders from memory and writes through to the store
// without waiting for it. Routes: #/ (main note), #/c/<id> (category note), #/menu (categories).
import { fill, compareTasks } from './fill.js';
import { LocalStore } from './store-local.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const params = new URLSearchParams(location.search);
const DEVICE = (params.get('device') || '').replace(/[^\w-]/g, ''); // ?device=A: separate local data, for sync tests
const NS = 'keeper' + (DEVICE ? '-' + DEVICE : '');
const MOCK = params.has('mock'); // ?mock=1: sync against the pretend server (for testing)
const ls = {
  get(k, d) { try { const v = localStorage.getItem(NS + ':' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(NS + ':' + k, JSON.stringify(v)); } catch {} },
};
const warn = e => console.warn('[keeper]', e);

const COLORS = ['#8ab4f8', '#81c995', '#fdd663', '#f28b82', '#c58af9', '#78d9ec', '#fcad70', '#ff8bcb'];
const STARTERS = ['Work', 'Social', 'Errands', 'Home', 'Cooking'];
const sv = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  flip: sv('<path d="M3 12a9 9 0 0 1 15.4-6.4L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.4 6.4L3 16M3 21v-5h5"/>'),
  search: sv('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>'),
  menu: sv('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  x: sv('<path d="M6 6l12 12M18 6 6 18"/>'),
  back: sv('<path d="M19 12H5m6-6-6 6 6 6"/>'),
  more: sv('<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>'),
  undo: sv('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  open: sv('<path d="m9 6 6 6-6 6"/>'),
  mic: sv('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  play: sv('<path d="M7 4.5v15l12.5-7.5z"/>'),
  stop: sv('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'),
  link: sv('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>'),
  down: sv('<path d="m6 9 6 6 6-6"/>'),
  up: sv('<path d="m6 15 6-6 6 6"/>'),
  paste: sv('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6"/>'),
  share: sv('<path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/>'),
  install: sv('<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M12 7v7m-3-3 3 3 3-3"/>'),
  grip: sv('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>'),
  check: sv('<path d="m5 12 5 5 9-10"/>'),
  spark: sv('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'),
  copy: sv('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>'),
};

// ---------- state ----------
const S = { cats: new Map(), tasks: new Map() };
const store = new LocalStore(NS);
const draft = {}; // unsaved "+ List item" text per category
let sync = null, syncState = null, loaded = false;
const pendingMarks = [];
let token = ls.get('token', ''); // sync code, entered once per device in the menu
const syncOn = () => MOCK || !!token;
let showInstall = false, installPrompt = null;
let flipped = false; // main note turned over to show all Rules of thumb (not remembered: Keeper always opens on your tasks)
let route = parseRoute(), shownRoute = null, searchQ = null, highlight = null, focusAfter = null;
let sel = ls.get('lastCat', null);

const app = $('#app'), inp = $('#addInput'), chipsEl = $('#chips'), suggEl = $('#sugg');

const now = () => Date.now();
const esc = s => String(s).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
const byOrder = (a, b) => a.order - b.order || (a.id < b.id ? -1 : 1);
const cats = () => [...S.cats.values()].filter(c => !c.deleted).sort(byOrder);
const allTasks = () => [...S.tasks.values()];
const liveCat = id => { const c = S.cats.get(id); return c && !c.deleted ? c : null; };
const tasksOf = id => allTasks().filter(t => !t.deleted && t.categoryId === id);
const doneSort = ts => ts.filter(t => t.doneAt != null).sort((a, b) => b.doneAt - a.doneAt);
const color = c => COLORS[(c.color ?? 0) % COLORS.length];
// List type: 'main' (default, feeds the main note), 'solo' (standalone checklist), 'flash' (flashcard messages),
// (Old 'links' lists are shown as standalone lists.)
const modeOf = c => (c && (c.mode === 'solo' || c.mode === 'flash') ? c.mode : c?.mode === 'links' ? 'solo' : 'main');
const onMain = c => modeOf(c) === 'main';
const MODES = { main: 'Main note', solo: 'Standalone list', flash: 'Flashcard list' };
const TAGS = { solo: 'standalone', flash: 'flashcards' };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const okCat = c => c && typeof c.id === 'string' && typeof c.name === 'string' && Number.isFinite(c.order) && Number.isFinite(c.take);
const okTask = t => t && typeof t.id === 'string' && typeof t.categoryId === 'string' && typeof t.text === 'string' && Number.isFinite(t.createdAt);

// ---------- writes ----------
const stamp = r => { r.updatedAt = Math.max(now(), (r.updatedAt || 0) + 1); };
function mark(k, id) { if (syncOn()) sync ? sync.mark(k, id) : pendingMarks.push([k, id]); }
function putCat(c, quiet) { stamp(c); S.cats.set(c.id, c); store.saveCategory(c).catch(warn); mark('c', c.id); touched(quiet); }
function putTask(t, quiet) { stamp(t); S.tasks.set(t.id, t); store.saveTask(t).catch(warn); mark('t', t.id); touched(quiet); }

let snapT;
function touched(quiet) { clearTimeout(snapT); snapT = setTimeout(saveSnap, 400); if (!quiet) render(); }
// A small copy in localStorage so the first frame can render before IndexedDB answers.
function saveSnap() { ls.set('snap', { categories: [...S.cats.values()], tasks: allTasks().filter(t => !t.deleted) }); }

// Newest updatedAt wins, per record id.
function merge(data, persist) {
  const ch = { categories: [], tasks: [] };
  for (const [key, map, ok] of [['categories', S.cats, okCat], ['tasks', S.tasks, okTask]]) {
    for (const r of (data && Array.isArray(data[key]) ? data[key] : [])) {
      if (!ok(r)) continue;
      const l = map.get(r.id);
      if (!l || (r.updatedAt || 0) > (l.updatedAt || 0)) { map.set(r.id, r); ch[key].push(r); }
    }
  }
  const n = ch.categories.length + ch.tasks.length;
  if (persist && n) { store.saveMany(ch).catch(warn); touched(true); }
  return { n, ch };
}

function createTask(categoryId, text, quiet) {
  const t = { id: crypto.randomUUID(), categoryId, text, createdAt: now(), updatedAt: 0, doneAt: null, deleted: false };
  const L = splitLink(text);
  if (L) { t.text = L.text; t.url = L.url; }
  putTask(t, quiet);
  return t;
}

// ---------- recurring tasks ----------
// A task ending in * is recurring. It looks like any task (the * is hidden outside its category list).
// Tick it and it goes to Completed, so the next task takes its place. As soon as you tick another task in
// that category, it comes back to its old spot. If nothing else is open in that category, it comes back at once.
const isRecurring = t => /\*\s*$/.test(t.text);
const shown = s => s.replace(/\s*\*\s*$/, '');
function recur(x) {
  const ts = tasksOf(x.categoryId);
  const back = ts.filter(r => r !== x && r.doneAt != null && isRecurring(r) && r.doneAt <= x.doneAt);
  if (isRecurring(x) && !ts.some(r => r !== x && r.doneAt == null)) back.push(x);
  if (!back.length) return;
  setTimeout(() => {
    back.forEach(r => { r.doneAt = null; stamp(r); });
    bulkSave([], back);
    render();
  }, back.includes(x) ? 700 : 0);
}

function removeTask(id) {
  const t = S.tasks.get(id);
  if (!t) return;
  t.deleted = true;
  putTask(t);
  toast('Task deleted', () => { const x = S.tasks.get(id); if (x) { x.deleted = false; putTask(x); } });
}

function seed() {
  // Fixed ids (not random) so two fresh devices don't create duplicate starter categories once they sync.
  STARTERS.forEach((name, i) => {
    const c = { id: 'starter-' + name.toLowerCase(), name, order: i, take: 2, color: i, createdAt: 1, updatedAt: 1, deleted: false };
    S.cats.set(c.id, c);
    store.saveCategory(c).catch(warn);
  });
  saveSnap();
}

function pickColor() {
  const used = COLORS.map(() => 0);
  for (const c of cats()) used[(c.color ?? 0) % COLORS.length]++;
  return used.indexOf(Math.min(...used));
}

function newCat() {
  const cs = cats();
  let name = 'New category', n = 1;
  while (findCat(name)) name = `New category ${++n}`;
  const c = { id: crypto.randomUUID(), name, order: cs.length ? cs[cs.length - 1].order + 1 : 0, take: 2,
    color: pickColor(), createdAt: now(), updatedAt: 0, deleted: false };
  putCat(c, true);
  focusAfter = 'title';
  go('#/c/' + c.id);
}

// Put a category at position `idx` among the others (drag and drop in the menu).
function reorderTo(id, idx) {
  const cs = cats(), d = cs.find(c => c.id === id);
  if (!d) return render();
  const rest = cs.filter(c => c !== d);
  rest.splice(idx, 0, d);
  rest.forEach((c, k) => { if (c.order !== k) { c.order = k; putCat(c, true); } });
  render();
}

// Move a task so it sits just before the task `nextId` (or at the end). Only the moved task is saved.
// In a standalone list, dragging a TITLE moves it together with the tasks under it.
function reorderTask(id, nextId) {
  const t = S.tasks.get(id);
  if (!t) return render();
  const all = tasksOf(t.categoryId).filter(x => x.doneAt == null).sort(compareTasks);
  const block = groupOf(all, t);
  if (block.some(x => x.id === nextId)) return render(); // dropped inside itself
  const rest = all.filter(x => !block.includes(x));
  const at = nextId ? rest.findIndex(x => x.id === nextId) : rest.length;
  const prev = rest[(at < 0 ? rest.length : at) - 1], next = at < 0 ? null : rest[at], k = x => x.pos ?? x.createdAt;
  if (all[all.indexOf(block[0]) - 1] === prev && all[all.indexOf(block[block.length - 1]) + 1] === next) return render(); // same place
  const lo = prev ? k(prev) : next ? k(next) - 1000 : 0, hi = next ? k(next) : lo + 1000 * (block.length + 1);
  block.forEach((x, i) => { x.pos = lo + (hi - lo) * (i + 1) / (block.length + 1); stamp(x); });
  bulkSave([], block);
  render();
}

// ---------- titles in standalone lists ----------
// A task written in ALL CAPS is a title. Tap it to fold away (or show) the tasks under it, up to the next title.
// Folded/unfolded is remembered on this device only (no syncing needed).
const isTitle = t => { const s = t.text; return (s.match(/\p{L}/gu) || []).length >= 2 && s === s.toUpperCase() && s !== s.toLowerCase(); };
const titled = t => modeOf(liveCat(t.categoryId)) === 'solo' && isTitle(t);
function groupOf(list, t) {
  if (!titled(t)) return [t];
  const i = list.indexOf(t);
  let j = i + 1;
  while (j < list.length && !isTitle(list[j])) j++;
  return list.slice(i, j);
}

// Drop one category onto another: all tasks end up in one category named after the dragged one.
// It keeps the drop target's place and take count; Rules of thumb are combined. Undo for 8 s.
function combineCats(from, to) {
  if (!from || !to || from === to) return render();
  const ts = allTasks().filter(t => t.categoryId === from.id && !t.deleted);
  const before = { name: to.name, rules: to.rules };
  to.name = from.name;
  const rules = [to.rules, from.rules].filter(r => r && r.trim()).join('\n\n');
  if (rules) to.rules = rules;
  from.deleted = true;
  stamp(from); stamp(to);
  ts.forEach(t => { t.categoryId = to.id; stamp(t); });
  bulkSave([from, to], ts);
  if (sel === from.id) selectCat(to.id);
  render();
  toast(`Combined into “${to.name}”`, () => {
    to.name = before.name; to.rules = before.rules; from.deleted = false;
    stamp(from); stamp(to);
    ts.forEach(t => { t.categoryId = from.id; stamp(t); });
    bulkSave([from, to], ts);
    render();
  }, 8000);
}

async function deleteCat(c, fast) {
  if (!c) return;
  const ts = tasksOf(c.id);
  if (!fast && ts.length && !(await confirmBox(`Delete “${c.name}” and its ${plural(ts.length, 'task')}?`))) return;
  c.deleted = true;
  stamp(c);
  ts.forEach(t => { t.deleted = true; stamp(t); });
  bulkSave([c], ts);
  if (fast) render(); else back();
  toast(`Deleted “${c.name}”`, () => {
    c.deleted = false; stamp(c);
    ts.forEach(t => { t.deleted = false; stamp(t); });
    bulkSave([c], ts);
    render();
  }, 8000);
}

function selectCat(id) { sel = id; ls.set('lastCat', id); renderChips(); }

// "Clear all" in a Completed section: deletes every completed task there (main note = all categories). Undo for 8 s.
function clearDone(key) {
  const ts = allTasks().filter(t => !t.deleted && t.doneAt != null && !isRecurring(t) && (key === 'main' ? liveCat(t.categoryId) : t.categoryId === route.id));
  if (!ts.length) return;
  ts.forEach(t => { t.deleted = true; stamp(t); });
  bulkSave([], ts);
  render();
  toast(`Cleared ${plural(ts.length, 'completed task')}`, () => {
    ts.forEach(t => { t.deleted = false; stamp(t); });
    bulkSave([], ts);
    render();
  }, 8000);
}

// Category names are unique (capital letters don't count). Renaming one to a name that already exists
// joins its tasks into the existing category and removes the renamed one. Undo for 8 s.
const findCat = (name, notId) => cats().find(c => c.id !== notId && c.name.toLowerCase() === name.trim().toLowerCase());
function mergeInto(from, to, origName) {
  const ts = allTasks().filter(t => t.categoryId === from.id && !t.deleted);
  from.name = origName;
  from.deleted = true;
  stamp(from);
  ts.forEach(t => { t.categoryId = to.id; stamp(t); });
  bulkSave([from], ts);
  if (sel === from.id) selectCat(to.id);
  if (route.v === 'cat' && route.id === from.id) { history.replaceState(history.state, '', '#/c/' + to.id); route = parseRoute(); }
  render();
  toast(`Joined “${origName}” into “${to.name}”`, () => {
    from.deleted = false;
    stamp(from);
    ts.forEach(t => { t.categoryId = from.id; stamp(t); });
    bulkSave([from], ts);
    render();
  }, 8000);
}

// Double-tap a category name in the ☰ menu to rename it in a small dialog.
let lastTap = { k: null, t: 0 }, tapT;
function tapOrDouble(k, single, double, delaySingle) {
  const t = now();
  clearTimeout(tapT);
  if (lastTap.k === k && t - lastTap.t < 320) { lastTap = { k: null, t: 0 }; double(); return; }
  lastTap = { k, t };
  if (!single) return;
  if (delaySingle) tapT = setTimeout(single, 280); else single();
}
// A small box that asks for a name (used to rename a category and to make a new one).
function askName(title, value, done) {
  const d = $('#renameDlg'), i = $('#renameIn');
  $('.dlg-t', d).textContent = title;
  i.value = value;
  d.returnValue = '';
  d.showModal();
  i.focus();
  i.select();
  d.addEventListener('close', () => { const v = i.value.trim().slice(0, 60); if (d.returnValue === 'ok' && v) done(v); }, { once: true });
}
function renameBox(c) {
  if (!c) return;
  askName('Rename category', c.name, v => {
    if (v === c.name || c.deleted) return;
    const other = findCat(v, c.id);
    if (other) mergeInto(c, other, c.name);
    else { c.name = v; putCat(c); toast(`Renamed to “${v}”`); }
  });
}
// The + at the start of the category chips: name a new category and start adding to it.
function chipNew() {
  askName('New category', '', v => {
    let c = findCat(v);
    if (!c) {
      const cs = cats();
      c = { id: crypto.randomUUID(), name: v, order: cs.length ? cs[cs.length - 1].order + 1 : 0, take: 2,
        color: pickColor(), createdAt: now(), updatedAt: 0, deleted: false };
      putCat(c);
      toast(`Made “${v}”`);
    }
    selectCat(c.id);
    inp.focus();
  });
}

// Links anywhere (tasks, link lists, Rules of thumb) get a one-tap copy.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
const urlsIn = s => (s.match(URL_RE) || []).map(u => u.replace(/[.,;:!?)\]}'"]+$/, ''));
const hasUrl = s => urlsIn(s).length > 0;
const cpBtn = `<button class="cpl" data-a="copyUrl" aria-label="Copy link" title="Copy link">${I.copy}</button>`;
const copyText = s => writeClip(s).then(ok => toast(ok ? 'Link copied' : "Couldn't copy"));
// Rules of thumb text with each link turned into a tap-to-copy button.
function linkify(s) {
  let out = '', i = 0;
  for (const m of s.matchAll(URL_RE)) {
    const u = m[0].replace(/[.,;:!?)\]}'"]+$/, '');
    out += esc(s.slice(i, m.index)) + `<button class="ulink" data-a="copyText" data-t="${esc(u)}" title="Tap to copy">${esc(u)}</button>`;
    i = m.index + u.length;
  }
  return out + esc(s.slice(i));
}

// ---------- read Rules of thumb aloud (▶ on the main note) ----------
// Uses the phone's own voice, so it works offline. Categories can be left out (switch under their Rules of thumb).
let speaking = 0;
function playRules() {
  const ss = window.speechSynthesis;
  if (!ss) return toast("This device can't read aloud");
  if (speaking) { speaking = 0; ss.cancel(); return render(); }
  const parts = [];
  for (const c of cats()) {
    const lines = [...(c.rules || '').split('\n').map(l => l.trim()).filter(Boolean), ...flashLines(c)];
    if (c.play === false || !lines.length) continue;
    parts.push(c.name + '.', ...lines);
  }
  if (!parts.length) return toast('No Rules of thumb to play');
  ss.cancel();
  const run = speaking = now();
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    if (i === parts.length - 1) u.onend = u.onerror = () => { if (speaking === run) { speaking = 0; render(); } };
    ss.speak(u);
  });
  render();
}

// Tap the small copy button next to a category to copy its name.
function copyName(el) {
  const c = liveCat(el.closest('[data-id]')?.dataset.id);
  if (c) writeClip(c.name).then(ok => toast(ok ? `Copied “${c.name}”` : "Couldn't copy"));
}
async function writeClip(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch {}
  // Older fallback.
  const ta = document.createElement('textarea');
  ta.value = s;
  ta.readOnly = true;
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.append(ta);
  ta.select();
  ta.setSelectionRange(0, s.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  return ok;
}

// ---------- drag to reorder ----------
// Categories (menu): touch = hold ~0.35 s then drag, mouse = drag. Drop between rows = new priority,
// drop on the middle of a row = combine. Tasks (category note): drag the ⋮⋮ grip; drop = new place.
// The page doesn't scroll while dragging.
let drag = null, dragEndedAt = 0;
document.addEventListener('pointerdown', e => {
  if (e.button > 0 || drag) return;
  const base = { x: e.clientX, y: e.clientY, cy: e.clientY, sy: scrollY, mouse: e.pointerType === 'mouse', on: false };
  if (route.v === 'cat') {
    const g = e.target.closest('.tgrip');
    if (!g) return;
    const row = g.closest('li[data-id]');
    drag = { ...base, task: true, row, id: row.dataset.id };
    return startDrag(drag);
  }
  if (route.v !== 'menu') return;
  const row = e.target.closest('.crow');
  if (openSwipe && openSwipe !== row) closeSwipe(); // touching anywhere else closes an open Delete
  if (!row || e.target.closest('.swdel')) return;
  // On the copy button or − n + only a sideways swipe counts (so taps there still work).
  const noDrag = !!e.target.closest('.cp, .step');
  const d = drag = { ...base, row, id: row.dataset.id, ox: openSwipe === row ? -SWIPE_W : 0, noDrag };
  if (!d.mouse && !noDrag) d.timer = setTimeout(() => startDrag(d), 350);
});
function startDrag(d) {
  if (drag !== d) return;
  d.on = true;
  navigator.vibrate?.(10);
  getSelection()?.removeAllRanges();
  d.list = d.row.parentElement;
  const lt = d.list.getBoundingClientRect().top + scrollY;
  d.rows = $$(d.task ? 'li[data-id]' : '.crow', d.list).filter(r => r !== d.row).map(r => { const b = r.getBoundingClientRect(); return { r, id: r.dataset.id, top: b.top + scrollY - lt, h: b.height }; });
  d.lt = lt;
  d.row.classList.add('dragging');
  d.line = document.createElement('div');
  d.line.className = 'dropline';
  d.list.append(d.line);
  const tick = () => {
    if (drag !== d) return;
    const v = d.cy < 80 ? -8 : d.cy > innerHeight - 80 ? 8 : 0;
    if (v) { scrollBy(0, v); place(d); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  place(d);
}
function place(d) {
  const y = d.cy + scrollY - d.lt; // finger position inside the list
  d.row.style.transform = `translateY(${d.cy + scrollY - (d.y + d.sy)}px)`;
  let merge = null, idx = d.rows.length;
  for (let i = 0; i < d.rows.length; i++) {
    const { top, h } = d.rows[i];
    if (y < top + h * (d.task ? 0.5 : 0.25)) { idx = i; break; } // tasks only move, they don't combine
    if (!d.task && y < top + h * 0.75) { merge = d.rows[i]; break; }
  }
  d.merge = merge;
  d.idx = idx;
  for (const r of d.rows) r.r.classList.toggle('merge-target', r === merge);
  d.line.hidden = !!merge;
  if (!merge) {
    const last = d.rows[d.rows.length - 1];
    d.line.style.top = (idx < d.rows.length ? d.rows[idx].top : last ? last.top + last.h : 0) + 'px';
  }
}
document.addEventListener('pointermove', e => {
  const d = drag;
  if (!d) return;
  if (d.swipe) return swipeMove(d, e.clientX - d.x);
  if (!d.on) {
    const dx = e.clientX - d.x, dist = Math.hypot(dx, e.clientY - d.y);
    // Mostly sideways = swipe to delete (categories only).
    if (!d.task && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - d.y) * 1.2) {
      clearTimeout(d.timer);
      d.swipe = true;
      d.cin = $('.cin', d.row);
      d.cin.style.transition = 'none';
      d.row.classList.add('sw');
      return swipeMove(d, dx);
    }
    if (d.noDrag) { if (dist > 10) drag = null; return; }
    if (d.mouse && dist > 6) startDrag(d);
    else if (!d.mouse && dist > 10) { clearTimeout(d.timer); drag = null; } // it's a scroll, not a drag
    if (!d.on) return;
  }
  d.cy = e.clientY;
  place(d);
});
// ---------- swipe a category left to delete (like iPhone) ----------
// Swipe a little: a red Delete button shows; tap it. Swipe most of the way: deleted at once. Undo for 8 s.
const SWIPE_W = 88;
let openSwipe = null;
function swipeMove(d, dx) {
  d.tx = Math.min(0, d.ox + dx);
  d.cin.style.transform = `translateX(${d.tx}px)`;
}
function swipeEnd(d, ok) {
  dragEndedAt = now();
  const w = d.row.offsetWidth;
  d.cin.style.transition = '';
  if (ok && d.tx < -w * 0.55) {
    d.cin.style.transform = `translateX(${-w}px)`;
    openSwipe = null;
    setTimeout(() => deleteCat(liveCat(d.id), true), 160);
  } else if (ok && d.tx < -SWIPE_W / 2) {
    d.cin.style.transform = `translateX(${-SWIPE_W}px)`;
    openSwipe = d.row;
  } else {
    d.cin.style.transform = '';
    if (openSwipe === d.row) openSwipe = null;
    hideRed(d.row);
  }
}
// Hide the red button once the row has slid back, so no red shows at the rounded corners.
function hideRed(row) { setTimeout(() => { if (openSwipe !== row) row.classList.remove('sw'); }, 220); }
function closeSwipe() {
  const c = openSwipe && $('.cin', openSwipe);
  if (c) c.style.transform = '';
  const r = openSwipe;
  openSwipe = null;
  if (r) hideRed(r);
}

function endDrag(ok) {
  const d = drag;
  if (!d) return;
  drag = null;
  clearTimeout(d.timer);
  if (d.swipe) return swipeEnd(d, ok);
  if (!d.on) return;
  dragEndedAt = now();
  d.list.removeChild(d.line);
  d.row.classList.remove('dragging');
  d.row.style.transform = '';
  for (const r of d.rows) r.r.classList.remove('merge-target');
  if (!ok) return render();
  if (d.task) reorderTask(d.id, d.rows[d.idx]?.id);
  else if (d.merge) combineCats(liveCat(d.id), liveCat(d.merge.id));
  else reorderTo(d.id, d.idx);
}
document.addEventListener('pointerup', () => endDrag(true));
document.addEventListener('pointercancel', () => endDrag(false));
document.addEventListener('touchmove', e => { if (drag?.on) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (e.target.closest?.('.crow')) e.preventDefault(); });
// The tap that ends a drag must not also open the category.
document.addEventListener('click', e => { if (now() - dragEndedAt < 100) { e.stopPropagation(); e.preventDefault(); } }, true);

// ---------- routing ----------
function parseRoute() {
  const h = location.hash.slice(1) || '/';
  const m = h.match(/^\/c\/(.+)$/);
  if (m) return { v: 'cat', id: decodeURIComponent(m[1]) };
  return { v: h === '/menu' ? 'menu' : h === '/import' ? 'import' : 'main' };
}
function onRoute() { route = parseRoute(); searchQ = null; render(); }
function go(h) { try { history.pushState({ k: 1 }, '', h); onRoute(); } catch { location.hash = h; } }
// Our own back arrow: go back inside the app, or to the main note if the app was opened on this page.
function back() { if (history.state?.k) history.back(); else toMain(); }
function toMain() { try { history.replaceState(null, '', '#/'); route = parseRoute(); } catch { location.hash = '#/'; route = { v: 'main' }; } onRoute(); }
addEventListener('hashchange', onRoute);

// ---------- render ----------
// Don't swap the page out from under a finger: wait until the tap is finished.
let pdown = 0, pending = false, rt, rendering = false;
addEventListener('pointerdown', () => { pdown = now(); }, true);
const lift = () => { pdown = 0; if (pending) setTimeout(render, 60); };
addEventListener('pointerup', lift, true);
addEventListener('pointercancel', lift, true);
function renderSoon() { clearTimeout(rt); rt = setTimeout(render, 0); }

function render() {
  if (drag || (pdown && now() - pdown < 1500)) { pending = true; return; }
  pending = false;
  const fresh = route !== shownRoute;
  const f = fresh ? null : saveFocus();
  let html = '';
  if (route.v === 'cat') {
    const c = liveCat(route.id);
    if (c) html = vCat(c);
    else if (loaded) return toMain();
  } else html = route.v === 'menu' ? vMenu() : route.v === 'import' ? vImport() : vMain();
  rendering = true;
  openSwipe = null;
  app.innerHTML = html;
  rendering = false;
  document.body.dataset.view = route.v;
  document.body.classList.toggle('searching', searchQ != null);
  if (route.v === 'main') renderChips();
  autosizeAll();
  if (fresh) { shownRoute = route; scrollTo(0, 0); }
  restoreFocus(f);
  if (focusAfter === 'title') { const t = $('.title-in'); if (t) { t.focus(); t.select(); } focusAfter = null; }
  else if (focusAfter) { $(`[data-k="${focusAfter}"]`)?.focus(); focusAfter = null; }
  if (highlight) {
    const row = $(`[data-id="${CSS.escape(highlight)}"]`, app);
    highlight = null;
    if (row) { row.classList.add('hl'); row.scrollIntoView({ block: 'center' }); }
  }
}

function saveFocus() {
  const a = document.activeElement;
  if (!a || !app.contains(a) || !a.dataset.k) return null;
  return { k: a.dataset.k, s: a.selectionStart, e: a.selectionEnd };
}
function restoreFocus(f) {
  if (!f) return;
  const el = $(`[data-k="${CSS.escape(f.k)}"]`, app);
  if (!el) return;
  el.focus({ preventScroll: true });
  if (f.s != null && el.setSelectionRange) try { el.setSelectionRange(f.s, f.e); } catch {}
}
function focusEnd(el) { if (!el) return; el.focus(); const n = el.value.length; el.setSelectionRange(n, n); }

function autosize(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
function autosizeAll() {
  const els = $$('textarea.txt, textarea.rulebox', app);
  els.forEach(el => { el.style.height = 'auto'; });
  const hs = els.map(el => el.scrollHeight);
  els.forEach((el, i) => { el.style.height = hs[i] + 'px'; });
}

const catLabel = c => `<button class="lbl" data-a="cat" data-cat="${c.id}" style="--c:${color(c)}"><span class="dot"></span><span>${esc(c.name)}</span></button>`;

function row(t, { label, edit, flash }) {
  const c = S.cats.get(t.categoryId);
  const text = edit && !t.doneAt
    ? `<textarea class="txt" rows="1" data-a="edit" data-k="txt:${t.id}" aria-label="Task" enterkeyhint="next">${esc(t.text)}</textarea>`
    : `<p class="txt">${t.url ? `<a class="tlink" href="${esc(t.url)}" target="_blank" rel="noopener">${esc(shown(t.text))}</a>` : esc(shown(t.text))}</p>`;
  return `<li class="row${t.doneAt ? ' done' : ''}" data-id="${t.id}">`
    + (flash ? `<span class="fdot" aria-hidden="true">${I.spark}</span>`
      : `<input type="checkbox" class="cb" data-a="tick" data-k="chk:${t.id}"${t.doneAt ? ' checked' : ''} aria-label="${t.doneAt ? 'Mark not done' : 'Mark done'}: ${esc(t.text)}">`)
    + text + (t.url && edit && !t.doneAt ? `<button class="lk" data-a="linkEdit" aria-label="Link: ${esc(t.url)}" title="${esc(t.url)}">${I.link}</button>` : '')
    + (!t.url && hasUrl(t.text) ? cpBtn : '') + (label && c ? catLabel(c) : '')
    + (edit && !t.doneAt ? `<span class="tgrip" aria-hidden="true">${I.grip}</span>` : '')
    + `<button class="x" data-a="del" aria-label="Delete task">${I.x}</button></li>`;
}

function titleRow(t, folded, hidden, doneN) {
  return `<li class="row trow" data-id="${t.id}">`
    + `<button class="tfold" data-a="fold" data-k="fold:${t.id}" aria-expanded="${!folded}" aria-label="${folded ? 'Show' : 'Hide'} the tasks under ${esc(t.text)}">${I.down}</button>`
    + `<textarea class="txt" rows="1" data-a="edit" data-k="txt:${t.id}" aria-label="Title" enterkeyhint="next">${esc(t.text)}</textarea>`
    + (folded && hidden ? `<span class="tcount">${hidden}</span>` : '')
    + (doneN ? `<button class="trest" data-a="restore" aria-label="Bring back ${plural(doneN, 'completed task')} under ${esc(t.text)}" title="Bring back completed">${I.undo}<span>${doneN}</span></button>` : '')
    + `<button class="tadd" data-a="addUnder" aria-label="Add a task under ${esc(t.text)}">${I.plus}</button>`
    + `<span class="tgrip" aria-hidden="true">${I.grip}</span>`
    + `<button class="x" data-a="del" aria-label="Delete title">${I.x}</button></li>`;
}

// The open tasks of a standalone list, with titles that fold.
// Completed tasks that sit under a title (by their place in the list), so its ↶ button can bring them back.
function doneUnder(title) {
  const all = tasksOf(title.categoryId).sort(compareTasks);
  const out = [];
  for (let i = all.indexOf(title) + 1; i < all.length && !(isTitle(all[i]) && all[i].doneAt == null); i++) if (all[i].doneAt != null) out.push(all[i]);
  return out;
}
function restoreUnder(id) {
  const t = S.tasks.get(id), ts = t ? doneUnder(t) : [];
  if (!ts.length) return;
  const was = ts.map(x => x.doneAt);
  ts.forEach(x => { x.doneAt = null; stamp(x); });
  bulkSave([], ts);
  ls.set('tf:' + id, false);
  render();
  toast(`Brought back ${plural(ts.length, 'task')}`, () => { ts.forEach((x, i) => { x.doneAt = was[i]; stamp(x); }); bulkSave([], ts); render(); }, 8000);
}
function soloRows(open) {
  let out = '', folded = false;
  for (let i = 0; i < open.length; i++) {
    const t = open[i];
    if (isTitle(t)) {
      folded = ls.get('tf:' + t.id, false);
      let n = 0;
      while (i + 1 + n < open.length && !isTitle(open[i + 1 + n])) n++;
      out += titleRow(t, folded, n, doneUnder(t).length);
    } else if (!folded) out += row(t, { edit: true });
    if (under && under.after === t.id && !(isTitle(t) && folded)) out += underRow(t);
  }
  return out;
}
// Typing box right under a title (tap the title's +). Each Enter adds a task there and keeps the box open.
let under = null;
function underRow(t) {
  const title = S.tasks.get(under.title);
  return `<li class="row"><span class="plus" aria-hidden="true">${I.plus}</span><textarea class="txt" rows="1" data-a="under" data-k="under" placeholder="Add under ${esc(title ? title.text : '')}" aria-label="New task here" enterkeyhint="enter"></textarea></li>`;
}
function commitUnder(el, keepOpen) {
  const v = el.value.trim(), after = S.tasks.get(under?.after);
  if (!v || !after) { under = null; return render(); }
  const open = tasksOf(after.categoryId).filter(x => x.doneAt == null).sort(compareTasks);
  const next = open[open.indexOf(after) + 1], k = x => x.pos ?? x.createdAt;
  const t = createTask(after.categoryId, v, true);
  t.pos = next ? (k(after) + k(next)) / 2 : k(after) + 1000;
  putTask(t, true);
  if (keepOpen) { under.after = t.id; focusAfter = 'under'; } else under = null;
  render();
}

// ---------- links behind text ----------
// Write some text and paste a link after it ("My CV https://…"): only "My CV" shows, and tapping it opens the link.
// In a category list, the 🔗 next to it changes, opens or removes the link.
function splitLink(s) {
  const m = String(s).match(/^(.*\S)\s+((?:https?:\/\/|www\.)\S+?)(\s+\*)?\s*$/i);
  if (!m || /^(?:https?:\/\/|www\.)\S*$/i.test(m[1])) return null;
  return { text: m[1] + (m[3] ? ' *' : ''), url: /^www\./i.test(m[2]) ? 'https://' + m[2] : m[2] };
}
function linkEdit(t) {
  if (!t) return;
  const d = $('#linkDlg'), i = $('#linkIn');
  i.value = t.url || '';
  d.returnValue = '';
  d.showModal();
  d.addEventListener('close', () => {
    const v = i.value.trim();
    if (d.returnValue === 'open' && t.url) window.open(t.url, '_blank', 'noopener');
    else if (d.returnValue === 'remove' || (d.returnValue === 'ok' && !v)) { delete t.url; putTask(t); toast('Link removed'); }
    else if (d.returnValue === 'ok' && v !== t.url) { t.url = /^https?:\/\//i.test(v) ? v : 'https://' + v; putTask(t); toast('Link saved'); }
  }, { once: true });
}

function completed(done, key, opts) {
  if (!done.length) return '';
  const open = ls.get('cc:' + key, false);
  return `<div class="sep"></div><div class="chead"><button class="ctoggle" data-a="toggleDone" data-key="${key}" data-k="cc:${key}" aria-expanded="${open}">${I.down}<span>${plural(done.length, 'Completed item')}</span></button>`
    + `<button class="clr" data-a="clearDone" data-key="${key}" data-k="clr:${key}">Clear all</button></div>`
    + (open ? `<ul class="list">${done.map(t => row(t, opts)).join('')}</ul>` : '');
}

function vMain() {
  const searching = searchQ != null;
  return `<section class="note"><header class="nh">`
    + (searching
      ? `<input id="q" class="title-in" type="search" data-a="q" data-k="q" placeholder="Search" aria-label="Search" value="${esc(searchQ)}" autocomplete="off" enterkeyhint="search">`
        + `<div class="icons"><button class="ib" data-a="closeSearch" aria-label="Close search">${I.x}</button></div>`
      : `<h1>${flipped ? 'Rules of thumb' : 'Keeper'}</h1><div class="icons"><button class="ib" data-a="search" data-k="search" aria-label="Search">${I.search}</button>`
        + `<button class="ib${speaking ? ' on' : ''}" data-a="play" aria-label="${speaking ? 'Stop reading' : 'Read Rules of thumb aloud'}">${speaking ? I.stop : I.play}</button>`
        + `<button class="ib${flipped ? ' on' : ''}" data-a="flip" data-k="flip" aria-pressed="${flipped}" aria-label="${flipped ? 'Show tasks' : 'Show all Rules of thumb'}">${I.flip}</button>`
        + `<button class="ib" data-a="menu" aria-label="Categories">${I.menu}</button></div>`)
    + `</header><div id="body">${searching ? searchBody() : flipped ? rulesBody() : mainBody()}</div></section>`;
}

// The back of the main note: every category's Rules of thumb in one place, in priority order, to read while adding tasks.
// Each category's Rules of thumb, plus every card of a flashcard list (in list order).
const flashCards = c => modeOf(c) === 'flash' ? tasksOf(c.id).filter(t => t.doneAt == null && t.text.trim()).sort(compareTasks) : [];
const flashLines = c => flashCards(c).map(t => shown(t.text).trim());
function rulesBody() {
  const cs = cats().map(c => ({ c, r: (c.rules || '').trim(), f: flashCards(c) })).filter(x => x.r || x.f.length);
  if (!cs.length) return vVoice() + `<p class="empty">No Rules of thumb yet. Open a category and write some under “Rules of thumb”.</p>`;
  return vVoice() + cs.map(({ c, r, f }) => `<h2 class="gh rgh" style="--c:${color(c)}"><button class="lbl" data-a="cat" data-cat="${c.id}"><span class="dot"></span><span>${esc(c.name)}</span></button></h2>`
    + (r ? `<div class="rtext">${linkify(r)}</div>` : '')
    + (f.length ? `<ul class="rtext rflash">${f.map(t => `<li>${t.url ? `<a class="tlink" href="${esc(t.url)}" target="_blank" rel="noopener">${esc(shown(t.text))}</a>` : linkify(shown(t.text))}</li>`).join('')}</ul>` : '')).join('');
}

function mainBody() {
  const ts = allTasks();
  const list = fill(cats().filter(onMain), ts);
  const done = doneSort(ts.filter(t => !t.deleted && onMain(liveCat(t.categoryId))));
  // The first task is the one to do now: shown bigger, and it stays in the middle of the screen while the rest scrolls past.
  const [now, ...rest] = list;
  return (now
    ? `<div class="now"><p class="nlabel">Now</p><ul class="list">${row(now, { label: true })}</ul></div>`
      + (rest.length ? `<ul class="list rest">${rest.map(t => row(t, { label: true })).join('')}</ul>` : '')
    : `<p class="empty">Nothing here. Add a task below.</p>`)
    + completed(done, 'main', { label: true });
}

function searchBody() {
  const q = searchQ.trim().toLowerCase();
  if (!q) return `<p class="empty">Search all tasks, open and completed.</p>`;
  const hl = s => { const i = s.toLowerCase().indexOf(q); return esc(s.slice(0, i)) + `<mark>${esc(s.slice(i, i + q.length))}</mark>` + esc(s.slice(i + q.length)); };
  const groups = cats()
    .map(c => ({ c, ts: tasksOf(c.id).filter(t => t.text.toLowerCase().includes(q))
      .sort((a, b) => (a.doneAt != null) - (b.doneAt != null) || compareTasks(a, b)) }))
    .filter(g => g.ts.length);
  if (!groups.length) return `<p class="empty">No matches.</p>`;
  return groups.map(({ c, ts }) => `<h2 class="gh" style="--c:${color(c)}"><span class="dot"></span>${esc(c.name)}</h2><ul class="list">`
    + ts.map(t => `<li class="row${t.doneAt ? ' done' : ''}"><button class="hit" data-a="hit" data-id="${t.id}">${hl(t.text)}</button></li>`).join('')
    + `</ul>`).join('');
}

const MODENOTE = {
  flash: 'Flashcard list: one of these shows on screen each time you open Keeper. Not shown on the main note.',
  solo: 'Standalone list: not shown on the main note. Write a line in CAPITALS to make it a title you can fold.',
};

function vCat(c) {
  const ts = tasksOf(c.id);
  const open = ts.filter(t => t.doneAt == null).sort(compareTasks);
  return `<section class="note"><header class="nh has-back">`
    + `<button class="ib" data-a="back" aria-label="Back">${I.back}</button>`
    + `<input class="title-in" data-a="rename" data-k="title" value="${esc(c.name)}" aria-label="Category name" maxlength="60" enterkeyhint="done" autocomplete="off">`
    + `<div class="icons"><button class="ib" data-a="more" aria-label="More options" aria-haspopup="menu">${I.more}</button>`
    + `<div class="menu" id="moreMenu" role="menu" hidden><p class="mlabel">This list is a…</p>`
    + Object.entries(MODES).map(([m, label]) => `<button role="menuitemradio" aria-checked="${modeOf(c) === m}" data-a="mode" data-mode="${m}">${modeOf(c) === m ? I.check : '<span class="ck"></span>'}${label}</button>`).join('')
    + `<div class="msep"></div><button class="danger" role="menuitem" data-a="delCat">Delete category</button></div></div></header>`
    + (modeOf(c) !== 'main' ? `<p class="modenote">${MODENOTE[modeOf(c)]}</p>` : '')
    + vRules(c)
    + `<ul class="list">${modeOf(c) === 'solo' ? soloRows(open) : open.map(t => row(t, { edit: true, flash: modeOf(c) === 'flash' })).join('')}`
    + `<li class="row"><button class="plus" data-a="addFocus" tabindex="-1" aria-hidden="true">${I.plus}</button>`
    + `<textarea class="txt" rows="1" data-a="draft" data-k="add:${c.id}" placeholder="List item" aria-label="New list item" enterkeyhint="enter">${esc(draft[c.id] || '')}</textarea></li></ul>`
    + (modeOf(c) === 'flash' ? '' : completed(doneSort(ts), 'cat', {}))
    + `</section>`;
}

// "Rules of thumb": your own guidelines for this category, shown above its checklist. Hide/show is remembered per category.
function vRules(c) {
  const open = ls.get('ro:' + c.id, !!c.rules);
  return `<div class="rules${open ? ' open' : ''}"><button class="ctoggle" data-a="toggleRules" data-k="ro:${c.id}" aria-expanded="${open}">${I.down}<span>Rules of thumb</span></button>`
    + (open ? `<label class="lsw psw"><span>Read aloud with ▶</span><input type="checkbox" role="switch" data-a="playInc"${c.play !== false ? ' checked' : ''} aria-label="Include in ▶ playback"></label>` : '')
    + (open ? `<textarea class="rulebox" data-a="rules" data-k="rules:${c.id}" placeholder="What you follow when you set tasks here, e.g. “One call to a friend every week”" aria-label="Rules of thumb">${esc(c.rules || '')}</textarea>` : '')
    + `</div>`;
}

function vMenu() {
  const cs = cats();
  const counts = new Map();
  for (const t of allTasks()) if (!t.deleted && t.doneAt == null) counts.set(t.categoryId, (counts.get(t.categoryId) || 0) + 1);
  return `<section class="note"><header class="nh has-back"><button class="ib" data-a="back" aria-label="Back">${I.back}</button><h1>Categories</h1></header>`
    + `<p class="hint">Higher in the list = shown first. The number is how many tasks to take from it each round. Hold and drag a category to move it; drop it on another one to combine them. Double-tap a name to rename it.</p>`
    + `<ul class="list">` + cs.map((c, i) => `<li class="crow" data-id="${c.id}" style="--c:${color(c)}">`
      + `<button class="swdel" data-a="swdel" tabindex="-1">Delete</button><div class="cin">`
      + `<span class="grip" aria-hidden="true">${I.grip}</span>`
      + `<button class="cname" data-a="open"><span class="dot"></span><span>${esc(c.name)}</span>${onMain(c) ? '' : `<em class="tag">${TAGS[modeOf(c)]}</em>`}</button>`
      + `<button class="cp" data-a="copy" aria-label="Copy the name ${esc(c.name)}" title="Copy name">${I.copy}</button>`
      + `<span class="count" title="Open tasks">${counts.get(c.id) || ''}</span>`
      + `<span class="step"><button data-a="dec" data-k="dec:${c.id}" aria-label="Take fewer from ${esc(c.name)}"${c.take > 1 ? '' : ' disabled'}>−</button>`
      + `<span class="n" aria-label="Takes ${c.take} per round">${c.take}</span>`
      + `<button data-a="inc" data-k="inc:${c.id}" aria-label="Take more from ${esc(c.name)}">+</button></span></div></li>`).join('')
    + `<li><button class="newcat" data-a="newCat"><span class="plus">${I.plus}</span>New category</button></li>`
    + `<li><button class="newcat" data-a="importList"><span class="plus">${I.paste}</span>Import list</button></li></ul>`
    + `<div class="sep"></div>` + vInstall() + vLock() + vSync()
    + `<h2 class="sh">App</h2><div class="tools"><button class="btn" data-a="export">Export JSON</button>`
    + `<label class="btn">Import JSON<input type="file" accept="application/json,.json" data-a="import" hidden></label>`
    + `<button class="btn" data-a="updateApp">Update app</button></div>`
    + `</section>`;
}

// ---------- import list (paste an AI-made list) ----------
// Format: "# Category" on its own line, then one task per line. Bullets/numbers at the start are dropped.
// Lines before the first "# ..." go to the category selected in the add bar.
let importText = '';
const BULLET = /^(?:[-*•]|\d+[.)])\s+/;

function parseList(text) {
  const groups = new Map(); // lower-case name -> { name, tasks }
  let g = null;
  for (let line of text.split('\n')) {
    line = line.trim();
    if (!line) continue;
    if (line[0] === '#') {
      const name = line.replace(/^#+\s*/, '').trim().slice(0, 60);
      if (!name) continue;
      const k = name.toLowerCase();
      g = groups.get(k) || { name, tasks: [] };
      groups.set(k, g);
    } else {
      if (!g) { const c = liveCat(sel) || cats()[0]; if (!c) continue; g = groups.get(c.name.toLowerCase()) || { name: c.name, tasks: [] }; groups.set(c.name.toLowerCase(), g); }
      const t = line.replace(BULLET, '');
      if (t) g.tasks.push(t);
    }
  }
  return [...groups.values()].filter(x => x.tasks.length);
}

function importSummary(groups) {
  const n = groups.reduce((s, x) => s + x.tasks.length, 0);
  if (!n) return 'Paste a list: "# Category" lines, then one task per line.';
  const have = new Map(cats().map(c => [c.name.toLowerCase(), c.name]));
  return `${plural(n, 'task')}: ` + groups.map(x => { const h = have.get(x.name.toLowerCase()); return `${h || x.name} ${x.tasks.length}${h ? '' : ' (new)'}`; }).join(' · ');
}

function vImport() {
  return `<section class="note"><header class="nh has-back"><button class="ib" data-a="back" aria-label="Back">${I.back}</button><h1>Import list</h1></header>`
    + `<div class="imp"><textarea class="impbox" data-a="imp" data-k="imp" placeholder="# Work&#10;Send the invoice&#10;&#10;# Social&#10;Call Mia" aria-label="List to import" autocomplete="off" spellcheck="false">${esc(importText)}</textarea>`
    + `<p class="hint" id="isum">${esc(importSummary(parseList(importText)))}</p>`
    + `<div class="tools"><button class="btn primary" data-a="doImport">Add tasks</button><button class="btn" data-a="copyPrompt">Copy prompt for AI</button>`
    + `<label class="btn">Open .txt file<input type="file" accept=".txt,text/plain" data-a="impFile" hidden></label></div></div></section>`;
}

function doImport() {
  const groups = parseList(importText);
  if (!groups.length) return;
  const byName = new Map(cats().map(c => [c.name.toLowerCase(), c]));
  const newCats = [], newTasks = [];
  let order = Math.max(-1, ...cats().map(c => c.order)), t0 = now();
  for (const g of groups) {
    let c = byName.get(g.name.toLowerCase());
    if (!c) {
      c = { id: crypto.randomUUID(), name: g.name, order: ++order, take: 2, color: pickColor(), createdAt: t0, updatedAt: t0, deleted: false };
      S.cats.set(c.id, c);
      byName.set(g.name.toLowerCase(), c);
      newCats.push(c);
    }
    // createdAt goes up by 1 ms per task so they keep the pasted order.
    for (const text of g.tasks) newTasks.push({ id: crypto.randomUUID(), categoryId: c.id, text, createdAt: t0, updatedAt: t0++, doneAt: null, deleted: false, ...splitLink(text) });
  }
  bulkSave(newCats, newTasks);
  importText = '';
  go('#/');
  toast(`Added ${plural(newTasks.length, 'task')}`, () => {
    const u = now();
    for (const r of [...newCats, ...newTasks]) { r.deleted = true; r.updatedAt = Math.max(u, r.updatedAt + 1); }
    bulkSave(newCats, newTasks);
    render();
  }, 8000);
}

// Many records at once: one IndexedDB transaction, one sync request.
function bulkSave(categories, tasks) {
  for (const c of categories) { S.cats.set(c.id, c); mark('c', c.id); }
  for (const t of tasks) { S.tasks.set(t.id, t); mark('t', t.id); }
  store.saveMany({ categories, tasks }).catch(warn);
  chipsKey = '';
  touched(true);
}

function aiPrompt() {
  return `Turn the list below into tasks for my notes app.

Rules:
- Put each task under one of these categories: ${cats().map(c => c.name).join(', ')}.
- Only if a task fits none of them, make a new short category name.
- One task per line, short, starting with a verb.
- Reply with ONLY the tasks in exactly this format. No intro, no notes, no bold, no bullets, no numbers:

# Category
Task
Task

# Another category
Task

My list:
`;
}

async function copyPrompt() {
  try { await navigator.clipboard.writeText(aiPrompt()); toast('Prompt copied. Paste it into your AI with your list.'); }
  catch { importText = aiPrompt(); render(); toast("Couldn't copy, so the prompt is in the box: select it and copy"); }
}

// ---------- lock screen ----------
// When it's on (☰ → Lock screen), your picture fills the screen on black each time Keeper opens
// (or you come back after a minute away). Nothing else works until you tap the screen 5 times.
// The switch and the picture stay on this device only: nothing is uploaded or synced.
const lockEl = $('#lock'), lockImg = $('img', lockEl);
let lockUrl = '', taps = 0, tapAt = 0;
const lockOn = () => ls.get('lock', false);
async function lockPicture() {
  if (lockUrl) return lockUrl;
  const b = await store.getMeta('lockPic').catch(() => null);
  if (b) lockUrl = URL.createObjectURL(b);
  return lockUrl;
}
function showLock(pic) {
  document.activeElement?.blur?.();
  hideFlash();
  if (rec) voiceStop();
  taps = 0;
  lockEl.hidden = false;
  lockEl.classList.toggle('black', !pic);
  for (const el of [$('#app'), $('#add')]) el.inert = true;
  if (pic) lockPicture().then(u => { if (u) lockImg.src = u; else lockImg.removeAttribute('src'); });
}
function lock() {
  if (!lockOn()) return false;
  showLock(true);
  return true;
}
function unlock() {
  lockEl.hidden = true;
  for (const el of [$('#app'), $('#add')]) el.inert = false;
  activeAt = now();
  armIdle();
  showFlash();
}

// On a computer: after 5 minutes without using the mouse or keyboard, Keeper goes completely black.
// Click 5 times to get back in (then the flashcard shows, like on the phone). Switch: ☰ → Lock screen.
// One timer, no polling: it only re-checks when it runs out.
const DESKTOP = matchMedia('(hover:hover) and (pointer:fine)').matches;
const IDLE_MS = 5 * 60000;
let activeAt = now(), idleT = 0;
const idleOn = () => DESKTOP && ls.get('idleLock', true);
function armIdle() {
  clearTimeout(idleT);
  if (!idleOn()) return;
  idleT = setTimeout(() => {
    if (rec || speaking) activeAt = now(); // recording or reading aloud counts as using it
    if (now() - activeAt >= IDLE_MS - 500) { if (lockEl.hidden) showLock(false); }
    else armIdle();
  }, Math.max(1000, IDLE_MS - (now() - activeAt)));
}
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => { if (lockEl.hidden) activeAt = now(); }, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && idleOn() && lockEl.hidden && now() - activeAt >= IDLE_MS) showLock(false);
});
armIdle();

// ---------- spotlight (computer and phone) ----------
// Everything is blurred except an oval around the mouse (on a phone: around your finger). When the mouse stops
// (or you lift your finger), the oval waits, then shrinks until everything is blurred; moving brings it back.
// On the opening flashcard, only the word to tap next is clear. Hold 🔍 for 3 seconds to turn it off or on.
// The blur layer sits in a closed shadow root and puts itself back if it's removed or restyled in the inspector.
// r: oval height (px), w: width as × height, b: blur (px), d: wait before shrinking (s), c: shrink time (s).
const SPOT = { r: 55, w: 6.3, b: 10, d: 1, c: 2 };
const spotOn = () => ls.get('spot', true);
const spotVal = k => SPOT[k];
let spotHost = null, spotLayer = null, spotX = -999, spotY = -999, spotMoved = 0, spotRaf = 0;
const HOST_CSS = 'position:fixed!important;inset:0!important;z-index:5!important;pointer-events:none!important;display:block!important;visibility:visible!important;opacity:1!important;margin:0!important;transform:none!important;filter:none!important;width:auto!important;height:auto!important;clip-path:none!important';
function spotBuild() {
  spotHost = document.createElement('div');
  spotHost.style.cssText = HOST_CSS;
  const root = spotHost.attachShadow({ mode: 'closed' });
  spotLayer = document.createElement('div');
  root.append(spotLayer);
  document.body.append(spotHost);
  spotPaint();
}
function spotOk() { // still there, still showing?
  if (!spotHost?.isConnected || spotHost.parentNode !== document.body) return false;
  const h = getComputedStyle(spotHost), l = getComputedStyle(spotLayer);
  return h.position === 'fixed' && (h.zIndex === '5' || h.zIndex === '11') && h.display === 'block' && h.visibility === 'visible' && +h.opacity === 1
    && h.transform === 'none' && h.filter === 'none' && h.clipPath === 'none' && h.pointerEvents === 'none'
    && l.display !== 'none' && (l.backdropFilter || l.webkitBackdropFilter || '').includes('blur');
}
function spotGuard() {
  if (!spotOn()) { spotHost?.remove(); spotHost = null; return; }
  if (!spotOk()) { spotHost?.remove(); spotBuild(); }
}
// While you're in a text box, the oval never shrinks: once the mouse rests, it settles on the text box you're typing in
// (and grows with it), so what you type stays readable. Move the mouse and it follows the mouse again.
const FIELD = 'textarea, input:not([type=checkbox]):not([type=range]):not([type=file]):not([type=radio]), [contenteditable=""], [contenteditable="true"]';
const spotField = () => { const a = document.activeElement; return lockEl.hidden && a?.matches?.(FIELD) && !a.closest('dialog') ? a : null; };
function spotPaint() {
  if (!spotLayer || !spotHost) return;
  const idle = (now() - spotMoved) / 1000, d = spotVal('d'), c = spotVal('c'), R = spotVal('r'), W = spotVal('w'), b = spotVal('b');
  const f = spotField(), fl = $('#flash'), word = !fl.hidden && $('.fw.next', fl);
  let x = spotX, y = spotY, rx, ry, k, feather = 75;
  // Over the flashcard (z 10) only while it shows, so just the next word is clear.
  const z = fl.hidden ? '5' : '11';
  if (spotHost.style.zIndex !== z) spotHost.style.setProperty('z-index', z, 'important');
  if (!fl.hidden) {
    const r = word ? word.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
    x = r.left + r.width / 2; y = r.top + r.height / 2;
    rx = word ? r.width * 0.62 + 8 : 0; ry = word ? r.height * 0.62 + 4 : 0; k = 0; feather = 82;
  } else if (f && (!spotMoved || idle >= d)) {
    const r = f.getBoundingClientRect();
    x = r.left + r.width / 2; y = r.top + r.height / 2;
    rx = Math.max(R * W, r.width * 0.75); ry = Math.max(R, r.height * 0.8); k = 0; // settled: nothing left to animate
  } else {
    k = spotMoved ? Math.max(0, 1 - Math.max(0, idle - d) / c) : 0;
    ry = R * k; rx = ry * W;
  }
  const m = ry > 0.5 ? `radial-gradient(${rx}px ${ry}px at ${x}px ${y}px, transparent ${feather}%, #000 100%)` : 'linear-gradient(#000,#000)';
  spotLayer.style.cssText = `position:absolute;inset:0;backdrop-filter:blur(${b}px);-webkit-backdrop-filter:blur(${b}px);mask-image:${m};-webkit-mask-image:${m};pointer-events:none`;
  cancelAnimationFrame(spotRaf);
  if (k > 0) spotRaf = requestAnimationFrame(spotPaint); // only runs while the oval is still shrinking
}
let spotStarted = false;
function spotStart() {
  spotGuard();
  if (!spotOn() || spotStarted) return;
  spotStarted = true;
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || !spotOn()) return; spotX = e.clientX; spotY = e.clientY; spotMoved = now(); spotGuard(); spotPaint(); }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { spotMoved = 1; spotPaint(); });
  const touch = e => { const t = e.touches[0]; if (t) { spotX = t.clientX; spotY = t.clientY; } spotMoved = now(); spotGuard(); spotPaint(); };
  for (const ev of ['touchstart', 'touchmove', 'touchend']) addEventListener(ev, touch, { passive: true }); // follows your finger, also while scrolling
  const later = () => requestAnimationFrame(spotPaint); // text box focus, typing (it can grow), scrolling, resizing
  for (const ev of ['focusin', 'focusout', 'input', 'resize']) addEventListener(ev, later, { passive: true });
  addEventListener('scroll', later, { passive: true, capture: true });
  new MutationObserver(() => { if (spotOn() && !spotOk()) spotGuard(); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
}
spotStart();
// Hold 🔍 for 3 seconds: spotlight off (or back on). A normal click still opens search.
let spotHoldT = 0, spotHeld = false;
document.addEventListener('pointerdown', e => {
  if (!e.target.closest?.('[data-a=search]')) return;
  spotHeld = false;
  clearTimeout(spotHoldT);
  spotHoldT = setTimeout(() => {
    spotHeld = true;
    ls.set('spot', !spotOn());
    if (spotOn()) { spotStart(); spotMoved = now(); spotPaint(); } else spotGuard();
    toast(spotOn() ? 'Spotlight on' : 'Spotlight off');
  }, 3000);
});
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => clearTimeout(spotHoldT), true);
document.addEventListener('contextmenu', e => { if (e.target.closest?.('[data-a=search]')) e.preventDefault(); }); // no phone menu while holding 🔍

// ---------- voice → tasks (computer only, on the Rules of thumb side) ----------
// Speak your tasks; Chrome/Edge type them out live. "Send to ChatGPT" opens ChatGPT with a prompt that sorts them
// into your categories; copy its answer into Import list and everything goes to the right place.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, voiceText = ls.get('voice', ''), voiceFinal = '';
function voiceStart() {
  if (!SR) return toast('Voice typing needs Chrome or Edge');
  voiceFinal = voiceText ? voiceText.trim() + ' ' : '';
  rec = new SR();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = navigator.language || 'en-US';
  rec.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) voiceFinal += r[0].transcript.trim() + '. ';
      else interim += r[0].transcript;
    }
    voiceText = voiceFinal + interim;
    const box = $('.vbox');
    if (box) { box.value = voiceText; box.scrollTop = box.scrollHeight; }
  };
  rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('Microphone blocked: allow it in the address bar'); voiceStop(); } };
  rec.onend = () => { if (rec) try { rec.start(); } catch { voiceStop(); } }; // the browser stops after a pause; keep going until you press Stop
  try { rec.start(); } catch (e) { warn(e); }
  render();
}
function voiceStop() {
  const r = rec;
  rec = null;
  r?.stop();
  voiceText = voiceFinal.trim() || voiceText.trim();
  ls.set('voice', voiceText);
  render();
}
// The prompt sent to ChatGPT with your voice note (your wording). The category list is filled in from your
// current categories (not flashcard or link lists), so it stays right when you add or rename one.
function voicePrompt(text) {
  const names = cats().filter(c => modeOf(c) !== 'flash').map(c => c.name).join(', ');
  return `Below is a voice note I spoke (it may ramble, repeat or have transcription mistakes). Extract every separate task and organise them into categories.
Categories:
${names}.
Rules:

1. Put each task under the most appropriate existing category.
2. Only create a new short category if a task doesn't fit any existing category.
3. One task per line.
4. Keep tasks short, clear and actionable.
5. Start every task with a verb.
6. Remove repetitions and combine duplicate tasks where appropriate.
7. Every category title MUST start with a hashtag followed by a space (e.g. # Home, # Work, # Tobuy).
8. Leave one blank line between categories.
9. Do not use bullets, numbering, bold text, asterisks or Markdown heading syntax beyond the single hashtag before each category name.

OUTPUT REQUIREMENTS:

* Generate the final result as a downloadable .txt file.
* The file must contain only the organised categories and tasks.
* Use plain UTF-8 text.
* Preserve normal line breaks and the blank-line separation between categories.
* Do not wrap the content in code blocks.
* Do not put an introduction, explanation or conclusion inside the file.
* Do not just display Markdown in the chat. Always create the actual .txt file.

My voice note:
${text.trim()}`;
}
function voiceSend() {
  const p = voicePrompt(voiceText);
  writeClip(p);
  window.open(p.length < 6000 ? 'https://chatgpt.com/?q=' + encodeURIComponent(p) : 'https://chatgpt.com/', '_blank', 'noopener');
  toast('Opened ChatGPT (the prompt is also copied). Download its .txt file, then click “Paste answer in Import list” and open the file (or paste the text).', null, 8000);
}
function vVoice() {
  if (!SR) return '';
  return `<div class="voice">`
    + (rec ? `<button class="btn rec" data-a="voiceStop"><span class="rdot"></span>Stop recording</button>`
      : `<button class="btn" data-a="voiceStart">${I.mic}${voiceText ? 'Record more' : 'Record tasks by voice'}</button>`)
    + (rec || voiceText ? `<textarea class="impbox vbox" data-a="voice" data-k="voice" placeholder="Start talking…" aria-label="What you said">${esc(voiceText)}</textarea>` : '')
    + (voiceText && !rec ? `<div class="vbtns"><button class="btn primary" data-a="voiceSend">Send to ChatGPT</button>`
      + `<button class="btn" data-a="importList">Paste answer in Import list</button><button class="btn" data-a="voiceClear">Clear</button></div>` : '')
    + `</div>`;
}
lockEl.addEventListener('pointerdown', e => {
  e.preventDefault();
  const t = now();
  taps = t - tapAt < 1500 ? taps + 1 : 1; // 5 taps in a row (a pause of 1.5 s starts the count again)
  tapAt = t;
  if (taps >= 5) unlock();
});
async function saveLockPic(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  if (!/^image\//.test(f.type)) return toast('Please choose a picture');
  try {
    await store.setMeta('lockPic', new Blob([f], { type: f.type }));
    if (lockUrl) URL.revokeObjectURL(lockUrl);
    lockUrl = '';
    await lockPicture();
    toast('Lock screen picture saved');
    render();
  } catch (e) { warn(e); toast('That picture could not be saved'); }
}
function vLock() {
  const on = lockOn();
  return `<h2 class="sh">Lock screen</h2>`
    + `<label class="lsw"><span>${on ? 'On' : 'Off'}</span><input type="checkbox" role="switch" data-a="lockOn"${on ? ' checked' : ''} aria-label="Lock screen"></label>`
    + (on ? (lockUrl ? `<img class="lthumb" src="${lockUrl}" alt="Your lock screen picture">` : '')
      + `<div class="tools"><label class="btn">${lockUrl ? 'Change lock screen picture' : 'Upload lock screen picture'}<input type="file" accept="image/*" data-a="lockPic" hidden></label></div>`
      + `<p class="hint">Shows each time you open Keeper. Tap the screen 5 times to get in.</p>` : '')
    + (DESKTOP ? `<label class="lsw"><span>On this computer: go black after 5 minutes without use</span><input type="checkbox" role="switch" data-a="idleLock"${idleOn() ? ' checked' : ''} aria-label="Go black when not in use"></label>` : '');
}

// ---------- flashcard on open ----------
// Each time Keeper is opened (or you come back after a minute away), one message from a flashcard list
// fills the screen. To close it, tap every word in order; each tap counts only 0.4 s after the last one,
// so you really read it. Picks at random, never the same one twice in a row.
const flashEl = $('#flash');
const WORD_GAP = 400;
let hiddenAt = 0, fNext = 0, fAt = 0;
function showFlash() {
  const pool = allTasks().filter(t => !t.deleted && t.doneAt == null && modeOf(liveCat(t.categoryId)) === 'flash');
  if (!pool.length) return;
  const last = ls.get('lastFlash', null);
  const pick = pool.length > 1 ? pool.filter(t => t.id !== last) : pool;
  const t = pick[Math.floor(Math.random() * pick.length)];
  const words = t.text.split(/\s+/).filter(Boolean);
  if (!words.length) return;
  ls.set('lastFlash', t.id);
  const c = liveCat(t.categoryId);
  flashEl.innerHTML = `<p class="fcat" style="--c:${color(c)}"><span class="dot"></span>${esc(c.name)}</p>`
    + `<p class="ftext">${words.map((w, i) => `<span class="fw${i ? '' : ' next'}" data-i="${i}">${esc(w)}</span>`).join(' ')}</p>`
    + `<p class="fhint">Tap each word to read on</p>`;
  fNext = 0;
  fAt = now();
  flashEl.hidden = false;
  spotPaint();
}
function hideFlash() { flashEl.hidden = true; spotPaint(); }
flashEl.addEventListener('pointerdown', e => {
  e.preventDefault();
  const w = e.target.closest('.fw');
  if (!w || +w.dataset.i !== fNext || now() - fAt < WORD_GAP) return;
  fAt = now();
  w.classList.replace('next', 'read');
  const n = $$('.fw', flashEl)[++fNext];
  if (n) n.classList.add('next');
  else setTimeout(hideFlash, 250);
  spotPaint();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenAt = now();
  else if (loaded && hiddenAt && now() - hiddenAt > 60000 && lockEl.hidden) lock() || showFlash();
});

// ---------- install to home screen ----------
const UA = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1); // iPadOS says "Macintosh"
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (route.v === 'menu') render(); });
addEventListener('appinstalled', () => { installPrompt = null; showInstall = false; if (route.v === 'menu') render(); });

function vInstall() {
  if (installed()) return '';
  const ipad = /iPad/.test(UA) || /Macintosh/.test(UA);
  const share = `<span class="ico">${I.share}</span>`;
  let steps = '';
  if (showInstall) {
    if (IOS && /CriOS/.test(UA)) {
      steps = `<li>Tap the Share button ${share} at the right end of the address bar.</li><li>Tap <b>Add to Home Screen</b> (tap <b>More</b> first if you don't see it).</li><li>Tap <b>Add</b>.</li>`;
    } else if (IOS) {
      steps = `<li>Tap the Share button ${share} ${ipad ? 'at the top right' : 'at the bottom of the screen'}.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li>`;
    } else {
      steps = `<li>In Chrome, click the install icon at the right end of the address bar, or open the ⋮ menu and choose <b>Cast, save and share → Install page as app</b>.</li>`;
    }
    steps = `<ol class="steps">${steps}</ol><p class="hint">Keeper then opens from your home screen like an app, works offline, and your notes stay safe.</p>`;
  }
  return `<div class="tools"><button class="btn" data-a="install" aria-expanded="${showInstall}">${I.install}Add to Home Screen</button></div>${steps}`;
}

async function install() {
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
  } else showInstall = !showInstall;
  render();
}

// ---------- sync code (Netlify) ----------
function vSync() {
  if (MOCK) return `<h2 class="sh">Sync</h2><p class="hint" id="syncStatus">${esc(syncText())}</p>`;
  if (!token) {
    return `<h2 class="sh">Sync between devices</h2>`
      + `<form class="tools" data-f="token"><input class="inp code" name="code" type="password" autocomplete="off" placeholder="Sync code" aria-label="Sync code" required>`
      + `<button class="btn">Turn on sync</button></form>`
      + `<p class="hint">Use the same code on your phone and computer. It is the KEEPER_TOKEN set in Netlify.</p>`;
  }
  return `<h2 class="sh">Sync</h2><p class="hint" id="syncStatus">${esc(syncText())}</p>`
    + `<div class="tools"><button class="btn" data-a="syncNow">Sync now</button><button class="btn" data-a="removeToken">Remove sync code</button></div>`;
}

function saveToken(code) {
  token = code.trim();
  if (!token) return;
  ls.set('token', token);
  if (sync) { sync.remote.token = token; sync.stopped = false; sync.run(); } else startSync();
  render();
}

async function removeToken() {
  token = '';
  ls.set('token', '');
  if (sync) await sync.reset(); else await store.setMeta('since', 0).catch(warn);
  location.reload();
}

// ---------- quick-add bar ----------
let chipsKey = '';
function renderChips() {
  const cs = cats();
  if (!cs.some(c => c.id === sel)) sel = cs[0]?.id || null;
  const key = cs.map(c => c.id + c.name + c.color).join('|') + '#' + sel;
  if (key === chipsKey) return;
  chipsKey = key;
  const x = chipsEl.scrollLeft;
  chipsEl.innerHTML = `<button type="button" class="chip addchip" data-a="chipNew" aria-label="New category">${I.plus}</button>` + cs.map(c => `<button type="button" class="chip" data-a="chip" data-id="${c.id}" aria-pressed="${c.id === sel}"${c.id === sel ? ` aria-label="${esc(c.name)} (selected, tap again to open)"` : ''} style="--c:${color(c)}"><span class="dot"></span>${esc(c.name)}${c.id === sel ? `<span class="go">${I.open}</span>` : ''}</button>`).join('');
  chipsEl.scrollLeft = x;
  const on = $('[aria-pressed=true]', chipsEl);
  const pad = (chipsEl.firstElementChild?.offsetWidth || 0) + 16; // the + stays on top at the left, so keep the chip clear of it
  if (on) chipsEl.scrollLeft = Math.max(0, Math.min(chipsEl.scrollLeft, on.offsetLeft - pad), on.offsetLeft + on.offsetWidth - chipsEl.clientWidth + 8);
  const c = liveCat(sel);
  inp.placeholder = c ? `Add to ${c.name}  ·  # to switch` : 'Add a task';
}

let sugg = [], sIdx = 0;
function hashAt() {
  const pos = inp.selectionStart ?? inp.value.length;
  const m = inp.value.slice(0, pos).match(/(?:^|\s)#([^\s#]*)$/);
  return m ? { frag: m[1].toLowerCase(), start: pos - m[1].length - 1, end: pos } : null;
}
function updateSuggest() {
  const h = hashAt();
  const cs = cats();
  sugg = !h ? [] : cs.filter(c => c.name.toLowerCase().startsWith(h.frag));
  if (h && !sugg.length) sugg = cs.filter(c => c.name.toLowerCase().includes(h.frag));
  sIdx = 0;
  drawSuggest();
}
function drawSuggest() {
  suggEl.hidden = !sugg.length;
  suggEl.innerHTML = sugg.map((c, i) => `<li><button type="button" role="option" data-a="pick" data-id="${c.id}" aria-selected="${i === sIdx}" style="--c:${color(c)}"><span class="dot"></span>${esc(c.name)}</button></li>`).join('');
}
function hideSuggest() { if (sugg.length) { sugg = []; drawSuggest(); } }
function pickSuggestion(c) {
  if (!c) return;
  const h = hashAt();
  if (h) {
    const v = inp.value, nv = (v.slice(0, h.start) + ' ' + v.slice(h.end)).replace(/\s{2,}/g, ' ').trimStart();
    inp.value = nv;
    const p = Math.min(h.start, nv.length);
    inp.setSelectionRange(p, p);
  }
  selectCat(c.id);
  hideSuggest();
  inp.focus();
}
function addKeys(e) {
  if (sugg.length) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sIdx = (sIdx + (e.key === 'ArrowDown' ? 1 : -1) + sugg.length) % sugg.length;
      return drawSuggest();
    }
    if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); return pickSuggestion(sugg[sIdx]); }
    if (e.key === 'Escape') return hideSuggest();
  }
  if (e.key === 'Escape') inp.blur();
}
document.addEventListener('submit', e => {
  if (e.target.dataset.f !== 'token') return;
  e.preventDefault();
  saveToken(new FormData(e.target).get('code') || '');
});
$('#add').addEventListener('submit', e => {
  e.preventDefault();
  const text = inp.value.trim(), c = liveCat(sel);
  if (!text || !c) return;
  createTask(c.id, text);
  ls.set('lastCat', c.id);
  inp.value = '';
  syncSend();
  hideSuggest();
  toast(`Added to ${c.name}`);
});
// Tapping a chip, suggestion or the send button must not take focus away from the input (that would close the phone keyboard).
const sendBtn = $('#send');
for (const el of [chipsEl, suggEl, sendBtn]) el.addEventListener('mousedown', e => e.preventDefault());
// The send button lights up when there is something to send.
const syncSend = () => sendBtn.classList.toggle('ready', inp.value.trim() !== '');

// ---------- toast & confirm ----------
const toastEl = $('#toast');
let toastT;
function toast(msg, undo, ms, label = 'Undo') {
  toastEl.innerHTML = `<span>${esc(msg)}</span>` + (undo ? `<button type="button">${label}</button>` : '');
  toastEl.classList.add('show');
  if (undo) toastEl.querySelector('button').onclick = () => { hideToast(); undo(); };
  clearTimeout(toastT);
  toastT = setTimeout(hideToast, ms || (undo ? 5000 : 1600));
}
function hideToast() { toastEl.classList.remove('show'); }

function confirmBox(msg) {
  const d = $('#confirm');
  d.querySelector('p').textContent = msg;
  d.returnValue = '';
  d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'ok'), { once: true }));
}

// ---------- export / import ----------
function exportJSON() {
  const data = { app: 'keeper', version: 1, exportedAt: now(), categories: [...S.cats.values()], tasks: allTasks() };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = `keeper-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function importJSON(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const { n, ch } = merge(JSON.parse(await file.text()), true);
    ch.categories.forEach(c => mark('c', c.id));
    ch.tasks.forEach(t => mark('t', t.id));
    chipsKey = '';
    render();
    toast(n ? `Imported ${plural(n, 'change')}` : 'Nothing new in that file');
  } catch (e) {
    warn(e);
    toast('That file could not be read');
  }
}

// ---------- events ----------
document.addEventListener('click', e => {
  if (!e.target.closest('.icons')) $('#moreMenu')?.setAttribute('hidden', '');
  const el = e.target.closest('[data-a]');
  if (!el) return;
  const id = el.dataset.id || el.closest('[data-id]')?.dataset.id;
  const c = S.cats.get(id);
  switch (el.dataset.a) {
    case 'del': removeTask(id); break;
    case 'cat': go('#/c/' + el.dataset.cat); break;
    case 'search': if (spotHeld) { spotHeld = false; break; } searchQ = ''; render(); $('#q')?.focus(); break;
    case 'play': playRules(); break;
    case 'voiceStart': voiceStart(); break;
    case 'voiceStop': voiceStop(); break;
    case 'voiceSend': voiceSend(); break;
    case 'voiceClear': voiceText = voiceFinal = ''; ls.set('voice', ''); render(); break;
    case 'chipNew': chipNew(); break;
    case 'linkEdit': linkEdit(S.tasks.get(id)); break;
    case 'restore': restoreUnder(id); break;
    case 'addUnder': under = { title: id, after: id }; ls.set('tf:' + id, false); focusAfter = 'under'; render(); break;
    case 'copyUrl': { const t = S.tasks.get(id); if (t) copyText(urlsIn(t.text).join('\n') || t.text); break; }
    case 'copyText': copyText(el.dataset.t); break;
    case 'flip': {
      flipped = !flipped;
      render();
      const n = $('.note');
      n?.classList.remove('flipin'); void n?.offsetWidth; n?.classList.add('flipin');
      break;
    }
    case 'closeSearch': searchQ = null; render(); break;
    case 'menu': go('#/menu'); break;
    case 'back': back(); break;
    case 'toggleRules': { const c = liveCat(route.id); if (c) { const k = 'ro:' + c.id; ls.set(k, !ls.get(k, !!c.rules)); render(); } break; }
    case 'fold': { const k = 'tf:' + id; ls.set(k, !ls.get(k, false)); render(); break; }
    case 'toggleDone': { const k = 'cc:' + el.dataset.key; ls.set(k, !ls.get(k, false)); render(); break; }
    case 'inc': case 'dec': if (c) { c.take = Math.max(1, (c.take | 0) + (el.dataset.a === 'inc' ? 1 : -1)); putCat(c); } break;
    case 'open':
      // One tap opens the note (after a short wait, to tell it apart from a double-tap, which renames).
      if (!e.detail) go('#/c/' + id);
      else tapOrDouble('o:' + id, () => { if (route.v === 'menu') go('#/c/' + id); }, () => renameBox(liveCat(id)), true);
      break;
    case 'copy': copyName(el); break;
    case 'clearDone': clearDone(el.dataset.key); break;
    case 'newCat': newCat(); break;
    case 'importList': go('#/import'); break;
    case 'copyPrompt': copyPrompt(); break;
    case 'doImport': doImport(); break;
    case 'more': $('#moreMenu').toggleAttribute('hidden'); break;
    case 'mode': {
      const cc = liveCat(route.id), m = el.dataset.mode;
      $('#moreMenu').setAttribute('hidden', '');
      if (cc && modeOf(cc) !== m) { cc.mode = m; putCat(cc); toast(m === 'main' ? 'Shown on the main note again' : `Now a ${MODES[m].toLowerCase()}`); }
      break;
    }
    case 'delCat': $('#moreMenu').setAttribute('hidden', ''); deleteCat(liveCat(route.id)); break;
    case 'export': exportJSON(); break;
    case 'swdel': openSwipe = null; deleteCat(liveCat(id), true); break;
    case 'updateApp': updateApp(); break;
    case 'install': install(); break;
    case 'syncNow': if (sync) { sync.stopped = false; sync.run(); } break;
    case 'removeToken': removeToken(); break;
    // Tap a chip to add to it; tap the chip that's already selected (it shows ›) to open that list.
    case 'chip': if (id === sel && liveCat(id)) go('#/c/' + id); else { selectCat(id); inp.focus(); } break;
    case 'pick': pickSuggestion(liveCat(id)); break;
    case 'addFocus': $('[data-a=draft]', app)?.focus(); break;
    case 'hit': {
      const t = S.tasks.get(id);
      if (!t) break;
      if (t.doneAt) ls.set('cc:cat', true);
      highlight = id;
      go('#/c/' + t.categoryId);
      break;
    }
  }
});

document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.a === 'tick') {
    const t = S.tasks.get(el.closest('[data-id]').dataset.id);
    if (t) { t.doneAt = el.checked ? now() : null; putTask(t); if (t.doneAt) recur(t); }
  } else if (el.dataset.a === 'import') importJSON(el);
  else if (el.dataset.a === 'lockOn') { ls.set('lock', el.checked); if (el.checked) lockPicture().then(render); else render(); }
  else if (el.dataset.a === 'lockPic') saveLockPic(el);
  else if (el.dataset.a === 'impFile') {
    const f = el.files?.[0];
    el.value = '';
    f?.text().then(t => { importText = t.replace(/^\uFEFF/, ''); render(); }).catch(() => toast('That file could not be read'));
  }
  else if (el.dataset.a === 'idleLock') { ls.set('idleLock', el.checked); activeAt = now(); armIdle(); }
  else if (el.dataset.a === 'playInc') { const c = liveCat(route.id); if (c) { c.play = el.checked; putCat(c, true); } }
});

document.addEventListener('input', e => {
  const el = e.target, a = el.dataset.a;
  if (a === 'edit') {
    if (el.value.includes('\n')) el.value = el.value.replace(/\s*\n\s*/g, ' ');
    autosize(el);
    const t = S.tasks.get(el.closest('[data-id]').dataset.id);
    if (t && el.value.trim()) { t.text = el.value; putTask(t, true); } // empty text is never saved
  } else if (a === 'draft') {
    if (el.value.includes('\n')) el.value = el.value.replace(/\s*\n\s*/g, ' ');
    autosize(el);
    draft[route.id] = el.value;
  } else if (a === 'rename') {
    const c = liveCat(route.id), v = el.value.trim();
    if (c && v && !findCat(v, c.id)) { c.name = v; putCat(c, true); } // a name that's taken is only joined when you finish
  } else if (a === 'voice') {
    voiceText = el.value;
    if (!rec) ls.set('voice', voiceText);
  } else if (a === 'rules') {
    autosize(el);
    const c = liveCat(route.id);
    if (c) { c.rules = el.value.slice(0, 20000); putCat(c, true); }
  } else if (a === 'imp') {
    importText = el.value;
    $('#isum').textContent = importSummary(parseList(importText));
  } else if (a === 'q') {
    searchQ = el.value;
    $('#body').innerHTML = searchBody();
  } else if (el === inp) { updateSuggest(); syncSend(); }
});

document.addEventListener('keydown', e => {
  const el = e.target, a = el.dataset?.a;
  if (e.isComposing) return;
  if (!flashEl.hidden && e.key === 'Escape') return hideFlash();
  if (el === inp) return addKeys(e);
  if (a === 'imp' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); doImport(); return; }
  if (a === 'draft' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitDraft(true); return; }
  if (a === 'under' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitUnder(el, true); return; }
  if (a === 'under' && e.key === 'Escape') { under = null; render(); return; }
  if (a === 'edit') {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('[data-a=draft]', app)?.focus(); }
    else if (e.key === 'Backspace' && el.value === '') {
      // Backspace on an empty row removes it and jumps to the row above, like Keep.
      e.preventDefault();
      const t = S.tasks.get(el.closest('[data-id]').dataset.id);
      const prev = el.closest('li').previousElementSibling?.querySelector('textarea');
      const k = prev ? prev.dataset.k : 'add:' + route.id;
      if (t) { t.deleted = true; putTask(t); }
      focusEnd($(`[data-k="${CSS.escape(k)}"]`, app));
    }
    return;
  }
  if (a === 'rename' && e.key === 'Enter') { e.preventDefault(); el.blur(); return; }
  if (e.key === 'Escape' && searchQ != null) { searchQ = null; render(); return; }
  const typing = el.closest?.('input,textarea,select,[contenteditable]');
  if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'n' || e.key === '/')
    && route.v === 'main' && searchQ == null && !$('dialog[open]')) {
    e.preventDefault();
    inp.focus();
  }
});

let renameFrom = null; // the category's name when you started editing the title
document.addEventListener('focusin', e => { if (e.target.dataset?.a === 'rename') renameFrom = liveCat(route.id)?.name ?? null; });
document.addEventListener('focusout', e => {
  if (rendering) return;
  const el = e.target, a = el.dataset?.a;
  if (a === 'edit') {
    const t = S.tasks.get(el.closest('[data-id]')?.dataset.id);
    if (!t || t.deleted) return;
    const v = el.value.trim();
    const L = splitLink(v);
    if (!v) { t.deleted = true; putTask(t, true); renderSoon(); } // empty rows are discarded
    else if (L) { t.text = L.text; t.url = L.url; putTask(t, true); renderSoon(); } // a link pasted after the text hides behind it
    else if (v !== t.text) { t.text = v; putTask(t, true); }
  } else if (a === 'draft') commitDraft(false);
  else if (a === 'under' && under) commitUnder(el, false);
  else if (a === 'rename') {
    const c = liveCat(route.id), v = el.value.trim();
    if (!c) return;
    const other = v && findCat(v, c.id);
    if (other) mergeInto(c, other, renameFrom ?? c.name);
    else if (v !== c.name) el.value = c.name;
    renameFrom = null;
  }
  else if (el === inp) hideSuggest();
});

function commitDraft(keepFocus) {
  const cid = route.id, v = (draft[cid] || '').trim();
  if (!v || !liveCat(cid)) return;
  draft[cid] = '';
  createTask(cid, v, true);
  if (keepFocus) render(); else renderSoon();
}

// Keep the add bar above the on-screen keyboard (iOS Safari doesn't move fixed elements).
const vv = window.visualViewport;
if (vv) {
  const kb = () => {
    const h = Math.max(0, innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', (h > 60 ? h : 0) + 'px');
  };
  vv.addEventListener('resize', kb);
  vv.addEventListener('scroll', kb);
}
let rz;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(autosizeAll, 100); });
addEventListener('pagehide', saveSnap);

// ---------- sync ----------
function syncText() {
  const s = syncState;
  const wait = s && s.pending ? ` · ${plural(s.pending, 'change')} waiting` : '';
  const who = MOCK ? 'Test sync (pretend server)' : 'Sync';
  if (!s) return `${who}: connecting…`;
  if (s.auth) return 'That sync code was not accepted. Remove it and enter the right one.';
  if (s.offline) return `Offline${wait}. Changes will be sent when you're back online.`;
  if (!s.ok) return `Couldn't reach the server, will retry${wait}`;
  return `${who}: up to date, ${new Date(s.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}${wait}`;
}
async function startSync() {
  const [remoteMod, { SyncEngine }] = await Promise.all([import(MOCK ? './store-mock.js' : './store-remote.js'), import('./sync.js')]);
  sync = new SyncEngine({
    remote: MOCK ? new remoteMod.MockRemoteStore() : new remoteMod.RemoteStore(token),
    meta: store,
    getRecord: (k, id) => (k === 'c' ? S.cats : S.tasks).get(id),
    allKeys: () => [...[...S.cats.keys()].map(id => 'c:' + id), ...[...S.tasks.keys()].map(id => 't:' + id)],
    onPull: d => { if (merge(d, true).n) { chipsKey = ''; renderSoon(); } },
    onStatus: s => { syncState = s; const el = $('#syncStatus'); if (el) el.textContent = syncText(); },
  });
  pendingMarks.splice(0).forEach(([k, id]) => sync.mark(k, id));
  sync.start().catch(warn);
}

// ---------- boot ----------
lock(); // before the first frame, so nothing shows behind it
const snap = ls.get('snap', null);
if (snap) merge(snap);
render(); // first frame, from the local snapshot
store.load().catch(e => { warn(e); return { categories: [], tasks: [] }; }).then(d => {
  merge(d);
  if (!d.categories.length && S.cats.size) store.saveMany({ categories: [...S.cats.values()], tasks: allTasks() }).catch(warn);
  if (!S.cats.size) seed();
  loaded = true;
  chipsKey = '';
  render();
  if (lockEl.hidden) showFlash(); // when locked, the flashcard comes after you unlock
  if (syncOn()) startSync();
});

// ---------- updates ----------
// Keeper checks for a new version when opened and when you come back after 30 minutes away (one small request).
// A new version reloads by itself unless you're typing; then a toast offers the reload.
// "Update app" (☰ → App) clears only the saved app files and reloads. Notes are kept (they live in IndexedDB).
const SW = navigator.serviceWorker;
let swReg = null;
if (SW) {
  const hadController = !!SW.controller;
  addEventListener('load', () => SW.register('sw.js').then(r => { swReg = r; }).catch(warn));
  SW.addEventListener('controllerchange', () => {
    if (!hadController) return; // first install, nothing to update
    const busy = document.activeElement?.matches?.('input, textarea') || drag || $('dialog[open]');
    if (!busy) location.reload();
    else toast('Keeper was updated', () => location.reload(), 10000, 'Reload');
  });
  let away = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') away = now();
    else if (swReg && away && now() - away > 30 * 60000) swReg.update().catch(() => {});
  });
}
async function updateApp() {
  if (!navigator.onLine) return toast("You're offline. Try again when you're connected.");
  toast('Updating…');
  try {
    await swReg?.update();
    for (const k of await caches.keys()) await caches.delete(k);
  } catch (e) { warn(e); }
  location.reload();
}
