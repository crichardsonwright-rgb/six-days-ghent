"""Two players, head to head, in the browser build: two pages of one headless Chrome on the #local test link (a channel between tabs,
   in place of the PeerJS link two laptops use). Host and Join by mouse and keyboard, the host starts, both ride, the guest's keys reach
   its own team, a change called and slung by the guest, pause and carry on from either side, results on both, Race again, the guest
   dropping out and coming back, quitting to the Multiplayer screen, then an elimination where the host goes out first.
   Pictures go to /tmp/mp_*.png (h = host, g = guest).   usage: python3 -B webtest_mp.py"""
import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
K = 0.5   # each page is 800x450; the game lays itself out on 1600x900
G_LEAVE = (934, 846)         # 'Leave' under the guest's results
MP_TILE = (1050, 480); HOST = (368, 302); CODE = (977, 302); JOIN = (1105, 302); LEAVE = (1229, 302); START = (1175, 785)
EV_ELIM = (893, 490)        # 'Elimination' on the host's Event row
URL = 'http://localhost:8767/index.html#local'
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
            pg.goto(URL); pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=180000); return pg
        H = page('h'); G = page('g'); time.sleep(5)
        net = lambda pg: pg.evaluate('() => { const N = SD.NET; return { mode: N.mode, code: N.code, kind: N.stKind, status: N.status, scr: N.scr, g: N.gameId, gon: SD.G.on, gscr: SD.G.scr, gg: SD.G.g }; }')
        shot = lambda pg, n: (time.sleep(1.2), pg.screenshot(path='/tmp/mp_%s.png' % n))
        click = lambda pg, xy: (pg.mouse.click(xy[0] * K, xy[1] * K), time.sleep(1.0))
        hostR = lambda: H.evaluate('''() => { const R = SD.R, a = R.player.active, r = R.rival && R.rival.active; return { ev: R.event, auto: !!R.opts.autopilot, rival: R.rival ? R.rival.num : 0, t: +R.time.toFixed(1), fin: R.finished,
            me: a && { thr: +a.throttle.toFixed(2), h: +a.h.toFixed(2), spr: a.sprint, type: a.type }, them: r && { thr: +r.throttle.toFixed(2), h: +r.h.toFixed(2), spr: r.sprint, type: r.type } }; }''')
        view = lambda pg: pg.evaluate('''() => { const f = SD.tick(0, 0, 0, 0, 1), s = JSON.parse(SD.slow()); return { rider: f[4], mate: f[5], t: +f[0].toFixed(1), line: s.line && s.line.pos, me: (s.road || []).filter(r => r.me).map(r => r.num), fin: !!s.finished }; }''')
        skip = lambda t: H.evaluate('(t) => { const R = SD.R; let n = 0; R.opts.crashes = false; while (R.time < t && !R.finished && n++ < 1500) SIM.step(R, 0.025, { byTeam: { 7: {}, 6: {} } }); }', t)
        def wait(cond, secs=90):      # two pages share one software renderer, so everything on screen is slow: wait for things, do not count seconds
            t0 = time.time()
            while time.time() - t0 < secs and not cond(): time.sleep(0.5)
        def run(stop, inp='{ byTeam: { 7: {}, 6: {} } }'):      # hurry the host's race on in short bursts, so the link keeps talking in between (a long silence reads as a drop-out and pauses the race)
            for i in range(2000):
                if H.evaluate('() => { const R = SD.R; let n = 0; while (!R.finished && !(%s) && n++ < 1200) { const a = R.rival.active, ord = SIM.roadOrder(R), p = ord.indexOf(R.rival) + 1; SIM.step(R, 0.025, %s); } return R.finished || !!(%s); }' % (stop, inp, stop)): return
                time.sleep(0.15)

        # ---- the Multiplayer screen, Host, Join
        click(H, MP_TILE); shot(H, 'h1_screen'); click(G, MP_TILE)
        click(H, START); check('Start does nothing before anyone is linked', hostR()['auto'])
        click(H, HOST); n = net(H); code = n['code']; shot(H, 'h2_hosting')
        check('host is hosting with a four-letter code', n['mode'] == 'host' and len(code) == 4, n)
        click(G, CODE); G.keyboard.type('zz'); G.keyboard.press('Enter'); time.sleep(1); check('a short code is refused', net(G)['mode'] == 'solo' and 'four-letter' in net(G)['status'], net(G)['status'])
        G.keyboard.press('Backspace'); G.keyboard.press('Backspace'); G.keyboard.type(code); shot(G, 'g1_typed'); G.keyboard.press('Enter'); time.sleep(2.5)
        nh, ng = net(H), net(G); shot(H, 'h3_linked'); shot(G, 'g2_linked')
        check('both linked', nh['kind'] == 'green' and ng['kind'] == 'green' and ng['mode'] == 'guest', (nh['status'], ng['status']))

        # ---- the host starts a Madison; the guest's screen follows
        click(H, START); time.sleep(4); r = hostR(); ng = net(G)
        check('host race has two ridden teams', not r['auto'] and r['rival'] == 6 and r['ev'] == 'madison', r)
        check('guest is drawing the host\'s race', ng['gon'] and ng['gscr'] == 'race', ng)
        skip(3); time.sleep(2); vh, vg = view(H), view(G)
        check('each sees its own team', vh['me'] == [7] and vg['me'] == [6] and vh['rider'] != vg['rider'], (vh, vg))
        # ---- keys: the host's reach team 7, the guest's reach team 6
        H.keyboard.down('KeyS'); G.keyboard.down('KeyW'); G.keyboard.down('KeyD'); G.keyboard.down('Space'); time.sleep(3.5); r = hostR()
        check('guest W, D and Space reach its rider; host S reaches the host\'s', r['them']['thr'] > r['me']['thr'] and r['them']['spr'] and not r['me']['spr'] and r['them']['h'] > r['me']['h'], r)
        for k in ('KeyW', 'KeyD', 'Space'): G.keyboard.up(k)
        H.keyboard.up('KeyS'); shot(H, 'h4_race'); shot(G, 'g3_race')
        # ---- the guest calls a change with R and slings with X
        G.keyboard.press('KeyR'); time.sleep(1.5)
        c = H.evaluate('() => ({ them: SD.R.rival.relay.called, me: SD.R.player.relay.called })'); check('guest R calls the guest\'s change only', c['them'] and not c['me'], c)
        run('R.rival.qte', '{ byTeam: { 7: {}, 6: { steer: a && a.h > 0.3 ? -1 : 0 } } }')
        t0 = time.time()
        while time.time() - t0 < 20 and not G.evaluate('() => !!(SD.G.shown && SD.G.shown[6] > 0.5)'): time.sleep(0.05)
        G.screenshot(path='/tmp/mp_g4_slingbar.png'); G.keyboard.press('KeyX'); time.sleep(4)
        q = H.evaluate('() => ({ them: SD.R.rival.lastQte && SD.R.rival.lastQte.quality, slings: SD.R.rival.slings, mine: SD.R.player.slings })')
        check('guest X is taken as the guest\'s sling (any grade but missed)', q['them'] in ('perfect', 'good', 'fumble') and sum(q['mine'].values()) == 0, q)
        # ---- pause from the guest, carry on from the host; then the other way round
        G.keyboard.press('KeyP'); time.sleep(2.5); check('guest P pauses both', net(H)['scr'] == 'pause' and net(G)['gscr'] == 'pause', (net(H)['scr'], net(G)['gscr'])); shot(H, 'h5_paused'); shot(G, 'g5_paused')
        t1 = hostR()['t']; time.sleep(1.5); check('nothing moves while paused', hostR()['t'] == t1)
        H.keyboard.press('KeyP'); time.sleep(2.5); check('host P carries on for both', net(H)['scr'] == 'race' and net(G)['gscr'] == 'race')
        H.keyboard.press('KeyP'); time.sleep(2); G.keyboard.press('KeyP'); time.sleep(2.5); check('host pauses, guest carries on', net(H)['scr'] == 'race' and net(G)['gscr'] == 'race', (net(H)['scr'], net(G)['gscr']))
        # ---- to the finish: results on both, each its own
        run('false'); wait(lambda: net(H)['scr'] == 'results' and net(G)['gscr'] == 'results'); time.sleep(3)
        rh = H.evaluate('() => { const r = JSON.parse(SD.slow()).result; return r && [r.mine, r.rows.filter(x => x.me).map(x => x.num), r.riders.map(x => x.name), r.note]; }')
        rg = G.evaluate('() => { const r = JSON.parse(SD.slow()).result; return r && [r.mine, r.rows.filter(x => x.me).map(x => x.num), r.riders.map(x => x.name), r.note]; }')
        shot(H, 'h6_results'); shot(G, 'g6_results')
        check('results on both, each for its own team', rh and rg and rh[1] == [7] and rg[1] == [6] and net(G)['gscr'] == 'results', (rh, rg))
        # ---- Race again (the host only), and the guest's Enter does nothing
        g0 = net(H)['g']; G.keyboard.press('Enter'); time.sleep(1.5); check('guest cannot start a race', net(H)['g'] == g0 and net(G)['mode'] == 'guest')
        H.keyboard.press('Enter'); wait(lambda: net(G)['gg'] == g0 + 1); check('host Race again starts a new race on both', net(H)['g'] == g0 + 1 and net(G)['gg'] == g0 + 1 and net(G)['gscr'] == 'race', (net(H), net(G)))
        # ---- the guest drops out: the host's race pauses; the guest comes back with the code
        skip(3); G.close(); time.sleep(4); check('four seconds of silence does not pause the race', net(H)['scr'] == 'race'); wait(lambda: net(H)['scr'] == 'pause', 30); nh = net(H); shot(H, 'h7_dropped')
        check('guest gone: the host is paused and says why', nh['scr'] == 'pause' and nh['kind'] == 'red', nh)
        H.keyboard.press('KeyP'); time.sleep(1.5); check('the host cannot carry on alone', net(H)['scr'] == 'pause')
        G = page('g'); time.sleep(5); click(G, MP_TILE); click(G, CODE); G.keyboard.type(code); click(G, JOIN); time.sleep(4); nh, ng = net(H), net(G); shot(G, 'g7_back')
        check('guest back in the race', nh['kind'] == 'green' and ng['gon'], (nh['status'], ng))
        wait(lambda: net(H)['scr'] == 'race', 30); check('the race carries on by itself when the guest is back', net(H)['scr'] == 'race'); G.keyboard.down('KeyW'); time.sleep(3); r = hostR(); G.keyboard.up('KeyW')
        check('racing again, and the guest\'s keys still arrive', net(H)['scr'] == 'race' and r['them']['thr'] > 0.85, r)
        G.keyboard.press('KeyR'); time.sleep(1.5); check('and its R', H.evaluate('() => SD.R.rival.relay.called'))
        # ---- the host quits to the Multiplayer screen; the guest follows, still linked
        H.keyboard.press('KeyP'); wait(lambda: net(H)['scr'] == 'pause', 20); H.keyboard.press('KeyN'); wait(lambda: net(H)['scr'] == 'lobby' and not net(G)['gon'], 30); time.sleep(2); nh, ng = net(H), net(G); shot(H, 'h8_lobby'); shot(G, 'g8_lobby')
        check('both back on the Multiplayer screen, still linked', nh['scr'] == 'lobby' and not ng['gon'] and nh['mode'] == 'host' and ng['mode'] == 'guest' and hostR()['auto'], (nh, ng))
        # ---- an elimination: the host is left alone and goes out first; the race must go on for the guest
        click(H, EV_ELIM); shot(H, 'h9_elim'); H.keyboard.press('Enter'); time.sleep(4); skip(1); r = hostR(); check('elimination started for two', r['ev'] == 'elim' and r['rival'] == 6, r)
        run('R.player.elimOut', '(a && (a.reserve = a.maxReserve, a.blown = false), { byTeam: { 7: { throttleDelta: -0.0125 }, 6: { steer: a && a.h > 0.3 ? -1 : a && a.h < 0.2 ? 1 : 0, throttleDelta: a && a.throttle < 1.0 ? 0.0125 : 0, sprint: p > ord.length - 3 } } })')
        time.sleep(4); e = H.evaluate('() => ({ meOut: !!SD.R.player.elimOut, themOut: !!SD.R.rival.elimOut, fin: SD.R.finished, t: Math.round(SD.R.time) })'); shot(H, 'h10_out'); shot(G, 'g10_stillin')
        check('host out, guest still racing, race not run through', e['meOut'] and not e['themOut'] and not e['fin'], e)
        G.keyboard.down('KeyW'); time.sleep(3); G.keyboard.up('KeyW'); e2 = H.evaluate('() => ({ t: Math.round(SD.R.time), thr: SD.R.rival.active && +SD.R.rival.active.throttle.toFixed(2) })'); check('time still runs at riding speed for the guest', e2['t'] - e['t'] < 30, (e, e2))
        run('R.rival.elimOut', '{ byTeam: { 7: {}, 6: { throttleDelta: -0.0125 } } }'); wait(lambda: net(H)['scr'] == 'results' and net(G)['gscr'] == 'results'); time.sleep(3)
        rg = G.evaluate('() => { const r = JSON.parse(SD.slow()).result; return r && r.event === "Elimination" && r.bare === true && r.timeCol === false && r.mine; }'); rh = H.evaluate('() => { const r = JSON.parse(SD.slow()).result; return r && r.event === "Elimination" && r.bare === true && r.mine; }'); shot(G, 'g11_elimres')
        check('once both are out the rest runs through to the results', H.evaluate('() => SD.R.finished') and rg and rh and net(G)['gscr'] == 'results', (rh, rg))
        # ---- Leave from the guest's results; the host is told
        G.keyboard.press('Enter'); time.sleep(2); check('Enter on the guest\'s results does not leave', net(G)['mode'] == 'guest')
        click(G, G_LEAVE); time.sleep(5); nh, ng = net(H), net(G); shot(G, 'g12_left'); shot(H, 'h12_alone')
        check('guest Leave unlinks; host waits with the code', ng['mode'] == 'solo' and nh['mode'] == 'host' and nh['kind'] in ('amber', 'red'), (nh['status'], ng['status']))
        bad = [l for l in logs if 'error' in l.lower() or 'PAGEERROR' in l]
        print('\n'.join(bad[:15])); print(len(logs), 'console lines,', len(bad), 'errors'); print('ALL OK' if ok and not bad else 'SOMETHING FAILED')
        b.close()
finally:
    srv.terminate()
