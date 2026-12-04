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
