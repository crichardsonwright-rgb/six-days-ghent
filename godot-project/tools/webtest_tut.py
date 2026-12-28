"""The tutorial in the browser build (headless Chrome). One player: from the opening screen through all thirteen lessons (eight on the basics,
   five on tactics): each a run of cards and tasks: the first lesson ridden with the real keys, the rest by a test rider, a lesson failed and tried again,
   the pause in the middle of the lap lesson, Next lesson, the last lesson, and the Tactics list.
   Then two players on the #local test link: the host starts a lesson for both, each ticks off its own tasks, results on both.
   Pictures go to /tmp/tut_*.png.   usage: python3 -B webtest_tut.py"""
import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8770', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
K = 0.5
TUT_TILE = (1129, 480); MP_TILE = (800, 480); HOST = (368, 267); CODE = (977, 267); MP_TUT = (950, 702)
LESSON = [(471, 291), (800, 291), (1129, 291), (471, 434), (800, 434), (1129, 434), (471, 574), (800, 574)]; TACTICS = (800, 708); TACTIC = [(471, 442), (800, 442), (1129, 442), (471, 606), (800, 606)]
ok = True
def check(what, cond, extra=''):
    global ok
    ok = ok and bool(cond); print(('ok   ' if cond else 'FAIL ') + what, extra)
