# Six Days of Ghent: Godot front end

A Godot 4.8 project that draws and plays the game in 3D (the event menu, all seven events, the programmes, and two-player head to head). The race itself is run by the game's own
engine, taken unchanged from the game page (`web/sim.js`); Godot does the hall, riders, cameras, controls and HUD.

- `scripts/geo.gd` track shape (same numbers as the engine), `track.gd` the hall, `rider.gd` rider and bike,
  `hud.gd` everything on the play view and the results, `menu.gd` the menus (the app's own wording), `main.gd` the game flow, cameras and the link to the engine.
- `web/bridge.js` the door between engine and Godot: `SD.create`, `SD.tick`, `SD.slow`, `SD.press`, `SD.menu`. The words on the view (status of each team, the race line, the next-sprint label, the result) are the app's own rules, copied into the bridge.
- `tools/extract_engine.py GAME_HTML web` refreshes `web/sim.js` and the race rules from the game page after an engine change.
- `tools/make_replay.js SECONDS SKIP [human|ai] [event] [back]` records a race for the desktop preview (the engine is JavaScript, so it only runs live in a browser build).
- `tools/webtest.py [points|scratch|elim|madison]` plays the browser build in headless Chrome: through the menus, the keys, the finish, the results and Race again; pictures in /tmp/web_*.png. `elim` rides to the last two, then starts again and is eliminated early.
- Two players, head to head (the Multiplayer tile): one laptop hosts and runs the race, the other joins with the four-letter code and draws the race from what the host sends (the frame array, the slow words, the static info), each for its own team. The link is in `web/bridge.js` (PeerJS, fetched from unpkg when the page opens; with `#local` on the end of the address two tabs of one browser link up instead). Co-op and Practice are not built yet.
- `tools/webtest_mp.py` plays head to head on two pages over the `#local` link: Host, Join, both riding, R and X from the guest, pause from either side, results, Race again, a drop-out and coming back, an elimination where the host goes out first. `tools/webtest_peer.py` does a shorter run over the real PeerJS link with a PeerJS server on the same machine (see the top of the file for what it needs).
- The tutorial (the Tutorial tile, and "Tutorial lessons" on a linked host's Multiplayer screen): eleven lessons in `web/bridge.js` (`LESSONS`: the text, the race options, where the rider is put, and the tasks, each a test run after every engine step by `tutTrack`). Six on the basics, then five on tactics (`sect: 'tactics'`, behind the Tactics tile on the lesson list). A lesson is an ordinary race; nothing in the engine is changed. In the lessons marked `script` (taking a lap and the five tactics) the bridge rides the other riders itself (`pupStep`: each scripted team is flagged as a ridden team with `follow` set, and gets its effort, line and sprint before every step), so an attack, a rotation or a stalled group happens when the lesson needs it. A task can end on a pause with lines to read (`pause`; `SD.tutGo()` carries on). `scripts/hud.gd` draws the text card (`_draw_brief`), the pause card (`_draw_hold`), the task list (`_draw_tut`), the lesson's one figure in place of the sprint box, and the result (`_draw_tut_result`). `tools/webtest_tut.py` rides all eleven, the first with the real keys, then two lessons with two players; `tools/tut_check.js` rides the scripted ones in node in a few seconds. `SD.step(input)` is a test door: one engine step with the bridge's own tracking.
- Head to head time trials are taken in turns; `tools/webtest_mp_tt.py [flying|tt500]` plays one.
- On trial: the two-part sprint (the engine's `opts.jump`, off in the app, on here). `web/bridge.js` switches it on for every race unless the link has `?sprint=old`; the rider's jump store goes out in the words as `jump` and `scripts/hud.gd` draws it as a gold cap on the RED bar.
- Adding `?start=points` to the link starts that event at once (a test door).
- To switch on the next event, add its key to `BUILT` in `scripts/menu.gd` once the HUD shows everything the app shows for it.

Build for the browser: Godot > Project > Export > Web (single-threaded), or
`godot --headless --path . --export-release Web build/web/index.html`. The files must be served by a web server (GitHub Pages is fine).

Keys: W/S effort, A/D steer, Space sprint, R call a change, X hand sling, click then mouse to look round (right click or V re-centres),
C camera, P pause, F full screen.
