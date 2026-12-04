# Zealous Race Software

A browser-based race manager for cyclocross events, built for Zealous Racing × Iowa Bike Co.
It runs entirely in the browser: no server, no accounts, no data sent anywhere. Race data lives in a JSON
**race file** on your computer.

> Status: prototype, in active use for event planning.

## Features

| Tab | What it does |
|---|---|
| **Open/Import/Setup** | Three sections. **Import registrations:** import a BikeReg registration CSV (you pick the race date for each race day, then name the event) or load sample data. **Race file management:** open, save or download the race file, close the event, restore or clear browser backups. **Race setup:** event name and race-day dates. |
| **Riders** | All entries, with rider details (emergency contact), category and USAC license changes. Filter the list as you type (name, category, team, license or bib; Esc clears). **Add Rider** opens a dialog for day-of registrations with a license number and a suggested bib. Riders with no license number are on a **one-day license** (every racer needs a license); they are marked "one-day" and export with a blank license. |
| **Schedule** | Time slots and which races run in each. Add a race category (e.g. for day-of registrations) in the Unscheduled card. |
| **Bibs** | Enter the bib numbers you have (e.g. `100, 104, 108, 110-130`), then auto-assign in call-up order or set bibs by hand. **Export for labels** downloads a CSV (first name, last name, category, bib; race day on two-day events) sorted by bib, for printing bib pickup labels. |
| **Results** | Type the last two digits of a bib at the finish. Record places, DNF, DQ, DNS and DNP. Show and print results **By Category** or **By Time Slot** (every race in the slot in the order riders crossed the line, with category places). Print results or **export a USA Cycling results CSV**. |
| **Start sheets** | Call-up order per time slot, **By Category** or **By Points** (all races in the slot combined). Printable. |
| **Help** | Quick start guides with screenshots: **Race day** (open the race file, add riders, print start sheets, enter and print results, fix mistakes, saving) and **Before race day** (import, name and save, schedule, bibs, hand over the race file). Printable. |
| **Kiosk** | Full-screen results display that rotates through races, with a podium. |

### Event rules built in
- **Bibs:** a rider keeps one bib for every race that day, and a bib number goes to only one rider a day. The last two digits are unique within each time slot, so results can be entered by the last two digits. There is no limit per day; each time slot has a field limit of 99 riders.
- **Auto-assign** covers the whole race day, slot by slot in call-up order. If a slot has more than 99 riders or the bib numbers run out, the riders who registered last don't get a bib, and the app names them and says why.
- **Endings in use** (Bibs tab) shows every bib number for the selected time slot, from your bib list's lowest to highest number (100–199 with no list): in this slot, used in another slot today, last two digits taken in this slot, free, or not in your list.
- **Results entry:** if two entries still share the last two digits (for example, one rider in two races in the same time slot), the app asks which one finished.
- **Call-up order:** riders with CrossResults points (lower is better), then unranked riders by registration time, then day-of riders.

### Results keys
| Key | Result |
|---|---|
| `Enter` | Next finishing place |
| `F` | DNF |
| `Q` | DQ |
| `S` | DNS |
| `P` | DNP |

A bib ending that isn't in the selected time slot flashes the screen red for half a second, along with the red message. **Done: mark the rest DNS** marks every rider in the slot without a result as DNS.

### USA Cycling export
One row per rider per scheduled race, using the USA Cycling results template columns:
`Race Date, Race discipline, Race Category, Race Gender, Race Class, Race Age Group, Rider License, Rider First Name, Rider Last Name, Rider Place`.
Places are numbers for finishers. Status codes: **DNS 9996, DQ 9997, DNP 9998, DNF 9999**; riders with no result export as DNS.
The export window fills in category, gender, class and age group from each race name and lets you correct them.

## Saving your data

```mermaid
flowchart LR
  A[Any change in the app] --> B{Browser}
  B -->|Chrome / Edge on a computer| C[Saved to your race file<br/>about 0.25 s later]
  B -->|Safari, Firefox, others| D[Status bar counts changes<br/>you click Download race file]
  A --> E[Browser backup<br/>latest + snapshot every 5 min]
```