# what a person following each lesson's tasks would do, as engine input, given the task in hand (k), their rider (a) and the race (R)
BOT = '''(team) => { const R = SD.R, P = team === 6 ? R.rival : R.player, a = P.active; if (!a) return {};
  const live = team === 7 ? JSON.parse(SD.slow()).tut : null, w = live ? live.k : window.__k[team] | 0, prog = live ? live.prog || '' : '', i = window.__lesson, q = P.qte;
  let fr = -1e9; for (const t of R.teams) if (t !== P && t.active && !(t.pup && t.pup.grp !== 'bunch')) fr = Math.max(fr, t.active.dist); const lead = a.dist - fr;
  const up = d => d > 0 ? 0.0125 : d < 0 ? -0.0125 : 0, to = v => up(a.throttle < v - 0.01 ? 1 : a.throttle > v + 0.01 ? -1 : 0), down = lim => a.h > lim ? -1 : 0;
  const grp = (g, m) => R.teams.filter(t => t.pup && t.pup.grp === g && t.active && (!m || t.pup.mode === m)).map(t => t.active), dmin = l => l.reduce((x, r) => Math.min(x, r.dist), 1e9), dmax = l => l.reduce((x, r) => Math.max(x, r.dist), -1e9);
  const m = R.__m || (R.__m = {});
  // reading the race: sit on the wheel, watch the attack, then out, ease, and drop onto the last wheel
  if (i === 1) { const behind = grp('bunch').filter(r => r.dist < a.dist + 1).length;
    return w <= 1 ? { steer: down(0.105), throttleDelta: to(1.0) } : behind > 1 ? { steer: a.h < 0.3 ? 1 : 0, throttleDelta: to(0.6) } : behind ? { steer: a.h < 0.3 ? 1 : 0, throttleDelta: to(1.0) } : { steer: down(0.105), throttleDelta: to(1.1) }; }
  if (i === 2) return w === 0 ? { steer: a.h < 0.45 ? 1 : 0, throttleDelta: 0.0125, sprint: true } : { steer: a.h > 0.15 ? -1 : 0, throttleDelta: up(a.throttle > 0.7 ? -1 : 0) };
  // slingshots and drops: wind up, pull out, go high and drop, then the two together
  if (i === 3) { const beside = a.h > 0.13 && Math.abs(a.latV || 0) < 0.05 && !(a.nb.lead && a.nb.leadGap < 3), ride = { steer: down(0.105), throttleDelta: to(beside ? 0.7 : 1.0) };      // shut out beside the line: ease, and slot in further back
    if (w === 0) return ride; if (w === 1) { if ((a.charge || 0) >= 0.97) m.go1 = true; if (m.go1 && a.h > 0.45) m.go1 = false; return m.go1 ? { steer: 1, throttleDelta: to(1.0) } : ride; }      // out when it is wound; if it did not fire, back onto the wheel and wind it again
    if (w === 2) { if (a.h >= 0.56) m.hi = true; else if (m.hi && a.h < 0.115 && !(a.diveT > 0)) m.hi = false;      /* a drop that fell short: up and try again */ return { steer: m.hi ? -1 : 1, throttleDelta: to(1.0) }; }
    if (m.ss === undefined) m.ss = a.slingshots; if (a.slingshots > m.ss) m.fired = true;
    if (m.fired) { if (a.h >= 0.45) m.hi2 = true; return { steer: m.hi2 ? -1 : 1, throttleDelta: to(1.0) }; }
    if ((a.charge || 0) >= 0.97) m.out = true; if (m.out && a.h > 0.45) m.out = false; return m.out ? { steer: 1, throttleDelta: to(1.0) } : ride; }
  if (i === 4) return { steer: a.h > 0.3 ? -1 : 0, throttleDelta: up(a.throttle < 0.95 ? 1 : 0), callToggle: !P.relay.called && !q && P.relay.state === 'idle' && Math.round(R.time * 40) % 40 === 0, slingPress: !!q && q.t >= q.ideal - 0.02 };
  if (i === 5) return { steer: a.h > 0.25 ? -1 : 0, throttleDelta: up(a.throttle < 1 ? 1 : 0), sprint: R.toSprint < 250 };
  // taking a lap: wind up the slingshot, pull out and sprint 25 m clear; after the cut, 105% to 12 m, then sprint
  if (i === 6) return w === 0 ? { steer: down(0.12), throttleDelta: to(1.0) } : w === 1 ? { steer: a.h < 0.3 ? 1 : 0, throttleDelta: 0.0125, sprint: true } : w === 2 ? { steer: a.h < 0.3 && lead < 3 ? 1 : lead > 5 ? down(0.12) : 0, sprint: true } : w === 3 ? { steer: down(0.12), throttleDelta: to(1.05) } : { steer: down(0.12), sprint: true };
  // the pace line: lead, swing up wide and ease, then onto the last wheel
  if (i === 7) { const front = R.bunchOrder && R.bunchOrder[0] === P;
    return w === 0 ? (front ? { steer: down(0.105), throttleDelta: to(1.0) } : { steer: a.h < 0.3 && lead < 2 ? 1 : lead > 3 ? down(0.12) : 0, throttleDelta: to(1.2) }) : w === 1 ? { steer: a.h < 0.5 ? 1 : 0, throttleDelta: to(0.8) } : SIM.roadOrder(R).indexOf(P) >= 3 ? { steer: -1, throttleDelta: to(1.05) } : { steer: a.h < 0.45 ? 1 : 0, throttleDelta: to(0.8) }; }
  // chasing: once the attacker is past, round the line to the front at 125%, then 112% to the wheel
  if (i === 8) { const att = grp('away')[0], said = att && att.dist > a.dist + 1.5, ahead = grp('bunch').filter(r => r.dist > a.dist).length;
    return w <= 1 ? (said ? { steer: ahead > 0 ? (a.h < 0.26 ? 1 : 0) : 0, throttleDelta: to(1.25) } : { throttleDelta: to(1.0) }) : { steer: down(0.12), throttleDelta: to(1.12) }; }
  // marking: as the last of the three comes past, out and onto its wheel, then sit there
  if (i === 9) { const mv = grp('move'); if (!mv.length) return { throttleDelta: to(1.0) };
    const tail = mv.reduce((m, r) => r.dist < m.dist ? r : m), g = tail.dist - a.dist, st = a.h < tail.h - 0.01 ? 1 : a.h > tail.h + 0.01 ? -1 : 0;
    return w <= 1 ? (g > -1 ? { steer: st, sprint: g > 2.2, throttleDelta: to(1.2) } : { throttleDelta: to(1.0) }) : { steer: st, throttleDelta: to(g > 4 ? 1.25 : 1.0), sprint: g > 6 }; }
  // countering: wait, then out and sprint
  if (i === 10) return w === 0 ? { throttleDelta: to(1.0) } : { steer: a.h < 0.3 && lead < 3 ? 1 : lead > 5 ? down(0.12) : 0, sprint: true };
  if (i === 11 || i === 12) {
    const all = grp('move'), inl = grp('move', 'line'), last = inl.length ? dmin(inl) : null, front = all.length && Math.abs(a.h - 0.1) < 0.1 && a.dist > dmax(all) + 0.3;
    const back = () => last !== null && a.dist < last - 2.2 ? { steer: down(0.105), throttleDelta: to(1.15) } : { steer: a.h < 0.3 ? 1 : 0, throttleDelta: to(0.6) };
    const ride = { steer: down(0.105), throttleDelta: to(1.0) };
    // working together: the full turn, swing up, ease, drop onto the last wheel
    if (i === 11) { const off = /turn done|let them|close up/.test(prog); return off && front ? { steer: 1, throttleDelta: to(0.6) } : off ? back() : ride; }
    // sitting on: off the front at once, except for the one full turn the stalled group needs (task 2)
    const paid = /turn done|6 of 6/.test(prog), full = w === 1;
    return front && (!full || paid) ? { steer: 1, throttleDelta: to(0.6) } : front ? ride : full ? { steer: a.dist > dmax(all) + 2.4 ? down(0.105) : a.h < 0.3 ? 1 : 0, throttleDelta: to(1.2) } : a.h > 0.16 ? back() : ride; }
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
        tut = lambda pg: pg.evaluate('() => { const s = JSON.parse(SD.slow()); return s.tut && { i: s.tut.i, no: s.tut.no, of: s.tut.n, sect: s.tut.sect, k: s.tut.k, n: s.tut.tasks.length, over: s.tut.over, prog: s.tut.prog, note: s.tut.note, fb: s.tut.fb, rival: s.tut.rival, next: s.tut.next, hold: s.tut.hold && s.tut.hold.title, box: s.tut.box && s.tut.box.label, line: s.line && s.line.pos, txt: s.line && s.line.txt, t: +SD.R.time.toFixed(1) }; }')
        def wait(cond, secs=120):
            t0 = time.time()
            while time.time() - t0 < secs and not cond(): time.sleep(0.5)
            return cond()
        def ride(pg, lesson, teams=(7,), stop=None, guest=None, steps=True):      # the test rider(s), in short bursts so the page (and the link) keeps running
            for n in range(3000):
                ks = {'7': tut(pg)['k']}
                if guest: ks['6'] = tut(guest)['k']
                if pg.evaluate('''([lesson, teams, ks]) => { window.__lesson = lesson; window.__k = ks; const R = SD.R; let n = 0; SD.testRider = teams.length === 1 && teams[0] === 7 && !SD.R.rival ? () => window.__bot(7) : null;      // one player: the test rider has the bike between these bursts too
                    while (n++ < 80 && !R.finished && !JSON.parse(SD.slow()).tut.hold) { const by = {}; for (const t of teams) by[t] = window.__bot(t); if (!by[7]) { const a7 = R.player.active; by[7] = { steer: a7.h > 0.105 ? -1 : 0, throttleDelta: a7.throttle < 0.9 ? 0.0125 : a7.throttle > 0.92 ? -0.0125 : 0 }; }      /* a host who is not being ridden lets the line come by and sits in it at 90% */ SD.step({ byTeam: by, ...(by[7] || {}) }); }
                    const s = JSON.parse(SD.slow()).tut; return !!s.over && s.rival !== "riding"; }''', [lesson, list(teams), ks]): pg.evaluate('() => { SD.testRider = null; }'); return True
                if stop and stop(): return True      # the test rider keeps the bike while the test looks at the screen
                if steps and not guest and tut(pg)['hold']:      # a card: the race stands still, so look again at whether this is the one to stop at, then read it and Enter
                    if stop and stop(): return True      # the test rider keeps the bike while the test looks at the screen
                    time.sleep(1.5); pg.keyboard.press('Enter'); time.sleep(1.5)      # a lesson in steps: read the card, Enter
                time.sleep(0.12)
            return False
        # ---------- one player ----------
        if not os.environ.get('MP'):      # MP=1: only the two-player part
            pg = page('s'); time.sleep(4); shot(pg, '01_home')
            click(pg, TUT_TILE); shot(pg, '02_lessons')
            if os.environ.get('ONLY'):      # ONLY=3,3,7: just these basics lessons (by index), each from the lesson list, for a quick look at one
                for i in [int(x) for x in os.environ['ONLY'].split(',')]:
                    click(pg, LESSON[i]); time.sleep(2); pg.keyboard.press('KeyP'); wait(lambda: tut(pg)['t'] > -4.5, 60); ride(pg, i); t = tut(pg)
                    check('lesson %d completed by the test rider' % (i + 1), t['over'] == 'done', t); time.sleep(8); pg.keyboard.press('KeyN'); time.sleep(3)
                print('ALL OK' if ok else 'SOMETHING FAILED'); b.close(); srv.terminate(); sys.exit(0)
            click(pg, LESSON[0]); time.sleep(2); t = tut(pg); shot(pg, '03_brief1')
            check('lesson 1 opens held, with its text', t and t['i'] == 0 and t['k'] == 0 and t['t'] <= -4.9 and pg.evaluate('() => SD.R.event === "points" && SD.R.teams.filter(t => t.active).length === 1'), t)
            time.sleep(2); check('nothing moves until it is started', tut(pg)['t'] <= -4.9)
            pg.keyboard.press('Enter'); wait(lambda: tut(pg)['hold'], 90); time.sleep(2); shot(pg, '03_card1')
            st0 = pg.evaluate('() => { const h = JSON.parse(SD.slow()).tut.hold; return [h.title, h.step, h.point, h.task]; }'); check('lesson 1 is in steps: it stops at the start with the first card, which points at the effort bar', st0[0] == 'Effort' and st0[1] == [1, 5] and st0[2] == 'effort' and '100%' in st0[3], st0)
            for key, k in (('KeyW', 1), ('KeyS', 2), ('KeyD', 3), ('KeyA', 4), ('Space', 5)):      # each card read (Enter), then the real key held until the task ticks
                wait(lambda: tut(pg)['hold'], 30); time.sleep(1.5); pg.keyboard.press('Enter'); wait(lambda: not tut(pg)['hold'], 30)
                pg.keyboard.down(key); good = wait(lambda: tut(pg)['k'] >= k, 90); pg.keyboard.up(key)
                if k == 3: shot(pg, '04_tasks1')
                check('lesson 1, task %d done with %s' % (k, key), good, tut(pg))
            wait(lambda: pg.evaluate('() => document.title !== "x"') and tut(pg)['over'] == 'done', 30); time.sleep(8); shot(pg, '05_done1')
            for i in range(1, 13):
                g0 = pg.evaluate('() => SD.R.opts.seed')
                if i == 5:
                    # the bunch sprint, badly first: nothing pressed, so not in the first six
                    pg.keyboard.press('Enter'); wait(lambda: tut(pg) and tut(pg)['i'] == 5 and tut(pg)['t'] <= -4.9, 60); pg.keyboard.press('Enter'); wait(lambda: tut(pg)['t'] > -4.5, 60)
                    for n in range(400):
                        if pg.evaluate('() => { let n = 0; while (n++ < 240 && !SD.R.finished) { if (JSON.parse(SD.slow()).tut.hold) SD.tutGo(); SD.step({}); } return SD.R.finished; }'): break
                        time.sleep(0.1)
                    t = tut(pg); time.sleep(8); shot(pg, '06_failed6'); check('lesson 6 ridden badly is "not this time", with the reason', t['over'] == 'fail' and 'finished' in t['note'], t)
                    pg.keyboard.press('Enter'); wait(lambda: tut(pg)['t'] <= -4.9 and not tut(pg)['over'], 60); check('Try again has the focus after a failed lesson', tut(pg)['i'] == 5 and not tut(pg)['over'])
                else:
                    for go in range(6):      # Next lesson has the focus. On a slow machine the result can come up after the first Enter, so press again while the old lesson's result is still there
                        pg.keyboard.press('Enter')
                        if wait(lambda: tut(pg) and tut(pg)['i'] == i and tut(pg)['t'] <= -4.9, 12): break
                        if not (tut(pg) and tut(pg)['i'] == i - 1 and tut(pg)['over']): break
                t = tut(pg); check('lesson %d opens held' % (i + 1), t and t['i'] == i and t['t'] <= -4.9 and not t['over'], t)
                if i == 8: check('the ninth lesson is the first of the five on tactics', t['sect'] == 'tactics' and t['no'] == 1 and t['of'] == 5, t)
                if i in (1, 3, 4, 6) or i >= 8: shot(pg, '07_brief%d' % (i + 1))
                pg.keyboard.press('KeyP'); wait(lambda: tut(pg)['t'] > -4.5, 60)
                mid = (lambda: tut(pg)['k'] >= 1 and not tut(pg)['hold']) if i in (3, 4, 7) or i >= 8 else None
                if mid: ride(pg, i, stop=mid); shot(pg, '08_riding%d' % (i + 1))
                if i >= 8: t = tut(pg); check('lesson %d: no figure box of its own, and the top line names the lesson' % (i + 1), not t['box'] and 'TACTICS' in (t['line'] or ''), t)
                if i == 1:
                    # a lesson in steps: the race stops at nought with the first step's card, which points at the effort bar; Enter, and the task is on
                    wait(lambda: tut(pg)['hold'], 60); time.sleep(3); t = tut(pg); shot(pg, '08_step1'); check('lesson 2 stops at the start with the first card', t['hold'] == 'Effort and speed' and t['t'] < 0.2 and t['k'] == 0, t)
                    st0 = pg.evaluate('() => { const h = JSON.parse(SD.slow()).tut.hold; return [h.step, h.point, h.task]; }'); check('the card says which step and what it points at, and is only to read', st0[0][0] == 1 and st0[1] == 'effort' and not st0[2], st0)
                    ride(pg, i, stop=lambda: tut(pg)['hold'] == 'Race updates'); time.sleep(3); shot(pg, '08_step4')
                    nw = pg.evaluate('() => JSON.parse(SD.slow()).tut.hold'); check('the fourth card puts the update back up and points at it', nw and nw['point'] == 'news' and 'attacked' in nw['news'] and not nw['task'], nw)
                    t0 = tut(pg)['t']; pg.keyboard.press('Enter'); time.sleep(3); t = tut(pg); shot(pg, '08_step5'); check('a step that is only to read goes straight to the next card, and nothing moves', t['hold'] == 'The map' and t['t'] == t0, t)
                if i == 6:
                    # taking a lap stops itself once the gap is 25 m, with a card that is only to read; Enter cuts to the last 40 m, with the next card up
                    ride(pg, i, stop=lambda: tut(pg)['hold'] == 'Well done, you got the gap!'); t = tut(pg); check('lesson 7 stops itself with the gap made', t['hold'] == 'Well done, you got the gap!' and t['k'] == 3 and not t['over'], t)
                    time.sleep(4); t2 = tut(pg); shot(pg, '08_hold7'); check('nothing moves while its lines are up', t2['t'] == t['t'] and t2['hold'], t2)
                    pg.keyboard.press('Enter'); time.sleep(3); t3 = tut(pg); shot(pg, '08_cut7')
                    check('Enter cuts to 40 m from the back of the bunch, with the next card up', t3['hold'] == 'Close the gap' and pg.evaluate('() => { const R = SD.R, a = R.player.active, tl = Math.min(...R.teams.filter(t => t.pup && t.pup.grp === "bunch").map(t => t.active.dist)); return tl + SIM.LAP - a.dist; }') > 25, t3)
                    ride(pg, i, stop=lambda: tut(pg)['hold'] == 'Counter-attack!'); nw = pg.evaluate('() => [JSON.parse(SD.slow()).tut.hold, JSON.parse(SD.slow()).line]'); time.sleep(2); shot(pg, '08_counter7')
                    check('the counter-attack stops the race with the update, and the top line is the game\'s own', nw[0] and nw[0]['point'] == 'news' and 'counter-attack' in nw[0]['news'].lower() and 'TAKING A LAP' in (nw[1].get('txt') or ''), nw)
                ride(pg, i); t = tut(pg)
                for again in range(3):      # the bunch sprint is a real race on a new seed each time: about one ride in eight misses the first six, so have another go
                    if i != 5 or t['over'] == 'done': break
                    time.sleep(8); pg.keyboard.press('Enter'); wait(lambda: tut(pg)['t'] <= -4.9 and not tut(pg)['over'], 60); pg.keyboard.press('KeyP'); wait(lambda: tut(pg)['t'] > -4.5, 60); ride(pg, i); t = tut(pg)
                check('lesson %d completed by the test rider' % (i + 1), t['over'] == 'done', t)
                time.sleep(8)
                if i in (1, 3, 7) or i >= 8: shot(pg, '09_done%d' % (i + 1))
            check('the last lesson has no next', tut(pg)['next'] is None)
            pg.keyboard.press('Enter'); wait(lambda: tut(pg)['t'] <= -4.9 and not tut(pg)['over'], 60); check('after the last lesson Enter is Try again', tut(pg)['i'] == 12)
            pg.keyboard.press('KeyN'); time.sleep(3); shot(pg, '10_back'); check('N from a tactics lesson goes back to a list', pg.evaluate('() => !!SD.R.opts.autopilot'))
            click(pg, TACTIC[2]); time.sleep(2); t = tut(pg); check('that list is the tactics one: its third tile is Counter-attacking', t and t['i'] == 10 and t['t'] <= -4.9, t)
            pg.keyboard.press('KeyN'); time.sleep(3); pg.keyboard.press('Escape'); time.sleep(2); shot(pg, '11_lessons'); click(pg, TACTICS); shot(pg, '12_tactics')
            click(pg, TACTIC[0]); time.sleep(2); t = tut(pg); check('Tactics on the lesson list opens the five, and the first is Chasing down rivals', t and t['i'] == 8, t)
            pg.close()
        # ---------- two players ----------
        H = page('h', 'http://localhost:8770/index.html#local'); G = page('g', 'http://localhost:8770/index.html#local'); time.sleep(5)
        net = lambda q: q.evaluate('() => { const N = SD.NET; return { mode: N.mode, code: N.code, kind: N.stKind, scr: N.scr, gon: SD.G.on, gscr: SD.G.scr }; }')
        click(H, MP_TILE); click(G, MP_TILE); click(H, HOST); code = net(H)['code']
        click(G, CODE); G.keyboard.type(code); G.keyboard.press('Enter'); wait(lambda: net(H)['kind'] == 'green' and net(G)['kind'] == 'green', 40); time.sleep(1)
        click(H, MP_TUT); shot(H, '20_mp_lessons'); click(H, LESSON[7]); wait(lambda: net(G)['gon'], 40); time.sleep(3)
        th, tg = tut(H), tut(G); shot(H, '21_h_brief'); shot(G, '21_g_brief')
        check('the lesson opens held on both, each with its own tasks', th and tg and th['i'] == 7 and tg['i'] == 7 and net(H)['scr'] == 'pause' and net(G)['gscr'] == 'pause' and H.evaluate('() => SD.R.rival && SD.R.rival.num') == 6, (th, tg))
        G.keyboard.press('Enter'); wait(lambda: net(H)['scr'] == 'race', 40); check('either player can start it', net(H)['scr'] == 'race')
        wait(lambda: tut(H)['t'] >= 0.2, 90)
        ride(H, 7, teams=(6,), guest=G, stop=lambda: tut(G)['over'] is not None); th, tg = tut(H), tut(G); time.sleep(2); shot(H, '22_h_waiting'); shot(G, '22_g_done')
        check('the guest finishes first: its own list is done, the host\'s is not, and no results yet', tg['over'] == 'done' and th['over'] is None and net(H)['scr'] == 'race', (th, tg))
        ride(H, 7, teams=(7, 6), guest=G); wait(lambda: net(H)['scr'] == 'results' and net(G)['gscr'] == 'results', 90); time.sleep(3); th, tg = tut(H), tut(G); shot(H, '23_h_result'); shot(G, '23_g_result')
        check('both done: the lesson\'s result on both', th['over'] == 'done' and tg['over'] == 'done' and net(G)['gscr'] == 'results', (th, tg))
        # a scripted lesson for two: Next lesson on the host is the first tactics lesson, the same scene for both, each with their own tasks
        H.keyboard.press('Enter'); wait(lambda: tut(H) and tut(H)['i'] == 8 and tut(G) and tut(G)['i'] == 8 and tut(H)['t'] <= -4.9, 60); time.sleep(2)
        check('Next lesson starts the first tactics lesson for both', tut(H)['i'] == 8 and tut(G)['i'] == 8 and H.evaluate('() => SD.R.teams.filter(t => t.pup).length') == 10, (tut(H), tut(G)))
        H.keyboard.press('Enter'); wait(lambda: net(H)['scr'] == 'race', 40); wait(lambda: tut(H)['t'] >= 0.2, 90)
        ride(H, 8, teams=(7, 6), guest=G); wait(lambda: net(H)['scr'] == 'results' and net(G)['gscr'] == 'results', 90); time.sleep(3); th, tg = tut(H), tut(G); shot(H, '24_h_tactics'); shot(G, '24_g_tactics')
        check('both chase the attacker down: the result on both', th['over'] == 'done' and tg['over'] == 'done', (th, tg))
        bad = [l for l in logs if ('error' in l.lower() or 'PAGEERROR' in l) and 'Failed to load resource' not in l]      # the one-player page asks for the linking library, which this machine cannot reach
        print('\n'.join(bad[:15])); print(len(logs), 'console lines,', len(bad), 'errors'); print('ALL OK' if ok and not bad else 'SOMETHING FAILED')
        b.close()
finally:
    srv.terminate()
