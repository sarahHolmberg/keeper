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
  **Clear all** (next to "Completed items") deletes every completed task there: on the main note that's all
  categories, in a category note just that one. "Undo" appears for 8 seconds.
- **×** deletes a task. "Undo" appears for 5 seconds.
- **Now:** the top task of the main note is the one to do now. It's shown bigger and stays in the middle of the screen
  while the rest of the list scrolls past behind it. Tick it and the next one takes its place.
- **Lock screen** (☰ menu): switch it on and upload a picture. Each time you open Keeper (or come back after a minute
  away) the picture shows on black, at its own size, and nothing else works until you tap the screen 5 times in a row.
  The picture stays on that device only.
- **Flip button** (next to 🔍): turns the main note over to show every category's Rules of thumb and every flashcard together, to read
  while you add tasks. Tap a category name there to open it; tap the flip button again to see your tasks.
- **▶ Play** (main note, top): reads all your Rules of thumb aloud with the phone's own voice (works offline).
  Tap ■ to stop. To leave a category out, open its Rules of thumb and switch off “Read aloud with ▶”.
- **＋ chip** (start of the category chips at the bottom): name a new category and start adding to it straight away.
- **Links behind text:** write some text and paste a link after it (`My CV https://…`). Only "My CV" shows; tap it to
  open the link. Works in every list, the add bar and Import list. In a category list the 🔗 next to it changes, opens
  or removes the link. A task that is only a link keeps a copy button. Links in Rules of thumb copy when tapped.
