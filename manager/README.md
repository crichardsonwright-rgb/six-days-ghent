# Six-Day Manager

A management game on top of the race engine: you run a team through a winter of six six-day meetings, from London to Ghent. It is a separate page, `manager.html`, with the game underneath so any race can be ridden by hand. The app itself (`index.html`) does not load it.

Play: https://crichardsonwright-rgb.github.io/six-days-ghent/manager.html

## How it is built
`python3 tools/build.py` builds the game, then builds `manager.html` from the same game page, so the two always share one engine. The manager never edits the engine or the game: `manager/make_manager.py` adds three things to a copy of the game page (the plug-in script after the engine, the manager's stylesheet, the manager itself).

| Folder | What is in it |
|---|---|
| `src/tap.js` | How the manager reaches the engine: through `SIM.plugins` (engine API 1), or by wrapping `SIM.createRace` on an older engine |
| `src/data1.js`, `data2.js` | Sponsors, rival teams, cities, names, traits, staff, the base, dilemmas, the newspaper |
| `src/model1.js`, `model2.js` | Riders, sponsors, signing, a meeting night by night, money, the turn of the winter |
| `src/season.js` | Form cycle, season plan, summer block, rival squads, budgets and plans |
| `src/goals.js` | Rider goals and how they steer the race AI |
| `src/bridge.js` | Making a race, writing the field over it, reading the result |
| `src/ui1.js`, `ui2.js`, `ride.js`, `style.css`, `page.html` | Screens, race viewer, riding a race in the game underneath |
| `test/contract.js` | Run by every build: stops the build if the engine no longer offers what the manager uses |
| `test/fuzz.js` | 40 random careers on a quick stand-in for the engine |
| `test/bot.js`, `test/peaks.py` | Scripted managers playing whole winters on the real engine, and a table of places by team size |

## What the manager needs from the engine (API 1)
`SIM.API`, `SIM.plugins.create`, `SIM.createRace`, `SIM.step`, `SIM.eventResult`, `SIM.derive`, `SIM.standings`, `SIM.STAT_KEYS` (the eleven stats), `SIM.gameRules`; on a race: twelve `teams`, each with two `riders` with `stats`, and `ai.aggr`, `ai.attMul`, `ai.contest`; `sprintResults` and `moveLog`.

If a change to the engine changes any of these, bump `API` in the engine and update `manager/` (and the `API` in `test/contract.js`) in the same commit. If the build stops with "MANAGER CONTRACT FAILED", the message says what is missing.

## Tests
- `node manager/test/contract.js` (runs with every build)
- `node manager/test/fuzz.js`
- `node manager/test/bot.js seasons=2 seed=11` (real engine, a few minutes); `fast=1` for the quick stand-in; `plan=split`, `rp=0` for other set-ups
- `python3 manager/test/peaks.py "label=runs/*.out"` to tabulate bot runs

Design notes, balance runs and the full spec are in the Claude project ("Six-Day Manager - spec and build notes", "Season plan, form cycle and sponsor markets").

## The app: `six-day-manager/`
Built by `python3 manager/make_app.py`, which `tools/build.py` runs last. Do not edit `six-day-manager/` by hand.
- **After any Godot export copied into `godot/`, run `make_app.py` as well**: `sw.js` holds a fingerprint of every file, Godot's included, and refuses a file that does not match. The build stops if the Godot version has an older race engine than `index.html`.
- `app/app.js` rides a race: it opens `race.html` (Godot's own page plus the manager's side) in a frame, made for each race and thrown away after it. It also holds the install button and the offline messages.
- `app/race.js`, inside the frame: `window.MGR`, which Godot's `bridge.js` and `main.gd` look for, and the card before the start. The riders are written over the field with the frame's own engine, because `SIM.derive` gives the two-part sprint only after a race made with `jump`.
- `app/sw.js`: everything (about 34 MB) is kept on the device and served from there. A new version downloads beside the old one, only the files that changed, and is taken up the next time the app opens.
- The career uses the same save as `manager.html` in the same browser.
- `python3 -B manager/test/apptest.py [screens|ride|offline|tt]`: the app on a pretend phone.