- **Chrome and Edge (desktop):** every change is written to the race file you chose, automatically. The status bar shows "Saved to … · just now".
- **Other browsers:** download a copy with **Download race file** (timestamped name, e.g. `Pella-CX-2026_11-21_1432.json`) and open it later with **Open race file…**. The status bar turns amber, then red, as changes wait to be downloaded, and the app reminds you after finishing a race or exporting results.
- **Browser backups** run in every browser: the latest version of each event plus a snapshot every 5 minutes (last 20 kept). They contain rider contact details, so use **Clear browser backups** when you're done with an event. Clearing browsing data deletes them.

## Install it and use it offline

The app is an installable web app (PWA):
- **Install:** in Chrome or Edge, click **Install app** on the Open/Import/Setup page (or the install icon in the address bar). In Safari, choose **File › Add to Dock**. It then opens from its own icon, in its own window.
- **With internet** it always loads the latest version (and refreshes its offline copy). If the network is slow, it switches to the offline copy after about 3 seconds.
- **Without internet** it loads its offline copy and everything keeps working, including saving to your race file, printing and the results export. An **Offline** badge appears in the header.
- The offline copy needs one visit with internet first. Opening `index.html` directly from disk doesn't support offline use or installing.
- Browser backups and remembered settings are kept separately for the website and the installed app, so pick one to use on race day. Your race file works with both.

## Running it

There is no build step. Serve the folder with any static web server:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Opening `index.html` directly from disk also works, but serving it is recommended: browsers only allow automatic file saving on secure pages (`https://` or `localhost`).

The site is published with GitHub Pages from the repository root; `CNAME` sets the custom domain.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page shell, styles, Content Security Policy |
| `app.js` | State, views for every tab, event rules, CSV import, the click/change dispatcher |
| `persist.js` | Race file autosave and manual mode, opening and validating race files, browser backups, status bar |
| `export.js` | USA Cycling results export, race dates, category guessing |
| `pwa.js` | Registers the service worker, Install app card, offline badge |
| `sw.js` | Service worker: network first, offline copy as fallback |
| `manifest.webmanifest`, `icons/` | App name, colours and icons for installing |
| `fonts/` | Self-hosted Barlow font (SIL Open Font License, see `fonts/OFL.txt`) |

## Race file format

```json
{
  "app": "zealous-race",
  "version": 1,
  "savedAt": "2026-11-21T14:32:00.000Z",
  "data": {
    "eid": "…", "type": "Cyclocross",
    "all": [ { "id": 1, "name": "Alex Moreno", "cat": "Men Cat 4", "bib": 101, "place": 1, "…": "…" } ],
    "allSlots": [ { "id": 22, "time": "09:00", "day": "", "cats": ["Men Cat 5"] } ],
    "pool": [100, 101], "inv": "100-150", "dates": { "": "2026-11-21" },
    "exp": { "disc": "CX", "cats": {} }, "cuBy": { "22": "pts" },
    "hist": [], "off": [], "seeded": [""], "id": 32, "sec": null
  }
}
```

Files are treated as untrusted when opened: every field is checked and normalised, and files that aren't valid race files are refused. Race files from older gravel events open with cyclocross rules, and the app warns about riders who share bib endings.

## Security and privacy
- Nothing leaves the browser: the Content Security Policy blocks network requests, external scripts and inline script.
- All text from CSV files and race files is escaped before display.
- Rider personal data (licenses, emergency contacts) is stored only in your race files and this browser's backups.

## Browser support
| | Chrome / Edge (desktop) | Safari, Firefox | iPad / phones |
|---|---|---|---|
| All features | ✅ | ✅ | Not designed for |
| Automatic saving to a file | ✅ | Manual download | — |
| Browser backups | ✅ | ✅ (Safari may delete after ~7 days without a visit) | — |
