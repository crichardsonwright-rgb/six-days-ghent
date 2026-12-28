"""Every tutorial lesson on the phone layout: an 844 x 390 touch screen in headless Chrome. Lesson 1 is ridden with real thumbs on the pad and the Sprint
   button; the rest by webtest_tut.py's test rider. Every card is read and left by tapping its blue button. Pictures: /tmp/pt_<lesson>_<n>.png (cards), _t (riding), _r (result)."""
import sys, time, subprocess, os, io, re
from PIL import Image
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, '..', 'build', 'web')
BOT = re.search(r"BOT = '''(.*?)'''", open(os.path.join(here, 'webtest_tut.py')).read(), re.S).group(1)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8771', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
bad = []
def ok(n, g, x=''): print(('ok   ' if g else 'FAIL ') + n, x, flush=True); bad.extend([] if g else [n])
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
        c = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True); pg = c.new_page(); logs = []; TILT = os.environ.get('TILT')      # TILT=1: lesson 1 only, steered by tipping the phone
        if TILT: c.add_init_script("localStorage.setItem('sixdays-tilt','on'); window.TB = 0; Object.defineProperty(screen.orientation, 'angle', { value: 90, configurable: true }); setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: window.TB, gamma: -60 })), 50);")
        pg.on('console', lambda m: logs.append(m.text[:300])); pg.on('pageerror', lambda e: logs.append('ERROR ' + str(e)[:300]))
        pg.goto('http://localhost:8771/index.html?phone=1'); pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=120000); pg.evaluate('b => { window.__bot = eval(b); window.__k = {}; }', BOT); time.sleep(4)
        d = c.new_cdp_session(pg); S = lambda k, x, y: d.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
        def tap(x, y, w=1.5): S('touchStart', x, y); time.sleep(.5); S('touchEnd', x, y); time.sleep(w)
        def blue():      # the middle of the blue button on the screen, if there is one
            im = Image.open(io.BytesIO(pg.screenshot())).convert('RGB'); px = im.load(); pts = [(x, y) for y in range(0, 390, 3) for x in range(180, 844, 3) if abs(px[x, y][0] - 38) < 5 and abs(px[x, y][1] - 99) < 5 and abs(px[x, y][2] - 235) < 5]
            return (sum(q[0] for q in pts) / len(pts), sum(q[1] for q in pts) / len(pts)) if len(pts) > 60 else None
        tut = lambda: pg.evaluate('() => { const s = JSON.parse(PH.w(SD.slow())); return s.tut && { i: s.tut.i, k: s.tut.k, over: s.tut.over, note: s.tut.note, hold: s.tut.hold && [s.tut.hold.title, s.tut.hold.step, s.tut.hold.point, s.tut.hold.task], t: SD.R.time }; }')
        def leave(cond, tries=8):      # tap the blue button until the card has gone
            for _ in range(tries):
                q = blue()
                if q: tap(*q)
                if cond(): return True
                time.sleep(1)
            return False
        tap(660, 185); tap(120, 130, 3)
        for L in range(1 if TILT else 13):
            t = tut(); ok('lesson %d opens' % (L + 1), t and t['i'] == L and t['t'] <= -4.9, t); time.sleep(1); pg.screenshot(path='/tmp/pt_%02d_0.png' % (L + 1))
            leave(lambda: tut()['t'] > -4.95); n = 0; pic = False
            for _ in range(900):
                t = tut()
                if t['over']: break
                if t['hold']:
                    n += 1; time.sleep(1.5); pg.screenshot(path='/tmp/pt_%02d_%d.png' % (L + 1, n)); was = t['hold']
                    ok('  card %d leaves by touch' % n, leave(lambda: tut()['hold'] != was), was); pic = False; continue
                if L == 0 and t['t'] > 0:
                    k = t['k']; x, y = [(78, 262), (78, 366), (132, 314), (26, 314), (784, 332)][k]
                    if TILT and k < 4:
                        x, y = (48, 264 if k == 0 else 309); S('touchStart', x, y); pg.evaluate('b => { window.TB = b; }', [0, 0, 25, -25][k])
                    elif k < 4: S('touchStart', 78, 314); S('touchMove', x, y)
                    else: S('touchStart', x, y)
                    t0 = time.time()
                    while tut()['k'] == k and time.time() - t0 < 60: time.sleep(.4)
                    if k == 2: pg.screenshot(path='/tmp/pt_01_t.png')
                    if TILT: pg.evaluate('() => { window.TB = 0; }')
                    S('touchEnd', x, y); ok('  task %d done with a real thumb' % (k + 1), tut()['k'] > k); continue
                if L == 0: time.sleep(.5); continue      # the countdown: nobody but the thumb rides this one
                pg.evaluate('''L => { window.__lesson = L; window.__k = { 7: JSON.parse(SD.slow()).tut.k }; SD.testRider = () => window.__bot(7); let n = 0; const R = SD.R;
                    while (n++ < 80 && !R.finished) { const s = JSON.parse(SD.slow()).tut; if (s.hold || s.over) break; SD.step(window.__bot(7)); } }''', L)
                if not pic and tut()['t'] > 0.5 and not tut()['hold']: pic = True; time.sleep(1.2); pg.screenshot(path='/tmp/pt_%02d_t.png' % (L + 1))
            pg.evaluate('() => { SD.testRider = null; }'); t = tut(); ok('lesson %d done' % (L + 1), t['over'] == 'done', (n, 'cards', t['note'])); time.sleep(7); pg.screenshot(path='/tmp/pt_%02d_r.png' % (L + 1))
            if L < 12 and not TILT:
                if t['over'] != 'done':      # not this time: the next one is the last button
                    tap(560, 350, 3)
                elif not leave(lambda: tut() and tut()['i'] == L + 1): ok('Next lesson button', False); break
                time.sleep(2)
        ok('no errors', not [l for l in logs if 'ERROR' in l], [l for l in logs if 'ERROR' in l][:4]); b.close()
finally: srv.terminate()
print('%d failed' % len(bad), bad)
