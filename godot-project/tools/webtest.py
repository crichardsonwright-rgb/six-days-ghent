import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
        pg = b.new_page(viewport={'width': 320, 'height': 180})
        logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text[:300]))
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)[:300]))
        pg.goto('http://localhost:8765/index.html')
        pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=120000)
        time.sleep(3); pg.mouse.click(160, 90); pg.keyboard.press('Digit2'); time.sleep(9)
        g = lambda: pg.evaluate('''() => { const R = SD.R, a = R.player.active; return [R.time.toFixed(1), a.throttle.toFixed(2), a.h.toFixed(2), a.sprint, R.player.relay.called]; }''')
        print('start', g())
        pg.keyboard.down('KeyW'); time.sleep(2); pg.keyboard.up('KeyW'); print('after W', g())
        pg.keyboard.down('KeyD'); time.sleep(1.5); print('holding D', g()); pg.keyboard.up('KeyD')
        pg.keyboard.down('Space'); time.sleep(1); print('holding space', g()); pg.keyboard.up('Space')
        pg.keyboard.press('KeyR', delay=400); time.sleep(1); print('after R', g(), pg.evaluate('SD.R.player.relay.state'))
        pg.keyboard.down('KeyS'); time.sleep(2); pg.keyboard.up('KeyS'); print('after S', g())
        t0 = pg.evaluate('SD.R.time'); time.sleep(5); print('sim seconds per 5 real:', pg.evaluate('SD.R.time') - t0)
        info = pg.evaluate('''() => { const R = SD.R, a = R.player.active; return { time: R.time, auto: !!R.opts.autopilot, laps: R.laps, lapsDone: R.lapsDone, thr: a && a.throttle, v: a && a.v, h: a && a.h, called: R.player.relay.called, events: R.events.length }; }''')
        print(info)
        print('\n'.join([l for l in logs if 'error' in l.lower() or 'PAGEERROR' in l][:15])); print(len(logs), 'console lines')
        b.close()
finally:
    srv.terminate()
