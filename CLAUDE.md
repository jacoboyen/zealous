# CLAUDE.md

Guidance for Claude (and other contributors) working in this repository. See `README.md` for what the app does.

## The project in one paragraph
A static, single-page race manager for cyclocross events (gravel support was removed; don't reintroduce event-type branching). Plain HTML/CSS/JS with **no build step,
no framework, no dependencies, no backend**. Served from the repo root by GitHub Pages (`CNAME` holds the custom
domain). Everything must keep working offline and with the page opened over `http://localhost` or from disk.

## Architecture

Scripts load in this order (`index.html`): `app.js` → `export.js` → `pwa.js` → `help.js` → `persist.js`. They are classic scripts sharing
globals; later files extend earlier ones.

- **`app.js`**: the state object `S`, the views (`V[tab]()` return HTML strings), event rules, CSV import, and the
  action dispatcher `ACT`.
  - `S.all` holds every rider entry; `S.riders` is a getter filtered by the race-day filter (`S.off`). `cats()` is the riders' categories plus those added on the Schedule tab (`S.xcats`, `{cat,day}`). `S.allSlots` / `S.slots` work the same way.
  - `draw()` re-renders everything from `S`. **Every state change ends in `draw()`** (usually via `msg()`).
  - Exception: typing in the Riders filter (`S.rq`) re-renders only the list (`#rl`, `riderList()`) so the box keeps focus. The add-rider dialog (`S.add`) shows errors in `#aerr` without a redraw so typed values are kept.
- **`export.js`**: USA Cycling results CSV, the bib labels CSV (`labelsGo`, Bibs tab), race dates (`S.dates`, asked for on the import confirm step and editable in the export window), category guessing, the export window (`S.xp`).
  Wraps `draw` to run `xpCheck()` while the export window is open.
- **`help.js`**: the Help tab (quick start guides, `HELP`), screenshots in `help/` (WebP). When the UI changes, update the guide text and retake the affected screenshot.
- **`pwa.js`** + **`sw.js`**: installable app and offline support. `sw.js` is network first (3 s timeout), falling back to
  the cache, and keeps the cache fresh from every successful response. **When you add a file the app loads, add it to
  `FILES` in `sw.js`** (and bump `VERSION` if you need to force a fresh cache). `manifest.webmanifest` and `icons/` hold the install metadata.
- **`persist.js`**: race file saving and opening, browser backups (IndexedDB), the status bar (`#sv`), the
  Open/Import/Setup cards. `draw()` calls `afterDraw()`, which compares `dataStr()` with the last saved data and saves if it changed.
  - `FS` = File System Access API available (Chrome/Edge desktop): real-time save to a file handle.
  - Otherwise **manual mode** (`MS`): change counter, Download race file, Open via `<input type=file>`, reminders.
  - Loads last and runs the initial `draw()`.

## Rules that must not be broken

### Security (Content Security Policy in `index.html`)
- **No inline JavaScript.** No `onclick=`/`onchange=` attributes, no `<script>` blocks, no `eval`/`new Function`,
  no external scripts, styles or fonts. Network requests are blocked (`connect-src 'none'`); only `worker-src 'self'` and `manifest-src 'self'` are added for the offline worker and manifest.
- **Interactive elements use the dispatcher:** `data-click="name"`, `data-change`, `data-input` or `data-keydown`, plus
  `data-id` / `data-i` / `data-v` etc. for arguments. Register the handler in `ACT.click` / `ACT.change` / … .
  Other files add theirs with `Object.assign(ACT.click, {...})`.
- **Escape all text** that came from a CSV, a race file or the user with `esc()` before putting it in HTML,
  including inside attributes. Attributes are always double-quoted.
- **CSV output:** text cells starting with `= + - @` get a leading `'` (formula injection); see `cell()` in `export.js`.
- **Untrusted keys:** objects keyed by imported strings (category names, race days) must not allow `__proto__`
  tricks. Use `obj()` (persist.js) when reading files and `own()` / `has()` (export.js) when writing and reading.

### Adding state that should be saved
1. Add the key to `KEYS` in `persist.js` (what goes into the race file).
2. Validate and normalise it in `unpack()`. Assume the file is hostile: check types, ranges and lengths, and drop
   unknown values. Old files without the key must still open.
3. Reset it in `reset()` (persist.js) and in `sample()` (app.js) if it belongs to an event.
4. UI-only state (open dialogs, selected slot, messages) stays out of `KEYS`, and `apply()` clears it.
5. Per-browser conveniences (e.g. the remembered call-up and results-view preferences) go in `localStorage`, always wrapped in
   `try/catch`, and the app must work when storage is blocked.

### Saving behaviour
- Saving is triggered by data changes, never by navigation. Switching tabs must not write the file or count as a change.
- File pickers must open **synchronously inside the click handler** (browsers require a user gesture), so don't put
  `await` before `showSaveFilePicker` / `showOpenFilePicker` / `input.click()`. `detach()` is synchronous for this reason.
- Each write captures its file handle and data when queued (`write()` / `writeTo()`); keep it that way so switching events can't mix files.
- **Chromium bug:** reading a stored `FileSystemFileHandle` back from IndexedDB crashes in incognito-style storage.
  The page reads only `recentName` at startup; the handle is read only when the user clicks **Reopen**.

## Conventions
- Code style is dense: short names, template-literal views, one-line functions. Match the surrounding style
  rather than reformatting files. Add a comment only for non-obvious *why*.
- User-facing text: short, plain, active voice, no jargon ("Download race file", not "Export JSON blob").
- Colours are CSS variables in `:root` (`--navy`, `--teal`, `--ac`, …). Message styles: `.msg.ok`, `.msg.wa`, `.msg.er`.
- Elements that shouldn't print get `noprint`.
- Printed results and start sheets use `sheet()` (app.js): the race heading is repeated as a `thead` row (`.shd`, print only) so it prints on every page, and tables may split across pages (rows don't). Don't put `break-inside:avoid` on cards: a table taller than a page then leaves page 1 blank. Start sheet tables (`.ss`) get tighter print spacing; keep font sizes unchanged.
- `S.type` is always `'Cyclocross'` for an open event (kept for race file compatibility; `hasEvent()` uses it). Old gravel files are converted in `unpack()`.
- **Bib rules** live in the helpers at the top of app.js (`FIELD`, `slotOf`, `slotsFor`, `slotEnds`, `clash`): one bib per rider per day, a number used by one rider a day, last two digits unique per time slot, at most `FIELD` (99) riders with bibs per slot, no daily limit. `auto()`, `setBib()`, `sugBib()` and `saveRider()` must all go through them.
- **Event name** (`S.name`) is asked for right after a new event is imported (the save picker opens from that click) and edited in Race setup. It names the race file, the downloads and the export, and shows in the page header (`.ph`, printed) and the kiosk header. Use `safeName()` for file names.
- **License:** a rider with no license number (`r.lic` blank) is on a one-day license (`oneDay()`); entered numbers are digits only (`licIn`, `licOk`) and apply to all of that rider's entries that day. The results export leaves the license blank for them.
- Rider `place` is a number, `''` (no result) or one of `DNF` `DNP` `DNS` `DQ`. The sort order lives in `rk()` / `ST` in app.js.

## Testing
There is no test suite in the repo yet. Changes have been verified with throwaway Playwright scripts. When testing:
- Serve the repo with `python3 -m http.server 8102` and drive the **real UI** (clicks, typing, key presses), not internal functions.
- Use `chromium.launchPersistentContext(dir)`. The default incognito-style context triggers the Chromium
  file-handle crash described above.
- Replace `showSaveFilePicker` / `showOpenFilePicker` with handles from the browser's private test filesystem
  (`navigator.storage.getDirectory()`). They are real writable handles, so the saved file can be read back and compared with the app.
- Manual mode: delete `window.showSaveFilePicker` and `window.showOpenFilePicker` in an init script.
- Regression check: run the same UI script against `main` and the branch, then compare `S`, `#m`, `#v` text after
  every step; explain every difference.
- Also check: no page errors, no Content Security Policy violations, no outside requests.
- Native file dialogs and Safari/Firefox can't be tested here; say so when reporting.

## Workflow
- Branch from the latest `main`; open a pull request; the owner merges. Don't push to `main`.
- PR descriptions: Summary, Notes (decisions, limitations), Testing (what was actually run, with counts).
- Before building a larger feature, ask the owner the questions whose answers change the design.
- The owner prefers direct, concise answers, and screenshots or visuals where they help.
