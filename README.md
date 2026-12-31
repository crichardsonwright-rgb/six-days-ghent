# Six Days of Ghent

A race simulation of the Six Days of Ghent track meeting. Play it at https://crichardsonwright-rgb.github.io/six-days-ghent/

On a phone, open the link and add it to your home screen to play full screen in landscape.

The opening screen asks for **Single player** (your team against eleven others: one event or the full Six Days) or **Multiplayer**.

## Two players
Open the game on two phones and choose Multiplayer. One taps **Host** and reads out the four-letter code; the other types it in and taps **Join**. The host picks the mode and starts the race.
- **Co-op:** one team, one rider each. The racing rider steers, sets the effort, sprints and gives the sling; the resting rider sees the race from above with the placings, and taps Drop in to call the change.
- **Head to head:** a team each, both riders in turn, as in one-player.
- **Practice:** co-op on an empty track, to practise changeovers with the new hand sling: the resting rider is ridden too, and the sling starts when the two riders line up.

## Changeover sandbox
https://crichardsonwright-rgb.github.io/six-days-ghent/sandbox.html is a practice page for a new hand-sling mechanic: an empty track, one team, and both riders ridden by hand (one player or two linked devices). A settings panel changes the parameters live. It is built by `tools/sandbox/make_sandbox.py`. The same script with `--app` adds the Practice multiplayer mode to `index.html` (run it on a game page that does not have practice in it yet).

## Single player
Choose a single event, or a multi-event programme: **One Night at the Six** (the final night, in a short version of about an hour or at full length), or the Six Days with short or full-length nights. After each race a results screen offers the next race or **Save and quit**; a saved race is loaded from the opening screen.

## Settings
Settings and controls (opening screen, or pause): crashes, phone layout, and **tilt steering** for phones (off by default).

## Building
`python3 tools/build.py` builds `index.html`, `sandbox.html` and `tilt.html` from `tools/base/game.html`.
It also builds `manager.html`, the Six-Day Manager (a separate page, see `manager/README.md`), and stops if the race engine no longer offers what the manager uses.

## Six-Day Manager
https://crichardsonwright-rgb.github.io/six-days-ghent/manager.html is a management game on top of the race engine: a team through a winter of six meetings, with sponsors, squads, a season plan and form peaks. Any race can be ridden by hand. It is not part of the installed app.

## Six-Day Manager app (phone, offline)
https://crichardsonwright-rgb.github.io/six-days-ghent/six-day-manager/ is the manager as an app that installs to a phone and plays with no connection; its races are ridden in the Godot version, tilt included. Built by `manager/make_app.py` (run by `tools/build.py`). See `manager/README.md`.

## Godot version (trial)
https://crichardsonwright-rgb.github.io/six-days-ghent/godot/ is a laptop trial of the Madison with a 3D view made in Godot 4.8. The race is run by the same engine as the game, copied unchanged out of `index.html`; Godot draws it. `godot/` is the built page, `godot-project/` the Godot project (see its README). After an engine change, run `python3 godot-project/tools/extract_engine.py index.html godot-project/web` and export again.
