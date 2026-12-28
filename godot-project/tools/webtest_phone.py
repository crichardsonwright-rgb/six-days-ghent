"""Ride the browser build as a phone: an 844 x 390 touch screen in headless Chrome, two fingers at once, and made-up tilt readings.
   Pictures are written to /tmp/ph_*.png. usage: webtest_phone.py   (build/web must hold a fresh export)"""
import sys, time, subprocess, os, json
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
bad = []
def ok(name, good, got=''):
    print(('ok   ' if good else 'FAIL ') + name, got); bad.extend([] if good else [name])
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
        c = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True, device_scale_factor=1)
        pg = c.new_page(); logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text[:300])); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)[:300]))
        pg.goto('http://localhost:8767/index.html?phone=1'); pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=120000)
        cdp = c.new_cdp_session(pg); pts = {}
        def send(kind): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in pts.items()]})
        def down(i, x, y): pts[i] = (x, y); send('touchStart')
        def move(i, x, y): pts[i] = (x, y); send('touchMove')
        def up(i): x, y = pts.pop(i); cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': [{'x': x, 'y': y, 'id': i}]})      # the finger named is the one lifted
        def tap(x, y, w=2.0): down(9, x, y); time.sleep(0.5); up(9); time.sleep(w)
        shot = lambda n: (time.sleep(1), pg.screenshot(path='/tmp/ph_%s.png' % n))
        st = lambda: pg.evaluate('() => { const R = SD.R, a = R.player.active; return { ev: R.event, auto: !!R.opts.autopilot, t: +R.time.toFixed(1), thr: a && a.throttle, h: a && a.h, spr: a && a.sprint, called: !!(R.player.relay && R.player.relay.called), last: R.lastQte && R.lastQte.quality, fin: R.finished }; }')
        skip = lambda s: pg.evaluate('s => { const R = SD.R; let n = 0; while (R.time < s && n++ < 9000) SIM.step(R, 0.025, {}); }', s)
        time.sleep(4); shot('1home')
        tap(120, 185); shot('2type'); tap(200, 215); shot('3event'); tap(120, 120); shot('4setup')
        tap(750, 338, 4); s = st(); ok('menus start a Madison by touch', s['ev'] == 'madison' and not s['auto'], s)
        skip(6); time.sleep(1); shot('5race')
        a = st(); down(1, 78, 314); move(1, 78, 262); time.sleep(2); m = st(); ok('pad up raises effort', m['thr'] > a['thr'], (a['thr'], m['thr']))
        down(2, 785, 330); time.sleep(1.5); m = st(); ok('sprint with a second finger', m['spr'], m['spr']); shot('6two'); up(2); time.sleep(3); ok('sprint let go', not st()['spr'])
        a = st(); move(1, 132, 314); time.sleep(2.5); m = st(); ok('pad right goes up the track', m['h'] > a['h'] + 0.03, (a['h'], m['h'])); up(1)
        tap(699, 345); ok('Change button calls a change', st()['called'])
        shot('7called')
        pg.evaluate('() => { const R = SD.R; let n = 0; while (!(R.qte && R.qte.t >= R.qte.ideal - 0.25) && n++ < 9000) { const a = R.player.active; SIM.step(R, 0.025, { steer: a && a.h > 0.3 ? -1 : 0 }); } }')
        tap(688, 332, 0.5); time.sleep(2); ok('the same button makes the sling', st()['last'] in ('perfect', 'good', 'fumble'), st()['last'])
        tap(120, 70); shot('8list'); tap(200, 200)
        tap(806, 32); shot('9pause'); t0 = st()['t']; time.sleep(2); ok('paused', st()['t'] == t0)
        tap(520, 184); ok('tilt switched on from pause', pg.evaluate('PH.T.mode') == 'on'); shot('10pausetilt')
        pg.evaluate('''() => { window.TB = 5; setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: window.TB, gamma: -60 })), 50); Object.defineProperty(screen.orientation, 'angle', { value: 90, configurable: true }); }''')
        time.sleep(1); tap(400, 132); a = st(); ok('carry on', pg.evaluate('PH.live()')); time.sleep(1)
        a = st(); pg.evaluate('window.TB = -15'); time.sleep(3); m = st(); held = pg.evaluate('''() => { const R = SD.R, a = R.player.active; return a.blocked || R.riders.some(r => r !== a && r.role === 'active' && r.h < a.h && Math.abs(SIM.sd(a, r)) < 3); }'''); ok('left side down comes down (or a rider below is in the way)', pg.evaluate('PH.steer()') < -0.5 and (m['h'] < a['h'] - 0.03 or held), (a['h'], m['h'], 'rider below' if held else ''))
        a = st(); pg.evaluate('window.TB = 25'); time.sleep(3); m = st(); ok('right side down goes up the track', m['h'] > a['h'] + 0.03, (a['h'], m['h'])); shot('11tilt')
        pg.evaluate('window.TB = 5'); time.sleep(1)
        down(1, 48, 315); time.sleep(4); up(1); time.sleep(2); m = st(); ok('effort strip sets effort where you touch', 0.4 < m['thr'] < 0.68, m['thr'])
        pg.evaluate('window.TB = 25'); time.sleep(5); tap(760, 32); ok('Centre button', abs(pg.evaluate('PH.steer()')) < 0.05, pg.evaluate('PH.steer()'))
        pg.evaluate('() => { const R = SD.R; let n = 0; while (!R.finished && n++ < 400000) SIM.step(R, 0.025, {}); }'); time.sleep(7); ok('race finished', st()['fin']); shot('12results')
        # a lesson: its cards by touch
        pg.goto('http://localhost:8767/index.html?phone=1'); pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=120000); time.sleep(4)
        tap(660, 185); shot('13lessons'); tap(120, 110, 4); shot('14brief'); tap(318, 275, 3); time.sleep(8); shot('15step')
        for n, js in (('16elim', 'elim'), ('17flying', 'flying')):
            pg.goto('http://localhost:8767/index.html?phone=1&start=' + js); pg.wait_for_function('typeof SD !== "undefined" && SD.R && !SD.R.opts.autopilot', timeout=120000); time.sleep(3); skip(4); shot(n)
        pg.evaluate('() => { const R = SD.R; let n = 0; while (!(R.qte && R.qte.t >= R.qte.ideal - 0.4) && n++ < 9000) SIM.step(R, 0.025, {}); }'); pg.screenshot(path='/tmp/ph_18release.png')
        pg.goto('http://localhost:8767/index.html?phone=1#local'); pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=120000); time.sleep(4); tap(420, 185); shot('19mp')
        pg2 = b.new_page(viewport={'width': 800, 'height': 450}); pg2.goto('http://localhost:8767/index.html'); pg2.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=120000); time.sleep(4); ok('a laptop is not a phone', pg2.evaluate('!PH.on')); pg2.screenshot(path='/tmp/ph_laptop.png')
        errs = [l for l in logs if ('ERROR' in l or l.startswith('error')) and 'TUNNEL' not in l]; ok('no errors in the console', not errs, errs[:6])
        b.close()
finally: srv.terminate()
print('%d failed' % len(bad), bad)
