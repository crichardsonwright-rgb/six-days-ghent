"""The Six-Day Manager app on a pretend phone (headless Chrome, touch): its screens, a ride in the Godot version with thumbs and tilt, the result coming back, then all of it with the network off.
   usage: python3 manager/test/apptest.py [screens|ride|offline|tt ...]      pictures in /tmp/s/*.png"""
import os, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); what = sys.argv[1:] or ['screens', 'ride', 'offline', 'tt']
os.makedirs('/tmp/s', exist_ok=True); site = tempfile.mkdtemp(); os.symlink(root, os.path.join(site, 'six-days-ghent'))
serve = lambda: subprocess.Popen([sys.executable, '-m', 'http.server', '8771', '--directory', site], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
srv = serve(); time.sleep(1); URL = 'http://localhost:8771/six-days-ghent/six-day-manager/'; bad = []
def ok(name, good, got=''): print(('ok   ' if good else 'FAIL ') + name, got, flush=True); bad.extend([] if good else [name])
NEW = '''() => { const G = MG.UI.G = MG.newCareer({ seed: 11, name: 'De Ploegleider' }); MG.finishSetup(G, G.setup.S[1], G.setup.R[1], 0); MG.UI.view = null; MG.save(); MG.render(); }'''
NIGHT = '''() => { const G = MG.UI.G; for (const o of G.offers.slice()) if (MG.freeSlot(G, o.kind)) MG.signDeal(G, o); G.phase = 'hub'; const why = MG.ready(G); if (why) return why; MG.startMeeting(G); G.mt.phase = 'night'; MG.UI.view = null; MG.save(); MG.render(); return ''; }'''
TO = '''ev => { const G = MG.UI.G; for (let i = 0; i < 40 && G.mt; i++) { if (G.mt.phase === 'nightEnd') { G.card = null; MG.sleep(G, 'massage'); G.mt.phase = 'night'; continue; } const s = MG.eventSpec(G); if (s.event === ev) break; MG.applyResult(G, s, MG.fastHarvest(G, s)); } MG.UI.view = null; MG.save(); MG.render(); return MG.eventSpec(G).event; }'''
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
        c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=1); pg = c.new_page(); logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text[:300])); pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)[:400]))
        pg.goto(URL); pg.wait_for_selector('[data-a=new]'); shot = lambda n, full=False: (time.sleep(.5), pg.screenshot(path='/tmp/s/%s.png' % n))
        wide = lambda: pg.evaluate('''() => { const w = innerWidth, out = []; const b = document.getElementById('mgBody'); if (b.scrollWidth > b.clientWidth + 1) out.push('body ' + b.scrollWidth); if (document.documentElement.scrollWidth > w) out.push('page'); for (const e of document.querySelectorAll('#mg *')) { const r = e.getBoundingClientRect(); if (r.width && r.right > w + 1 && !e.closest('.mg-scroll,.mg-tabs,.mg-chartwrap,[style*="overflow"],.mg-board')) { let q = e.parentElement, in_ = false; while (q && q.id !== 'mg') { if (/auto|scroll|hidden/.test(getComputedStyle(q).overflowX) && q.id !== 'mgBody') in_ = true; q = q.parentElement; } if (!in_) { out.push(e.tagName + '.' + e.className + ' ' + Math.round(r.right)); if (out.length > 4) break; } } } return out; }''')
        def ride(ev):
            got = pg.evaluate(TO, ev); assert got == ev, got
            n = pg.evaluate('MG.UI.G.mt.results.length'); pg.set_viewport_size({'width': 844, 'height': 390}); pg.locator('[data-a=run][data-v=ride]').tap()
            fr = pg.frame_locator('#ride'); fr.locator('#pre .go:not([disabled])').wait_for(timeout=120000); shot('card_' + ev); f = [x for x in pg.frames if 'race.html' in x.url][0]; return n, fr, f
        FIN = '() => { const R = SD.R; let n = 0; while (!R.finished && n++ < 400000) { const q = R.qte; SIM.step(R, 0.025, q && Math.abs(q.t - q.ideal) < 0.03 ? { slingPress: true } : {}); } return R.finished; }'
        def back(n, name): pg.wait_for_selector('#ride', state='detached', timeout=60000); m = pg.evaluate('() => ({ n: MG.UI.G.mt.results.length, v: MG.UI.view && MG.UI.view.t, pos: MG.UI.G.mt.results.at(-1).pos })'); ok(name + ': result paid in', m['n'] == n + 1 and m['v'] == 'result', m); return m
        if 'screens' in what:
            for vp, tag in (((390, 844), 'p'), ((844, 390), 'l')):
                pg.set_viewport_size({'width': vp[0], 'height': vp[1]}); pg.evaluate('() => { MG.UI.G = null; MG.UI.view = null; MG.render(); }'); shot(tag + '_title')
                for st in range(3):
                    pg.evaluate("st => { if (!st) { document.querySelector('[data-a=new]').click(); const x = document.querySelector('[data-a=new]'); if (x) x.click(); } else { const G = MG.UI.G, s = MG.UI.setup; if (st === 2) { s.S = G.setup.S[0]; s.R = G.setup.R[0]; } document.querySelector('[data-a=setupNext]').click(); } }", st); shot('%s_setup%d' % (tag, st)); w = wide(); ok('%s setup %d fits' % (tag, st), not w, w)
                pg.evaluate(NEW)
                for t in pg.evaluate("[...document.querySelectorAll('#mgTabs [data-v]')].map(x => x.dataset.v)"):
                    pg.evaluate("t => { MG.UI.tab = t; MG.render(); }", t); shot('%s_tab_%s' % (tag, t)); w = wide(); ok('%s %s fits' % (tag, t), not w, w)
                why = pg.evaluate(NIGHT); ok(tag + ' meeting starts', why == '', why); shot(tag + '_night'); w = wide(); ok(tag + ' night fits', not w, w)
                pg.evaluate("G => { MG.UI.G.mt.phase = 'arrive'; MG.render(); }", 0); shot(tag + '_arrive'); w = wide(); ok(tag + ' arrival fits', not w, w); pg.evaluate("G => { MG.UI.G.mt.phase = 'night'; MG.render(); }", 0)
                pg.locator('[data-a=run][data-v=watch]').tap(); time.sleep(3); shot(tag + '_watch'); w = wide(); ok(tag + ' watching fits', not w, w); pg.locator('[data-a=skip]').tap(); pg.wait_for_function("MG.UI.view && MG.UI.view.t === 'result'", timeout=60000); shot(tag + '_result'); w = wide(); ok(tag + ' result fits', not w, w)
                pg.evaluate("() => { document.getElementById('mgMenuB').click(); }"); shot(tag + '_menu')
        if 'ride' in what or 'offline' in what or 'tt' in what:
            pg.evaluate(NEW); w = pg.evaluate(NIGHT); ok('meeting starts', w == '', w)
        if 'ride' in what:
            n, fr, f = ride('madison'); fr.locator('#pre .seg button', has_text='On').first.tap(); ok('tilt chosen on the card', f.evaluate('PH.T.mode') == 'on')
            f.evaluate('''() => { window.TB = 5; setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: window.TB, gamma: -60 })), 50); Object.defineProperty(screen.orientation, 'angle', { value: 90, configurable: true }); }''')
            fr.locator('#pre .go').tap(); f.wait_for_function('!SD.R.opts.autopilot', timeout=20000); time.sleep(3)
            s = f.evaluate('''() => { const R = SD.R, F = MGR && parent.MGLINK.spec.field; return { ev: R.event, seed: R.opts.seed === parent.MGLINK.spec.seed, names: R.teams.every((t, i) => t.riders[0].name === F[i].S.name && t.riders[1].name === F[i].R.name && t.color === F[i].col), tank: R.player.riders.map(r => r.startReserve), jump: R.player.riders[0].par.jumpT, rota: R.opts.rota, phone: PH.on, cols: R.player.num }; }''')
            ok("the manager's own field, with the new sprint", s['ev'] == 'madison' and s['seed'] and s['names'] and s['jump'] > 0 and s['rota'] and s['phone'], s)
            f.evaluate('() => { const R = SD.R; let n = 0; while (R.time < 6 && n++ < 9000) SIM.step(R, 0.025, {}); }'); time.sleep(2); shot('ride')
            h = lambda: f.evaluate('SD.R.player.active.h'); a = h(); f.evaluate('window.TB = 25'); time.sleep(4); m = h(); ok('tilt steers up the track', f.evaluate('PH.live()') and m > a + .03, (a, m)); f.evaluate('window.TB = 5')
            cdp = c.new_cdp_session(pg); T = lambda k, x, y: cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
            T('touchStart', 785, 330); time.sleep(2); ok('Sprint button', f.evaluate('SD.R.player.active.sprint')); T('touchEnd', 785, 330); time.sleep(1)
            T('touchStart', 806, 32); time.sleep(.5); T('touchEnd', 806, 32); time.sleep(2); shot('pause'); t0 = f.evaluate('SD.R.time'); time.sleep(1.5); ok('paused', f.evaluate('SD.R.time') == t0)
            pg.evaluate('history.back()'); time.sleep(1); ok("the phone's Back button does not lose the race", pg.locator('#ride').count() == 1)
            T('touchStart', 400, 132); time.sleep(.5); T('touchEnd', 400, 132); time.sleep(1.5); ok('carried on', f.evaluate('SD.R.time') > t0)
            ok('ridden to the finish', f.evaluate(FIN)); back(n, 'madison'); shot('ride_result')
            ev = pg.evaluate('MG.eventSpec(MG.UI.G) && MG.eventSpec(MG.UI.G).event'); n, fr, f = ride(ev); fr.locator('#pre .foot button').first.tap(); pg.wait_for_selector('#ride', state='detached'); ok('Back from the card: race not run', pg.evaluate('MG.UI.G.mt.results.length') == n)
        if 'tt' in what:
            for ev in ('flying', 'elim'):
                n, fr, f = ride(ev); fr.locator('#pre .go').tap(); f.wait_for_function('!SD.R.opts.autopilot', timeout=30000); f.evaluate('() => { const R = SD.R; let n = 0; while (R.time < 4 && n++ < 9000) SIM.step(R, 0.025, {}); }'); time.sleep(3); shot('ride_' + ev)
                if ev == 'flying': x = f.evaluate('SD.R.ttTimes'); ok("eleven rivals' times", len(x) == 11 and all(5 < v < 60 for v in x.values()), sorted(round(v, 2) for v in x.values()))
                ok(ev + ' to the finish', f.evaluate(FIN)); back(n, ev)
        if 'offline' in what:
            pg.wait_for_function("async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.active && !r.installing); }", timeout=120000); saved = pg.evaluate("async () => (await (await caches.open('sixday-manager-files')).keys()).length"); ok('files kept', saved > 25, saved)
            srv.terminate(); srv.wait(); time.sleep(1); ca = pg.evaluate('MG.UI.G.cash'); pg.close(); pg = c.new_page(); pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)[:400])); pg.goto(URL); pg.wait_for_selector('[data-a=continue]'); ok('opens with no server at all', True)
            ok('fonts are there', pg.evaluate("async () => { await Promise.all([document.fonts.load('700 20px \"Barlow Condensed\"'), document.fonts.load('400 15px Barlow')]); return document.fonts.check('700 20px \"Barlow Condensed\"') && [...document.fonts].filter(f => f.status === 'loaded').length >= 2; }"))
            pg.locator('[data-a=continue]').tap(); ok('the career is there', pg.evaluate('MG.UI.G.cash') == ca)
            n, fr, f = ride('madison'); fr.locator('#pre .go').tap(); f.wait_for_function('!SD.R.opts.autopilot', timeout=20000); time.sleep(3); shot('ride_offline'); ok('rides offline to the finish', f.evaluate(FIN)); back(n, 'offline')
            srv = serve()
        errs = [l for l in logs if ('ERROR' in l or l.startswith('error')) and 'unpkg' not in l and 'ERR_' not in l]; ok('no errors in the console', not errs, errs[:6]); b.close()
finally: srv.terminate()
print('%d failed' % len(bad), bad)
