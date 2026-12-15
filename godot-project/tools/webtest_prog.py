"""Play a whole multi-event programme in the browser build (headless Chrome): One Night at the Six, short.
   Menus by mouse and keyboard, each race run through fast, the results with the classification, picking the rider for the next race,
   quitting from the pause panel, Load saved race, Save and quit, a page reload (the save must survive), and the end of the night.
   Pictures go to /tmp/prog_*.png.   usage: python3 -B webtest_prog.py"""
import sys, time, subprocess, os, json
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
K = 0.5   # the page is 800x450; the game lays itself out on 1600x900
LOAD_HOME = (800, 572)       # the 'Load saved race' tile on the opening screen
SPRINTER = (958, 737)        # the Sprinter choice under the results
SAVE_QUIT = (662, 828)       # 'Save and quit' under the results
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
        pg = b.new_page(viewport={'width': 800, 'height': 450}); logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text[:300])); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)[:300]))
        def boot():
            pg.goto('http://localhost:8766/index.html'); pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=120000); time.sleep(4)
        shot = lambda n: (time.sleep(1.5), pg.screenshot(path='/tmp/prog_%s.png' % n))
        st = lambda: pg.evaluate('() => { const R = SD.R, a = R.player.active; return { ev: R.event, auto: !!R.opts.autopilot, mins: R.opts.minutes || 0, every: R.elim ? R.elim.every : 0, rider: a && a.type, crashes: R.opts.crashes, fin: R.finished }; }')
        save = lambda: pg.evaluate('() => JSON.parse(SD.prog()).save')
        res = lambda: pg.evaluate('() => { const r = JSON.parse(SD.slow()).result, x = r && r.six; return r ? { event: r.event, mine: r.mine, me: x && x.stRows.find(q => q.me).pos, tanks: x && x.tanks, next: x && x.next && x.next.head, want: x && x.next && x.next.want, over: x && x.over, note: x && x.note.slice(0, 26) } : null; }')
        def finish():      # run the race through with nobody at the controls, then wait for the results to come up by themselves
            pg.evaluate('() => { const R = SD.R; let n = 0; while (!R.finished && n++ < 600000) SIM.step(R, 0.025, {}); }'); time.sleep(7)
        boot(); print('no save at first:', save()); shot('1home')
        pg.mouse.click(550 * K, 480 * K); time.sleep(1)          # Single player
        pg.keyboard.press('ArrowRight'); pg.keyboard.press('Enter'); shot('2prog')       # Multi-event
        pg.keyboard.press('Enter'); shot('3setup')               # One Night, short (it has the focus)
        pg.keyboard.press('Enter'); time.sleep(3); print('race 1', st(), '| saved at the start:', save())
        time.sleep(6); pg.keyboard.press('KeyP'); shot('4pause'); pg.keyboard.press('KeyP')
        finish(); shot('5results'); print('result 1', res())
        pg.mouse.click(SPRINTER[0] * K, SPRINTER[1] * K); time.sleep(0.5); pg.keyboard.press('Enter'); time.sleep(3); print('race 2, Sprinter picked', st())
        # quit from the pause panel: the save made when this event started stands
        time.sleep(6); pg.keyboard.press('KeyP'); time.sleep(1); pg.keyboard.press('KeyN'); time.sleep(3); print('quit in race 2', st(), '| save:', save()); shot('6home')
        pg.mouse.click(LOAD_HOME[0] * K, LOAD_HOME[1] * K); time.sleep(2); shot('7hub'); print('loaded', res())
        pg.keyboard.press('Enter'); time.sleep(3); print('race 2 again', st())
        finish(); shot('8results'); print('result 2', res())
        pg.mouse.click(SAVE_QUIT[0] * K, SAVE_QUIT[1] * K); time.sleep(3); print('save and quit', st(), '| save:', save())
        boot(); print('after a reload, save:', save())
        pg.mouse.click(LOAD_HOME[0] * K, LOAD_HOME[1] * K); time.sleep(2)
        for i in range(3, 9):
            pg.keyboard.press('Enter'); time.sleep(3); s = st(); finish(); print('race', i, s, '\n   ', res())
            if i in (4, 8): shot('9results%d' % i)
        print('save at the end:', save())
        pg.keyboard.press('Enter'); time.sleep(3); print('main menu', st()); shot('10home')
        print('\n'.join([l for l in logs if 'error' in l.lower() or 'PAGEERROR' in l][:15])); print(len(logs), 'console lines')
        b.close()
finally:
    srv.terminate()
