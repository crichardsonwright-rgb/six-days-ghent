"""The tutorial in the browser build (headless Chrome). One player: from the opening screen through all six lessons: the text to read, the
   first lesson ridden with the real keys, the rest by a test rider, a lesson failed and tried again, Next lesson, the last lesson.
   Then two players on the #local test link: the host starts a lesson for both, each ticks off its own tasks, results on both.
   Pictures go to /tmp/tut_*.png.   usage: python3 -B webtest_tut.py"""
import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8770', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
K = 0.5
TUT_TILE = (1129, 480); MP_TILE = (800, 480); HOST = (368, 302); CODE = (977, 302); MP_TUT = (950, 785)
LESSON = [(471, 420), (800, 420), (1129, 420), (471, 584), (800, 584), (1129, 584)]
ok = True
def check(what, cond, extra=''):
    global ok
    ok = ok and bool(cond); print(('ok   ' if cond else 'FAIL ') + what, extra)
# what a person following each lesson's tasks would do, as engine input, given the task in hand (k), their rider (a) and the race (R)
BOT = '''(team) => { const R = SD.R, P = team === 6 ? R.rival : R.player, S = team === 6 ? null : null, a = P.active; if (!a) return {};
  const w = window.__k[team] | 0, i = window.__lesson, q = P.qte; let fr = -1e9; for (const t of R.teams) if (t !== P && t.active) fr = Math.max(fr, t.active.dist); const lead = a.dist - fr;
  const up = d => d > 0 ? 0.0125 : d < 0 ? -0.0125 : 0;
  if (i === 1) return w === 0 ? { steer: a.h > 0.2 ? -1 : 0, throttleDelta: up(a.throttle < 1 ? 1 : 0) } : w === 1 ? { steer: a.h < 0.45 ? 1 : 0, throttleDelta: 0.0125, sprint: true } : { steer: a.h > 0.15 ? -1 : 0, throttleDelta: up(a.throttle > 0.7 ? -1 : 0) };
  if (i === 2) return { steer: a.h > 0.3 ? -1 : 0, throttleDelta: up(a.throttle < 0.95 ? 1 : 0), callToggle: !P.relay.called && !q && P.relay.state === 'idle' && Math.round(R.time * 40) % 40 === 0, slingPress: !!q && q.t >= q.ideal - 0.02 };
  if (i === 3) return { steer: a.h > 0.25 ? -1 : 0, throttleDelta: up(a.throttle < 1 ? 1 : 0), sprint: R.toSprint < 250 };
  if (i === 4) return w === 0 ? { steer: a.h < 0.3 && lead < 2 ? 1 : lead > 4 && a.h > 0.12 ? -1 : 0, throttleDelta: 0.0125, sprint: true } : { steer: a.h > 0.12 ? -1 : 0, throttleDelta: up(a.throttle < 1.05 ? 1 : a.throttle > 1.08 ? -1 : 0) };
  if (i === 5) return w === 0 ? { steer: R.bunchOrder && R.bunchOrder[0] === P ? (a.h > 0.12 ? -1 : 0) : (a.h < 0.3 && lead < 2 ? 1 : lead > 3 && a.h > 0.12 ? -1 : 0), throttleDelta: up(R.bunchOrder && R.bunchOrder[0] === P ? (a.throttle < 1 ? 1 : a.throttle > 1.03 ? -1 : 0) : (a.throttle < 1.2 ? 1 : 0)) } : w === 1 ? { steer: 1, throttleDelta: -0.0125 } : { steer: SIM.roadOrder(R).indexOf(P) >= 3 ? -1 : (a.h < 0.45 ? 1 : 0), throttleDelta: up(a.throttle > 0.8 ? -1 : 0) };
  return {}; }'''
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox',
            '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'])
        ctx = b.new_context(viewport={'width': 800, 'height': 450}); logs = []
        def page(tag, url='http://localhost:8770/index.html'):
            pg = ctx.new_page()
            pg.on('console', lambda m: logs.append(tag + ' ' + m.type + ': ' + m.text[:300])); pg.on('pageerror', lambda e: logs.append(tag + ' PAGEERROR: ' + str(e)[:300]))
            pg.goto(url); pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=180000); pg.evaluate('(bot) => { window.__bot = eval(bot); window.__k = {}; }', BOT); return pg
        shot = lambda pg, n: (time.sleep(1.2), pg.screenshot(path='/tmp/tut_%s.png' % n))
        click = lambda pg, xy: (pg.mouse.click(xy[0] * K, xy[1] * K), time.sleep(1.2))
        tut = lambda pg: pg.evaluate('() => { const s = JSON.parse(SD.slow()); return s.tut && { i: s.tut.i, k: s.tut.k, n: s.tut.tasks.length, over: s.tut.over, prog: s.tut.prog, note: s.tut.note, fb: s.tut.fb, rival: s.tut.rival, next: s.tut.next, t: +SD.R.time.toFixed(1) }; }')
        def wait(cond, secs=120):
            t0 = time.time()
            while time.time() - t0 < secs and not cond(): time.sleep(0.5)
            return cond()
        def ride(pg, lesson, teams=(7,), stop=None, guest=None):      # the test rider(s), in short bursts so the page (and the link) keeps running
            for n in range(3000):
                ks = {'7': tut(pg)['k']}
                if guest: ks['6'] = tut(guest)['k']
                if pg.evaluate('''([lesson, teams, ks]) => { window.__lesson = lesson; window.__k = ks; const R = SD.R; let n = 0;
                    while (n++ < 240 && !R.finished) { const by = {}; for (const t of teams) by[t] = window.__bot(t); SD.step({ byTeam: by, ...(by[7] || {}) }); }
                    const s = JSON.parse(SD.slow()).tut; return !!s.over && s.rival !== "riding"; }''', [lesson, list(teams), ks]): return True
                if stop and stop(): return True
                time.sleep(0.12)
            return False
        # ---------- one player ----------
        pg = page('s'); time.sleep(4); shot(pg, '01_home')
        click(pg, TUT_TILE); shot(pg, '02_lessons')
        click(pg, LESSON[0]); time.sleep(2); t = tut(pg); shot(pg, '03_brief1')
        check('lesson 1 opens held, with its text', t and t['i'] == 0 and t['k'] == 0 and t['t'] <= -4.9 and pg.evaluate('() => SD.R.event === "points" && SD.R.teams.filter(t => t.active).length === 1'), t)
        time.sleep(2); check('nothing moves until it is started', tut(pg)['t'] <= -4.9)
        pg.keyboard.press('Enter'); wait(lambda: tut(pg)['t'] >= 0.2, 90)
        for key, k in (('KeyW', 1), ('KeyS', 2), ('KeyD', 3), ('KeyA', 4), ('Space', 5)):      # the real keys, held until the task ticks
            pg.keyboard.down(key); good = wait(lambda: tut(pg)['k'] >= k, 90); pg.keyboard.up(key)
            if k == 3: shot(pg, '04_tasks1')
            check('lesson 1, task %d done with %s' % (k, key), good, tut(pg))
        wait(lambda: pg.evaluate('() => document.title !== "x"') and tut(pg)['over'] == 'done', 30); time.sleep(8); shot(pg, '05_done1')
        for i in range(1, 6):
            g0 = pg.evaluate('() => SD.R.opts.seed')
            if i == 3:
                # the bunch sprint, badly first: nothing pressed, so not in the first six
                pg.keyboard.press('Enter'); wait(lambda: tut(pg) and tut(pg)['i'] == 3 and tut(pg)['t'] <= -4.9, 60); pg.keyboard.press('Enter'); wait(lambda: tut(pg)['t'] > -4.5, 60)
                for n in range(400):
                    if pg.evaluate('() => { let n = 0; while (n++ < 240 && !SD.R.finished) SD.step({}); return SD.R.finished; }'): break
                    time.sleep(0.1)
                t = tut(pg); time.sleep(8); shot(pg, '06_failed4'); check('lesson 4 ridden badly is "not this time", with the reason', t['over'] == 'fail' and 'finished' in t['note'], t)
                pg.keyboard.press('Enter'); wait(lambda: tut(pg)['t'] <= -4.9 and not tut(pg)['over'], 60); check('Try again has the focus after a failed lesson', tut(pg)['i'] == 3 and not tut(pg)['over'])
            else:
                pg.keyboard.press('Enter'); wait(lambda: tut(pg) and tut(pg)['i'] == i and tut(pg)['t'] <= -4.9, 60)      # Next lesson has the focus
            t = tut(pg); check('lesson %d opens held' % (i + 1), t and t['i'] == i and t['t'] <= -4.9 and not t['over'], t)
            if i in (2, 4): shot(pg, '07_brief%d' % (i + 1))
            pg.keyboard.press('KeyP'); wait(lambda: tut(pg)['t'] > -4.5, 60)
            mid = (lambda: tut(pg)['k'] >= 1) if i in (2, 4, 5) else None
            if mid: ride(pg, i, stop=mid); shot(pg, '08_riding%d' % (i + 1))
            ride(pg, i); t = tut(pg); check('lesson %d completed by the test rider' % (i + 1), t['over'] == 'done', t)
            time.sleep(8)
            if i in (2, 5): shot(pg, '09_done%d' % (i + 1))
        check('the last lesson has no next', tut(pg)['next'] is None)
        pg.keyboard.press('Enter'); wait(lambda: tut(pg)['t'] <= -4.9 and not tut(pg)['over'], 60); check('after the last lesson Enter is Try again', tut(pg)['i'] == 5)
        pg.keyboard.press('KeyN'); time.sleep(3); shot(pg, '10_back'); check('N from a lesson goes back to the list', pg.evaluate('() => !!SD.R.opts.autopilot'))
        pg.close()
        # ---------- two players ----------
        H = page('h', 'http://localhost:8770/index.html#local'); G = page('g', 'http://localhost:8770/index.html#local'); time.sleep(5)
        net = lambda q: q.evaluate('() => { const N = SD.NET; return { mode: N.mode, code: N.code, kind: N.stKind, scr: N.scr, gon: SD.G.on, gscr: SD.G.scr }; }')
        click(H, MP_TILE); click(G, MP_TILE); click(H, HOST); code = net(H)['code']
        click(G, CODE); G.keyboard.type(code); G.keyboard.press('Enter'); wait(lambda: net(H)['kind'] == 'green' and net(G)['kind'] == 'green', 40); time.sleep(1)
        click(H, MP_TUT); shot(H, '20_mp_lessons'); click(H, LESSON[5]); wait(lambda: net(G)['gon'], 40); time.sleep(3)
        th, tg = tut(H), tut(G); shot(H, '21_h_brief'); shot(G, '21_g_brief')
        check('the lesson opens held on both, each with its own tasks', th and tg and th['i'] == 5 and tg['i'] == 5 and net(H)['scr'] == 'pause' and net(G)['gscr'] == 'pause' and H.evaluate('() => SD.R.rival && SD.R.rival.num') == 6, (th, tg))
        G.keyboard.press('Enter'); wait(lambda: net(H)['scr'] == 'race', 40); check('either player can start it', net(H)['scr'] == 'race')
        wait(lambda: tut(H)['t'] >= 0.2, 90)
        ride(H, 5, teams=(6,), guest=G, stop=lambda: tut(G)['over'] is not None); th, tg = tut(H), tut(G); time.sleep(2); shot(H, '22_h_waiting'); shot(G, '22_g_done')
        check('the guest finishes first: its own list is done, the host\'s is not, and no results yet', tg['over'] == 'done' and th['over'] is None and net(H)['scr'] == 'race', (th, tg))
        ride(H, 5, teams=(7, 6), guest=G); wait(lambda: net(H)['scr'] == 'results' and net(G)['gscr'] == 'results', 90); time.sleep(3); th, tg = tut(H), tut(G); shot(H, '23_h_result'); shot(G, '23_g_result')
        check('both done: the lesson\'s result on both', th['over'] == 'done' and tg['over'] == 'done' and net(G)['gscr'] == 'results', (th, tg))
        bad = [l for l in logs if ('error' in l.lower() or 'PAGEERROR' in l) and 'Failed to load resource' not in l]      # the one-player page asks for the linking library, which this machine cannot reach
        print('\n'.join(bad[:15])); print(len(logs), 'console lines,', len(bad), 'errors'); print('ALL OK' if ok and not bad else 'SOMETHING FAILED')
        b.close()
finally:
    srv.terminate()
