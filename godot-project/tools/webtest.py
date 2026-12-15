"""Play the browser build in headless Chrome: through the menus into a points race, the keys, the finish and the results buttons.
   Pictures are written to /tmp/web_*.png. usage: webtest.py [points|scratch|elim|teamelim|madison]   (default points)
   teamelim also tries the R and X keys on a real change, and its test rider makes changes all race.
   elim and teamelim also ride to stay in as long as it can, then starts again and leaves the controls alone to be eliminated early."""
import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
event = sys.argv[1] if len(sys.argv) > 1 else 'points'
ELIM = event in ('elim', 'teamelim')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
K = 0.5   # the page is 800x450; the game lays itself out on 1600x900
TILE = {'points': (800, 310), 'scratch': (1129, 310), 'elim': (471, 496), 'teamelim': (800, 496)}   # where each event's tile is on the event screen (rows are 186 apart)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
        pg = b.new_page(viewport={'width': 800, 'height': 450})
        logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text[:300]))
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)[:300]))
        pg.goto('http://localhost:8765/index.html')
        pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=120000)
        st = lambda: pg.evaluate('''() => { const R = SD.R, a = R.player.active; return { ev: R.event, auto: !!R.opts.autopilot, laps: R.laps, t: +R.time.toFixed(1), thr: a && +a.throttle.toFixed(2), h: a && +a.h.toFixed(2), spr: a && a.sprint, solo: R.solo, start: a && a.type, crashes: R.opts.crashes, fin: R.finished }; }''')
        shot = lambda n: (time.sleep(1.5), pg.screenshot(path='/tmp/web_%s.png' % n))
        time.sleep(4); shot('1home'); print('title', st())
        pg.mouse.click(550 * K, 480 * K); shot('2type')                     # Single player (mouse)
        pg.keyboard.press('Enter'); shot('3event')                          # Single event (keyboard: it has the focus)
        if event in TILE: pg.mouse.click(TILE[event][0] * K, TILE[event][1] * K)          # that event's tile (mouse)
        else: pg.keyboard.press('Enter')                                    # Madison has the focus
        shot('4setup')
        pg.keyboard.press('Enter'); time.sleep(3); print('started', st())   # Start race has the focus
        time.sleep(8); shot('5roll')
        pg.evaluate('() => { const R = SD.R; let n = 0; while (R.time < %d && n++ < 4000) SIM.step(R, 0.025, {}); }' % (12 if ELIM else 30))   # skip to half a minute in (an elimination: well before the first rider goes)
        pg.keyboard.down('KeyW'); time.sleep(2); pg.keyboard.up('KeyW'); print('after W', st())
        pg.keyboard.down('KeyD'); time.sleep(1.5); print('holding D', st()); pg.keyboard.up('KeyD')
        pg.keyboard.down('Space'); time.sleep(1); print('holding space', st()); pg.keyboard.up('Space')
        shot('6race')
        pg.keyboard.press('KeyP'); shot('7pause'); pg.keyboard.press('KeyP')
        if event == 'teamelim':
            # two riders: R calls the change, the pass box and CHANGE IN come up, X at the right moment makes the hand sling
            tm = lambda: pg.evaluate('''() => { const R = SD.R, P = R.player, f = SD.tick(0, 0, 0, 0, 1), q = R.qte; return { racing: P.active && P.active.name, mate: f[5], called: !!P.relay.called, state: P.relay.state, box: f[16] > 0.5, changeIn: Math.round(f[23]), bar: f[6] > 0.5, last: R.lastQte && R.lastQte.quality, slings: P.slings }; }''')
            print('two riders', tm())
            pg.keyboard.press('KeyR'); time.sleep(1.5); print('after R', tm()); shot('6called')
            pg.evaluate('() => { const R = SD.R; let n = 0; while (!(R.qte && R.qte.t >= R.qte.ideal - 0.06) && n++ < 8000) { const a = R.player.active; SIM.step(R, 0.025, { steer: a && a.h > 0.3 ? -1 : 0 }); } }')
            print('at the sling', tm()); pg.keyboard.press('KeyX'); time.sleep(2.5); print('after X', tm()); shot('6slung')
        if ELIM:
            # the words on the view, as the bridge hands them to Godot
            words = lambda: pg.evaluate('() => { const s = JSON.parse(SD.slow()); return { spr: s.spr, line: s.line && s.line.pos, elim: s.elim, t: Math.round(s.time), fin: s.finished, back: s.road.slice(-3).map(r => r.name + ":" + (r.me ? "YOU" : r.status)) }; }')
            # a test rider that stays in to the end: its tank is topped up every step (in this test only), it sits mid-bunch and sprints into each elimination lap when near the back
            pg.evaluate("""() => { window.T_ride = stop => { const R = SD.R; let n = 0; while (!R.finished && !R.player.elimOut && !stop(R) && n++ < 400000) { const a = R.player.active, ord = SIM.roadOrder(R), p = ord.indexOf(R.player) + 1;
                if (!a) { SIM.step(R, 0.025, {}); continue; }      // brought down: wait to be put back on the bike
                a.reserve = a.maxReserve; a.blown = false; const q = R.qte, two = !R.solo; if (two) { const o = SIM.partnerOf(a); if (o) o.reserve = o.maxReserve; }
                SIM.step(R, 0.025, { steer: a.h > 0.3 ? -1 : a.h < 0.2 ? 1 : 0, throttleDelta: (p > Math.max(1, ord.length - 4) ? (a.throttle < 1.3 ? 1 : 0) : a.throttle > 1.02 ? -1 : a.throttle < 0.98 ? 1 : 0) * 0.0125, sprint: p > ord.length - 3 && R.toSprint < 1.5 * SIM.LAP, callToggle: two && n % 2400 === 1200 && !R.player.relay.called && R.toSprint > 3 * SIM.LAP, slingPress: two && !!q && q.t >= q.ideal - 0.02 }); } return n; }; }""")
            print('early', words())
            pg.evaluate('() => T_ride(R => R.teams.filter(q => !q.out).length <= 8)'); time.sleep(2); shot('8late'); print('eight left', words(), pg.evaluate('() => SD.R.player.slings'))
            pg.evaluate('() => T_ride(R => R.elim.final)'); time.sleep(2); shot('8final'); print('two left, or out', words())
            pg.evaluate('() => T_ride(R => false)')
            time.sleep(6); shot('9results'); print('finished', st(), pg.evaluate('() => JSON.parse(SD.slow()).result.mine'))
            # again, and this time leave the controls alone: you are last, then out, and the rest must run through to the results by itself
            pg.keyboard.press('Enter'); time.sleep(3); print('race again', st())
            # nobody steering: the rider drifts to the back and is the first to go
            pg.evaluate('() => { const R = SD.R; let n = 0; while (R.toSprint > 45 && !R.player.elimOut && n++ < 40000) SIM.step(R, 0.025, {}); }'); time.sleep(1); print('drifting back', words()); shot('11last'); t0 = time.time()
            while time.time() - t0 < 240 and not pg.evaluate('() => SD.R.finished'):
                time.sleep(1); pg.evaluate('() => { const R = SD.R; let n = 0; while (!R.player.elimOut && !R.finished && n++ < 120) SIM.step(R, 0.025, {}); }')      # hurry the wait along; once you are out the game itself must run the rest through
            print('eliminated early: out', pg.evaluate('() => SD.R.player.elimOut'), 'camera stays with rider', pg.evaluate('() => SD.tick(0, 0, 0, 0, 1)[31] + " of " + SD.R.player.riders.map(r => r.id + (r.dist > 0 ? " rode " + Math.round(r.dist) + " m" : " did not ride")).join(", ")'), 'race time', pg.evaluate('() => Math.round(SD.R.time)'), 'waited', round(time.time() - t0), 's')
            time.sleep(6); shot('12out'); print('finished', st(), pg.evaluate('() => { const r = JSON.parse(SD.slow()).result; return [r.mine, r.riders, r.note]; }'))
        else:
            # run the engine on to two laps from the end, ride the finish, then the results should come up by themselves
            pg.evaluate('() => { const R = SD.R; let n = 0; while (!R.finished && R.lapsDone < R.laps - 2 && n++ < 200000) SIM.step(R, 0.025, {}); }'); time.sleep(2); shot('8late')
            pg.evaluate('() => { const R = SD.R; let n = 0; while (!R.finished && n++ < 200000) SIM.step(R, 0.025, {}); }')
        if not ELIM: time.sleep(6); shot('9results'); print('finished', st())
        pg.keyboard.press('Enter'); time.sleep(3); print('race again', st()); shot('10again')
        print('\n'.join([l for l in logs if 'error' in l.lower() or 'PAGEERROR' in l][:15])); print(len(logs), 'console lines')
        b.close()
finally:
    srv.terminate()
