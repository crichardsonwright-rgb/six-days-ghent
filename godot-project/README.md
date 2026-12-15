# Six Days of Ghent: Godot front end

A Godot 4.8 project that draws and plays the game in 3D (so far: the event menu, the Madison, the points race, the scratch race and the elimination). The race itself is run by the game's own
engine, taken unchanged from the game page (`web/sim.js`); Godot does the hall, riders, cameras, controls and HUD.

- `scripts/geo.gd` track shape (same numbers as the engine), `track.gd` the hall, `rider.gd` rider and bike,
  `hud.gd` everything on the play view and the results, `menu.gd` the menus (the app's own wording), `main.gd` the game flow, cameras and the link to the engine.
- `web/bridge.js` the door between engine and Godot: `SD.create`, `SD.tick`, `SD.slow`, `SD.press`, `SD.menu`. The words on the view (status of each team, the race line, the next-sprint label, the result) are the app's own rules, copied into the bridge.
- `tools/extract_engine.py GAME_HTML web` refreshes `web/sim.js` and the race rules from the game page after an engine change.
- `tools/make_replay.js SECONDS SKIP [human|ai] [event] [back]` records a race for the desktop preview (the engine is JavaScript, so it only runs live in a browser build).
- `tools/webtest.py [points|scratch|elim|madison]` plays the browser build in headless Chrome: through the menus, the keys, the finish, the results and Race again; pictures in /tmp/web_*.png. `elim` rides to the last two, then starts again and is eliminated early.
- Adding `?start=points` to the link starts that event at once (a test door).
- To switch on the next event, add its key to `BUILT` in `scripts/menu.gd` once the HUD shows everything the app shows for it.

Build for the browser: Godot > Project > Export > Web (single-threaded), or
`godot --headless --path . --export-release Web build/web/index.html`. The files must be served by a web server (GitHub Pages is fine).

Keys: W/S effort, A/D steer, Space sprint, R call a change, X hand sling, click then mouse to look round (right click or V re-centres),
C camera, P pause, F full screen.
