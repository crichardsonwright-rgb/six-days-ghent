#!/usr/bin/env python3
"""Builds the Six-Day Manager as an app that installs to a phone and plays offline, with races ridden in the Godot version.

  python3 manager/make_app.py        writes six-day-manager/ in the project root

It reads the race engine and rules from index.html, the manager from manager/src, its app parts from manager/app, and the built Godot page from godot/.
Run it after tools/build.py (which calls it) and after every Godot export copied into godot/: sw.js holds a fingerprint of each file, Godot's included."""
import hashlib, json, os, re, shutil, sys
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here); out = os.path.join(root, 'six-day-manager')
rd = lambda *p: open(os.path.join(*p), encoding='utf-8').read()
src = lambda f: rd(here, 'src', f)
app = lambda f: rd(here, 'app', f)
# make_manager.py is a script: only its rule for keeping every style under #mg is wanted here
mk = rd(here, 'make_manager.py'); ns = {}; exec(mk[mk.index('def scope(css):'):mk.index("i = s.index('</style>')")], ns); scope = ns['scope']
page = rd(root, 'index.html'); blocks = re.findall(r'<script>(.*?)</script>', page, re.S)
engine = [b for b in blocks if 'const SIM = (() =>' in b]; assert len(engine) == 1, 'expected one engine block'
rules = re.search(r'const RULES = (\{[^}]*\});', '\n'.join(blocks)).group(1)
if not rd(root, 'godot-project', 'web', 'sim.js').startswith(engine[0]): sys.exit('stopped: the Godot version has an older race engine. Run godot-project/tools/extract_engine.py, export, copy to godot/, then this again')
fonts = ''
for f in sorted(os.listdir(os.path.join(here, 'app', 'fonts'))):
    m = re.match(r'(barlow(?:-condensed)?)-(latin(?:-ext)?)-(\d+)-(\w+)\.woff2', f)
    if m: fonts += "@font-face { font-family:'%s'; font-weight:%s; font-style:%s; font-display:swap; src:url(fonts/%s) format('woff2'); unicode-range:%s; }\n" % (
        'Barlow Condensed' if 'condensed' in m[1] else 'Barlow', m[3], m[4], f, 'U+0100-02BA, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C0' if m[2] == 'latin-ext' else 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02DC, U+2000-206F, U+20AC, U+2122, U+2190-2193, U+2212, U+2215')
FILES = ['data1.js', 'model1.js', 'model2.js', 'data2.js', 'bridge.js', 'goals.js', 'season.js', 'ui1.js', 'ui2.js']
js = '\n'.join(src(f).replace("if (typeof module !== 'undefined') module.exports = MGR_DATA;", '') for f in FILES)
html = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Six-Day Manager</title>
<meta name="theme-color" content="#0a171d">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Six-Day Manager">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png">
<link rel="icon" href="icon-192.png">
<style>
""" + fonts + scope(src('style.css')) + app('app.css') + """</style>
</head>
<body>
""" + src('page.html').replace('<div id="mg" hidden>', '<div id="mg">') + '<script>' + engine[0] + '</script>\n<script>\nSIM.gameRules = ' + rules + ';\n' + src('tap.js') + '</script>\n<script>\n' + js + '\n' + app('app.js') + 'MG.boot();\n</script>\n</body>\n</html>\n'
# the race: Godot's own page, one folder up, with the manager's side added
race = rd(root, 'godot', 'index.html')
def rep(a, b):
    global race
    assert race.count(a) == 1, 'Godot page: expected once, found %d: %s' % (race.count(a), a); race = race.replace(a, b)
rep('<meta charset="utf-8">', '<meta charset="utf-8">\n\t\t<base href="../godot/">')
rep('<link rel="manifest" href="manifest.webmanifest">\n', '')
rep('</head>', '<style>\n' + re.sub(r'url\(', 'url(../six-day-manager/', fonts) + app('race.css') + '</style>\n<script>\nwindow.MG = {};\n' + src('bridge.js') + app('race.js') + '</script>\n</head>')
if os.path.isdir(out): shutil.rmtree(out)
os.makedirs(out); shutil.copytree(os.path.join(here, 'app', 'fonts'), os.path.join(out, 'fonts'))
for f in os.listdir(os.path.join(here, 'app')):
    if f.endswith(('.png', '.webmanifest')): shutil.copy(os.path.join(here, 'app', f), out)
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(html); open(os.path.join(out, 'race.html'), 'w', encoding='utf-8').write(race)
files = {}
def add(p): b = open(os.path.join(root, p), 'rb').read(); files[p] = [hashlib.sha256(b).hexdigest()[:16], len(b)]
for d, _, fs in os.walk(out):
    for f in sorted(fs):
        if not f.endswith('.txt'): add(os.path.relpath(os.path.join(d, f), root).replace(os.sep, '/'))
for f in ['index.js', 'index.wasm', 'index.pck', 'index.png', 'index.icon.png', 'index.apple-touch-icon.png', 'index.audio.worklet.js', 'index.audio.position.worklet.js']: add('godot/' + f)
open(os.path.join(out, 'sw.js'), 'w', encoding='utf-8').write(app('sw.js').replace('/*__FILES__*/{}', json.dumps(files, indent=0, sort_keys=True)))
print('wrote six-day-manager/', len(files), 'files,', round(sum(v[1] for v in files.values()) / 1e6, 1), 'MB offline')
