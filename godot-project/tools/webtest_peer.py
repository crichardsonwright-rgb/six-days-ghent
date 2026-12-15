"""Head to head over the real PeerJS link (a WebRTC data channel, as two laptops use), with a PeerJS server on this machine standing in for
   the public one. Needs, in the folder given as the first argument: npm install peer@1 peerjs@1.5.4
   Checks: Host, a wrong code, Join, the race on both, the guest's keys, R, pause from each side, results on both, the guest closing.
   usage: python3 -B webtest_peer.py /tmp/peer"""
import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'web')
npm = sys.argv[1] if len(sys.argv) > 1 else '/tmp/peer'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8768', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
ps = subprocess.Popen(['node', os.path.join(npm, 'node_modules/.bin/peerjs'), '--port', '9000', '--host', '127.0.0.1', '--path', '/'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(2)
lib = open(os.path.join(npm, 'node_modules/peerjs/dist/peerjs.min.js')).read()
init = lib + "\n;(function(){ const P = window.Peer; window.Peer = function(id){ return id ? new P(id, { host: '127.0.0.1', port: 9000, path: '/', secure: false }) : new P({ host: '127.0.0.1', port: 9000, path: '/', secure: false }); }; })();"
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--proxy-bypass-list=<-loopback>', '--no-proxy-server', '--disable-features=WebRtcHideLocalIpsWithMdns', '--allow-loopback-in-peer-connection'])
        logs = []
        def page(tag):
            ctx = b.new_context(viewport={'width': 800, 'height': 450}); ctx.add_init_script(init); pg = ctx.new_page()      # separate contexts: nothing shared but the network
            pg.on('console', lambda m: logs.append(tag + ' ' + m.type + ': ' + m.text[:200])); pg.on('pageerror', lambda e: logs.append(tag + ' PAGEERROR: ' + str(e)[:300]))
            pg.goto('http://localhost:8768/index.html'); pg.wait_for_function('typeof SD !== "undefined" && SD.R', timeout=180000); return pg
        H = page('h'); G = page('g'); time.sleep(4)
        net = lambda pg: pg.evaluate('() => { const N = SD.NET; return { mode: N.mode, code: N.code, kind: N.stKind, status: N.status, scr: N.scr, g: N.gameId, gon: SD.G.on, gscr: SD.G.scr, bytes: N.bytes }; }')
        K = 0.5
        H.mouse.click(1050 * K, 480 * K); time.sleep(1); G.mouse.click(1050 * K, 480 * K); time.sleep(1)
        H.mouse.click(368 * K, 302 * K); time.sleep(3); n = net(H); print('host', n); code = n['code']
        G.mouse.click(977 * K, 302 * K); G.keyboard.type('qqqq'); G.keyboard.press('Enter'); t0 = time.time()
        while time.time() - t0 < 40 and net(G)['mode'] != 'solo': time.sleep(0.5)
        print('wrong code, after', round(time.time() - t0), 's:', net(G)['status']); time.sleep(2)
        G.mouse.click(977 * K, 302 * K); [G.keyboard.press('Backspace') for i in range(4)]; G.keyboard.type(code); G.keyboard.press('Enter'); t0 = time.time()
        while time.time() - t0 < 60 and net(G)['kind'] != 'green': time.sleep(0.5)
        print('linked after', round(time.time() - t0), 's'); time.sleep(2); print('H', net(H)['status']); print('G', net(G)['status'])
        H.keyboard.press('Enter'); time.sleep(6); print('race: host', net(H)['scr'], net(H)['g'], 'packet bytes', net(H)['bytes'], '| guest', net(G)['gon'], net(G)['gscr'])
        H.evaluate('() => { const R = SD.R; let n = 0; while (R.time < 3 && n++ < 1500) SIM.step(R, 0.025, { byTeam: { 7: {}, 6: {} } }); }')
        # how many of the host's packets arrive, and how big
        G.evaluate('() => { window.__n = 0; window.__last = SD.G.at; setInterval(() => { if (SD.G.at !== window.__last) { window.__last = SD.G.at; window.__n++; } }, 5); }')
        G.keyboard.down('KeyW'); G.keyboard.down('Space'); time.sleep(10)
        r = H.evaluate('() => { const r = SD.R.rival.active; return { thr: +r.throttle.toFixed(2), spr: r.sprint, t: +SD.R.time.toFixed(1) }; }'); G.keyboard.up('KeyW'); G.keyboard.up('Space')
        print('guest keys on the host:', r, '| packets seen by the guest in 10 s:', G.evaluate('() => window.__n'), '| last packet bytes', net(H)['bytes'])
        G.keyboard.press('KeyR'); time.sleep(2); print('guest R:', H.evaluate('() => SD.R.rival.relay.called'))
        G.keyboard.press('KeyP'); time.sleep(3); print('guest P:', net(H)['scr'], net(G)['gscr']); H.keyboard.press('KeyP'); time.sleep(3); print('host P:', net(H)['scr'], net(G)['gscr'])
        for i in range(400):
            if H.evaluate('() => { const R = SD.R; let n = 0; while (!R.finished && n++ < 1200) SIM.step(R, 0.025, { byTeam: { 7: {}, 6: {} } }); return R.finished; }'): break
            time.sleep(0.15)
        t0 = time.time()
        while time.time() - t0 < 90 and not (net(H)['scr'] == 'results' and net(G)['gscr'] == 'results'): time.sleep(0.5)
        print('results:', net(H)['scr'], net(G)['gscr'], 'results packet bytes', net(H)['bytes'], G.evaluate('() => { const r = JSON.parse(SD.slow()).result; return r && r.mine; }'))
        G.context.close(); time.sleep(6); print('guest closed:', net(H)['status'])
        print('\n'.join([l for l in logs if 'error' in l.lower()][:10]))
        b.close()
finally:
    srv.terminate(); ps.terminate()
