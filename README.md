# Keeper

A notes app with one main note that fills itself.

You write tasks into **category notes** (Work, Social, Cooking, …). When you open the app you only see the
**main note**, which takes tasks from the category notes in priority order: the category at the top of the
list goes first, and each category gives as many tasks per round as its number says.

Example: Social (takes 3) is above Cooking (takes 2), so the main note shows
3 Social, 2 Cooking, 3 Social, 2 Cooking, … until every open task is shown. A category that runs out is skipped.

## Using it

- **Add a task:** type in the bar at the bottom and press Enter. It goes into the highlighted category.
  Tap a different chip to switch, or type `#coo` and press Tab or Enter to pick Cooking without leaving the keyboard.
  On a computer, press `n` or `/` from anywhere to start typing.
- **Tick a task** to move it to "Completed items". Untick it to put it back in its place.
- **×** deletes a task. "Undo" appears for 5 seconds.
- **Tap a category label** (e.g. "• Cooking") to open that category note, where you can edit text, add items
  with "+ List item" (Enter adds another), rename the note, or delete it (⋮ menu).
- **☰ menu:** move categories up or down (higher = shown first), change how many tasks each one gives per round
  (− n +), add a new category, and **Export / Import JSON** as a backup.
- **🔍 search** finds tasks in every category, open or completed.

**Install on iPhone/iPad:** open the site in Safari (or Chrome), tap Share → *Add to Home Screen*.
Installed, it works offline and iOS won't clear its data. Until sync exists (Phase 2), use Export JSON now and then as a backup.

## Status

Phase 1 is done: everything works on the device itself, offline, and syncing is built and tested against a
pretend server. Phase 2 (the real Netlify server, so phone and computer share notes) is next.

## For developers

Plain HTML, CSS and JavaScript modules. No framework, no build step, no dependencies.

| File | What it does |
|---|---|
| `index.html`, `styles.css` | The page and its look (dark, Keep-style note card) |
| `app.js` | Start-up, in-memory state, routing (`#/`, `#/c/<id>`, `#/menu`), drawing the screens |
| `fill.js` | The fill algorithm (pure function) |
| `store-local.js` | IndexedDB storage on the device (source of truth) |
| `store-mock.js` | Pretend server for testing sync (`?mock=1`) |
| `sync.js` | Sync engine: outbox, push, pull, newest-edit-wins merge |
| `sw.js` | Service worker: caches every file so the app works offline |

Run it locally:

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080. Run the tests (Node 20+):

```bash
npm test
```

**Testing sync without a server:** open `http://localhost:8080/?mock=1&device=A` in one tab and
`http://localhost:8080/?mock=1&device=B` in another. Each `device` has its own local data; both talk to the same
pretend server (stored in this browser), which adds 150–400 ms of delay and fails about 5% of requests.
Changes show up in the other tab when you switch to it, or within 60 seconds. The ☰ menu shows sync status.

**Releasing a change:** bump `VERSION` in `sw.js`, or installed copies keep the old files. The new version
loads on the next open after that.

Notes on choices the spec left open:

- Starter categories have fixed ids (`starter-work`, …) so two fresh devices don't create duplicates when they sync.
- Categories carry an extra `color` number (index into a fixed palette) so each keeps its color.
- The pretend server filters `since` by when *it* received a record, not by the record's `updatedAt`.
  The Netlify function should do the same, otherwise an edit made offline (with an older timestamp) could be missed.
- A small copy of the data is kept in `localStorage` so the very first frame can draw before IndexedDB answers.

Budget: about 17 KB gzipped for all shipped HTML, CSS and JS (limit 30 KB). Lighthouse (mobile): Performance 100,
Accessibility 100, Best Practices 100.
