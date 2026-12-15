"""Play the browser build in headless Chrome: through the menus into a points race, the keys, the finish and the results buttons.
   Pictures are written to /tmp/web_*.png. usage: webtest.py [points|scratch|madison]   (default points)"""
import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
event = sys.argv[1] if len(sys.argv) > 1 else 'points'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
K = 0.5   # the page is 800x450; the game lays itself out on 1600x900
TILE = {'points': 800, 'scratch': 1129}   # where each event's tile is, top row of the event screen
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
        if event in TILE: pg.mouse.click(TILE[event] * K, 310 * K)          # that event's tile (mouse)
        else: pg.keyboard.press('Enter')                                    # Madison has the focus
        shot('4setup')
        pg.keyboard.press('Enter'); time.sleep(3); print('started', st())   # Start race has the focus
        time.sleep(8); shot('5roll')
        pg.evaluate('() => { const R = SD.R; let n = 0; while (R.time < 30 && n++ < 4000) SIM.step(R, 0.025, {}); }')   # skip to half a minute in
        pg.keyboard.down('KeyW'); time.sleep(2); pg.keyboard.up('KeyW'); print('after W', st())
        pg.keyboard.down('KeyD'); time.sleep(1.5); print('holding D', st()); pg.keyboard.up('KeyD')
        pg.keyboard.down('Space'); time.sleep(1); print('holding space', st()); pg.keyboard.up('Space')
        shot('6race')
        pg.keyboard.press('KeyP'); shot('7pause'); pg.keyboard.press('KeyP')
        # run the engine on to two laps from the end, ride the finish, then the results should come up by themselves
        pg.evaluate('() => { const R = SD.R; let n = 0; while (!R.finished && R.lapsDone < R.laps - 2 && n++ < 200000) SIM.step(R, 0.025, {}); }'); time.sleep(2); shot('8late')
        pg.evaluate('() => { const R = SD.R; let n = 0; while (!R.finished && n++ < 200000) SIM.step(R, 0.025, {}); }')
        time.sleep(6); shot('9results'); print('finished', st())
        pg.keyboard.press('Enter'); time.sleep(3); print('race again', st()); shot('10again')
        print('\n'.join([l for l in logs if 'error' in l.lower() or 'PAGEERROR' in l][:15])); print(len(logs), 'console lines')
        b.close()
finally:
    srv.terminate()
