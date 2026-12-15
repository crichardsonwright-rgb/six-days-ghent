# Six Days of Ghent: Godot front end

A Godot 4.8 project that draws and plays the game's Madison in 3D. The race itself is run by the game's own
engine, taken unchanged from the game page (`web/sim.js`); Godot does the hall, riders, cameras, controls and HUD.

- `scripts/geo.gd` track shape (same numbers as the engine), `track.gd` the hall, `rider.gd` rider and bike,
  `hud.gd` everything on screen, `main.gd` the game flow, cameras and the link to the engine.
- `web/bridge.js` the door between engine and Godot: `SD.create`, `SD.tick`, `SD.slow`, `SD.press`.
- `tools/extract_engine.py GAME_HTML web` refreshes `web/sim.js` and the race rules from the game page after an engine change.
- `tools/make_replay.js` records an all-AI race for the desktop preview (the engine is JavaScript, so it only runs live in a browser build).
- `tools/webtest.py` plays the browser build in headless Chrome and checks the controls reach the engine.

Build for the browser: Godot > Project > Export > Web (single-threaded), or
`godot --headless --path . --export-release Web build/web/index.html`. The files must be served by a web server (GitHub Pages is fine).

Keys: W/S effort, A/D steer, Space sprint, R call a change, X hand sling, click then mouse to look round (right click or V re-centres),
C camera, P pause, F full screen.
