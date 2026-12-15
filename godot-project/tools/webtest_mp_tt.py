"""Two players, a head to head time trial, in the browser build (two pages on the #local test link): the host rides first while the guest
   watches from the TV camera, then the guest rides while the host watches, then results on both with both real times.
   Pictures go to /tmp/mptt_*.png (h = host, g = guest).   usage: python3 -B webtest_mp_tt.py [flying|tt500]"""
import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
event = sys.argv[1] if len(sys.argv) > 1 else 'flying'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8769', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
K = 0.5
MP_TILE = (1050, 480); HOST = (368, 302); CODE = (977, 302); EV = {'flying': (1131, 490), 'tt500': (1241, 490)}
ok = True
def check(what, cond, extra=''):
    global ok
    ok = ok and bool(cond); print(('ok   ' if cond else 'FAIL ') + what, extra)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox',
            '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'])
        ctx = b.new_context(viewport={'width': 800, 'height': 450}); logs = []
        def page(tag):
            pg = ctx.new_page()
            pg.on('console', lambda m: logs.append(tag + ' ' + m.type + ': ' + m.text[:300])); pg.on('pageerror', lambda e: logs.append(tag + ' PAGEERROR: ' + str(e)[:300]))
            pg.goto('http://localhost:8769/index.html#local'); pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=180000); return pg
        H = page('h'); G = page('g'); time.sleep(5)
        net = lambda pg: pg.evaluate('() => { const N = SD.NET; return { mode: N.mode, code: N.code, kind: N.stKind, scr: N.scr, g: N.gameId, gon: SD.G.on, gscr: SD.G.scr, gg: SD.G.g }; }')
        shot = lambda pg, n: (time.sleep(1.2), pg.screenshot(path='/tmp/mptt_%s.png' % n))
        click = lambda pg, xy: (pg.mouse.click(xy[0] * K, xy[1] * K), time.sleep(1.0))
        def wait(cond, secs=120):
            t0 = time.time()
            while time.time() - t0 < secs and not cond(): time.sleep(0.5)
        run1 = lambda: H.evaluate('() => { const R = SD.R; return { ev: R.event, team: R.tt && R.tt.team, phase: R.tt && R.tt.phase, fin: R.finished, t: +R.time.toFixed(1), time: R.tt && R.tt.time, six: 6 in (R.ttTimes || {}), seven: R.ttTimes && R.ttTimes[7] }; }')
        gstat = lambda: G.evaluate('() => { const s = JSON.parse(SD.netStat()); return { turn: s.turn, watch: s.watch, own: s.own, riding: s.riding }; }')
        # ride the run on the track as a person would, in short bursts so the link keeps talking (press: whether X is pressed on the line)
        def ride(press=True):
            for i in range(400):
                if H.evaluate('''(press) => { const R = SD.R, T = R.tt, tm = R.teams.find(t => t.num === T.team); let n = 0;
                    while (!R.finished && n++ < 300) { let inp = {};
                      if (T.phase === 'windup') { const lead = tm.ttLead, fol = tm.ttRider, toLine = Math.max(0, -lead.dist), prog = Math.min(1, Math.max(0, 1 - toLine / (T.wind * SIM.LAP)));
                        const vHold = fol.par.vThr / Math.cbrt(1 - 0.85 * fol.par.draftMax), vEnd = Math.min(0.985 * lead.par.vTop, vHold * 1.02), vDes = 11.5 + (vEnd - 11.5) * Math.pow(prog, 0.8);
                        inp = { steer: toLine < 0.5 * SIM.LAP && lead.h > 0.1 ? -1 : 0, throttleDelta: (lead.v < vDes ? 1 : -1) * 0.0125, slingPress: press && !!tm.qte && tm.qte.t >= tm.qte.ideal - 0.02 }; }
                      else { const a = tm.active; inp = { steer: a && a.h > 0.08 ? -1 : 0, throttleDelta: 0.0125, sprint: true }; }
                      SIM.step(R, 0.025, { byTeam: { [T.team]: inp } }); }
                    return R.finished; }''', press): return
                time.sleep(0.15)
        click(H, MP_TILE); click(G, MP_TILE); click(H, HOST); code = net(H)['code']
        click(G, CODE); G.keyboard.type(code); G.keyboard.press('Enter'); wait(lambda: net(H)['kind'] == 'green' and net(G)['kind'] == 'green', 30)
        click(H, EV[event]); shot(H, 'h1_settings'); H.keyboard.press('Enter'); wait(lambda: net(G)['gon'], 30); time.sleep(3)
        r, gs = run1(), gstat(); shot(H, 'h2_riding'); shot(G, 'g2_watching')
        check('run 1: the host is on the track, the guest watches', r['ev'] == event and r['team'] == 7 and not r['six'] and gs == {'turn': 1, 'watch': True, 'own': 6, 'riding': 7}, (r, gs))
        thr0 = H.evaluate('() => SD.R.player.active.throttle'); G.keyboard.down('KeyW'); H.keyboard.down('KeyW'); time.sleep(4); G.keyboard.up('KeyW'); H.keyboard.up('KeyW')
        check('the host\'s W reaches its pacer', H.evaluate('() => SD.R.player.active.throttle') > thr0, thr0)
        g0 = net(H)['g']; ride(); t1 = run1()['time']; shot(H, 'h3_done')
        wait(lambda: net(H)['g'] == g0 + 1 and net(G)['gg'] == g0 + 1, 120); time.sleep(3); r, gs = run1(), gstat(); shot(H, 'h4_watching'); shot(G, 'g4_riding')
        check('run 2 starts by itself: the guest is on the track, the host watches, the host\'s time is on the board', r['team'] == 6 and not r['fin'] and gs == {'turn': 2, 'watch': False, 'own': 6, 'riding': 6} and t1 and abs(r['seven'] - t1) < 1e-6 and net(H)['scr'] == 'race', (r, gs, t1))
        thr0 = H.evaluate('() => SD.R.rival.active.throttle'); G.keyboard.down('KeyW'); time.sleep(5); G.keyboard.up('KeyW')
        check('the guest\'s W reaches its pacer', H.evaluate('() => SD.R.rival.active.throttle') > thr0, thr0)
        G.keyboard.press('KeyP'); wait(lambda: net(H)['scr'] == 'pause', 30); check('the rider can pause', net(H)['scr'] == 'pause'); H.keyboard.press('KeyP'); wait(lambda: net(H)['scr'] == 'race', 30)
        ride(); wait(lambda: net(H)['scr'] == 'results' and net(G)['gscr'] == 'results'); time.sleep(3)
        res = lambda pg: pg.evaluate('() => { const r = JSON.parse(SD.slow()).result; return r && { event: r.event, timeCol: r.timeCol, mine: r.mine, me: r.rows.filter(x => x.me).map(x => x.num + " " + x.a), riders: r.riders.map(x => x.name + " " + x.end), note: r.note, rows: r.rows.length }; }')
        rh, rg = res(H), res(G); shot(H, 'h5_results'); shot(G, 'g5_results'); print(rh); print(rg)
        check('results on both: twelve teams, each its own row with a real time, each its own riders', rh and rg and rh['event'] and rg['event'] and rh['timeCol'] is True and rg['timeCol'] is True and rh['rows'] == 12 and rg['rows'] == 12 and rh['me'][0].startswith('7 ') and rg['me'][0].startswith('6 ') and 'no time' not in rh['me'][0] + rg['me'][0] and 'Van Aerde' in rh['riders'][0] and 'Okonjo' in rg['riders'][0] and 'did not ride' not in ' '.join(rh['riders'] + rg['riders']))
        g0 = net(H)['g']; H.keyboard.press('Enter'); wait(lambda: net(G)['gg'] == g0 + 1, 60); time.sleep(2); r = run1()
        check('Race again starts with the host\'s run', r['team'] == 7 and gstat()['turn'] == 1 and not r['six'], r)
        bad = [l for l in logs if 'error' in l.lower() or 'PAGEERROR' in l]
        print('\n'.join(bad[:15])); print(len(logs), 'console lines,', len(bad), 'errors'); print('ALL OK' if ok and not bad else 'SOMETHING FAILED')
        b.close()
finally:
    srv.terminate()