- **Spotlight** (computer and phone): everything is blurred except an oval around the mouse, or your finger on a phone.
  When it rests, the oval shrinks until all is blurred (while you're typing it stays on the text box instead). On the
  opening flashcard only the word to tap next is clear. Hold 🔍 for 3 seconds to turn it off (or back on).
- **Voice → tasks** now also works on iPhone and iPad (Safari).
- **On a computer:** after 5 minutes without using the mouse or keyboard, Keeper goes completely black; click 5 times to
  get back in (switch: ☰ → Lock screen). On the flipped (Rules of thumb) side there's **Record tasks by voice**
  (Chrome/Edge): speak, stop, then **Send to ChatGPT** opens ChatGPT with a prompt that sorts what you said into your
  categories. Copy its answer, click **Paste answer in Import list**, paste, and import.
- **Add under a title** (standalone lists): tap the + on a title to type tasks straight under it; Enter adds the next.
  When tasks under a title are completed, the title shows ↶ with a number: tap it to bring them all back (Undo for 8 s).
- **Category chips** (bottom bar): tap one to add to it; tap the selected one again (it shows ›) to open that list.
  The + stays put at the left while you scroll the chips.
- **Recurring tasks:** end a task with `*` (e.g. `Stretch *`); the `*` is hidden on the main note. Tick it and the next
  task takes its place; as soon as you tick another task in that category, it comes back to its old spot.
  "Clear all" never removes recurring tasks.
- **Tap a category label** (e.g. "• Cooking") to open that category note, where you can drag a task by its ⋮⋮ grip
  to change its order (the main note follows it), edit text, add items
  with "+ List item" (Enter adds another), rename the note, or delete it (⋮ menu).
- **☰ menu:** hold a category for a moment and drag it up or down to change its priority (higher = shown first).
  Drop it onto another category to combine them: all tasks end up together under the name of the one you dragged
  (Undo for 8 seconds). The − n + sets how many tasks each one gives per round. Also: add a new category, import a list,
  and **Export / Import JSON** as a backup.
- **Swipe a category left** in the ☰ menu to delete it, like on an iPhone: a short swipe shows a red Delete button,
  a long swipe deletes it straight away. No confirmation; Undo is offered for 8 seconds.
- **Titles in standalone lists:** write a line in ALL CAPITALS (e.g. "SHOPPING") and it becomes a title. Tap its arrow
  to fold away or show the tasks under it (up to the next title). Dragging a title moves its tasks with it.
- **🔍 search** finds tasks in every category, open or completed.

- **List types:** in a category note, ⋮ → *This list is a…*: **Main note** (default, feeds the main note),
  **Standalone list** (a normal checklist that never appears on the main note), or **Flashcard list** (reminders and
  motivational messages, no checkboxes, not on the main note). Each time you open Keeper, or come back after a minute
  away, one flashcard fills the screen. Tap each word in order (0.4 s apart) to read it through; then it closes.
- **Rules of thumb:** in every category note, tap **Rules of thumb** to show or hide your own guidelines for that
  category above its checklist. Type in the box; it saves and syncs like everything else.
- **Import list:** ☰ → **Import list**. Tap **Copy prompt for AI**, paste it into your AI with your own list,
  then paste the AI's answer into the box and tap **Add tasks** (Ctrl/Cmd+Enter on a computer). Format: a line
  `# Category`, then one task per line. Categories that don't exist yet are created. Undo is offered for 8 seconds.
- **Install on iPhone/iPad:** ☰ menu → **Add to Home Screen** shows the steps for your device (on Chrome for
  computers it opens the install window directly). Installed, it opens like an app, works offline, and iOS won't clear its data.
- **Sync between devices:** ☰ menu → enter your sync code once on each device. Changes are sent a couple of seconds
  after you stop typing (and right away when you leave the app), and each device picks up the others' changes when you
  open it or come back to it. There is no timed checking in the background, to save Netlify credits.

## Putting it on Netlify (one time)

1. In Netlify: **Add new project → Import an existing project → GitHub →** choose `keeper`. The settings are read
   from `netlify.toml` (publish folder `public`, functions in `netlify/functions`), so leave the build fields as they are.
2. **Project configuration → Environment variables → Add a variable:** key `KEEPER_TOKEN`, value: a long password you
   make up (this is your sync code). Then **Deploys → Trigger deploy** once so the function sees it.
3. **Project configuration → Build & deploy → Branches and deploy contexts:** set *Branch deploys* to **None** and
   *Deploy previews* to **None**. (`netlify.toml` also skips any build that isn't production, as a second safety.)
4. Open the site, ☰ → enter the sync code. Do the same on your other devices.

## For developers

Plain HTML, CSS and JavaScript modules. No framework, no build step, no dependencies in the app.

All app files live in `public/` (that's what Netlify publishes). The server part is `netlify/functions/sync.mjs`.

| File | What it does |
|---|---|
| `index.html`, `styles.css` | The page and its look (dark, Keep-style note card) |
| `app.js` | Start-up, in-memory state, routing (`#/`, `#/c/<id>`, `#/menu`), drawing the screens |
| `fill.js` | The fill algorithm (pure function) |
| `store-local.js` | IndexedDB storage on the device (source of truth) |
| `store-mock.js` | Pretend server for testing sync (`?mock=1`) |
| `store-remote.js` | Talks to the Netlify sync function (sync code sent as `Authorization: Bearer …`) |
| `sync.js` | Sync engine: outbox, send/fetch in one request, newest-edit-wins merge |
| `../netlify/functions/sync.mjs` | Server: `GET`/`POST /api/sync`, stores everything in one Netlify Blob, checks `KEEPER_TOKEN` |
| `sw.js` | Service worker: caches every file so the app works offline |

Run the app alone (no sync server):

```bash
cd public && python3 -m http.server 8080
```

Run it with the sync server, exactly as on Netlify, without spending credits (needs the Netlify CLI and `npm install`):

```bash
KEEPER_TOKEN=pick-a-test-code npx netlify dev
``` Run the tests (Node 20+):

```bash
npm test
```

**Testing sync without a server:** open `http://localhost:8080/?mock=1&device=A` in one tab and
`http://localhost:8080/?mock=1&device=B` in another. Each `device` has its own local data; both talk to the same
pretend server (stored in this browser), which adds 150–400 ms of delay and fails about 5% of requests.
Changes show up in the other tab when you switch to it. The ☰ menu shows sync status.

**Releasing a change:** bump `VERSION` in `sw.js`. Installed copies check for a new version when opened (and after
30 minutes away) and reload by themselves unless you're typing. ☰ → **Update app** forces it: it clears only the saved
app files and reloads; notes are kept.

Notes on choices the spec left open:

- Starter categories have fixed ids (`starter-work`, …) so two fresh devices don't create duplicates when they sync.
- Categories carry an extra `color` number (index into a fixed palette) so each keeps its color.
- The server filters `since` by when *it* received a record, not by the record's `updatedAt`, so an edit made
  offline (with an older timestamp) is never missed.
- `POST /api/sync` also accepts `since` and returns the changes after it, so sending and fetching is one request.
- Saves from two devices at the same moment can't overwrite each other: the server only writes if nobody else wrote
  since it read, and otherwise retries (Netlify Blobs `onlyIfMatch`).
- No 60-second polling (the spec asked for it, but Netlify credits are limited): the app syncs on open, on coming back
  to it, when the network returns, and after edits.
- A small copy of the data is kept in `localStorage` so the very first frame can draw before IndexedDB answers.

Budget: about 17 KB gzipped for all shipped HTML, CSS and JS (limit 30 KB). Lighthouse (mobile): Performance 100,
Accessibility 100, Best Practices 100.
