#!/usr/bin/env python3
"""Adds the Six-Day Manager to the game page, as a layer on top. Nothing in the game or its engine is edited.

  make_manager.py <game.html> <manager.html>            the game with the manager on top (races can be watched, skipped or ridden)
  make_manager.py --tile <game.html> <out.html>         the same, but the page opens on the game and the manager is a tile on its opening screen
  make_manager.py --pack <bundle.txt>                   packs the source files into one text file
  make_manager.py --bundle <bundle.txt> <game> <out>    builds from that one file instead of the src folder

Three insertions, each at a place that must be found exactly once: the tap after the engine script, the stylesheet, and the manager itself before </body>."""
import sys, os
def opt(name, takes_value=False):
    if name not in sys.argv: return None
    i = sys.argv.index(name); sys.argv.pop(i)
    return sys.argv.pop(i) if takes_value else True
TILE, BUNDLE, PACK = opt('--tile'), opt('--bundle', True), opt('--pack', True)
src, dst = (sys.argv + [None, None])[1:3]
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'src')
FILES = ['tap.js', 'style.css', 'page.html', 'data1.js', 'model1.js', 'model2.js', 'data2.js', 'bridge.js', 'goals.js', 'season.js', 'ui1.js', 'ui2.js', 'ride.js']
MARK = '=====8<===== FILE: '
if BUNDLE:      # the sources packed in one text file (as kept in the Claude project), instead of the src folder
    parts = open(BUNDLE, encoding='utf-8').read().split(MARK)[1:]
    packed = {p.split('\n', 1)[0].strip(): p.split('\n', 1)[1] for p in parts}
    rd = lambda f: packed[f]
else:
    rd = lambda f: open(os.path.join(here, f), encoding='utf-8').read()
if PACK:
    head = "Six-Day Manager: the manager layer's source files in one text file. Build with: make_manager.py --bundle THIS_FILE <game.html> <manager.html>\n"
    open(PACK, 'w', encoding='utf-8').write(head + ''.join(MARK + f + '\n' + rd(f) for f in FILES) + MARK + 'make_manager.py\n' + open(os.path.abspath(__file__), encoding='utf-8').read())
    print('packed', PACK); sys.exit(0)
s = open(src, encoding='utf-8').read()
if 'MGTAP' in s: sys.exit('this page already has the manager in it')
def rep(a, b):
    global s
    assert s.count(a) == 1, 'expected once, found %d: %s' % (s.count(a), a[:80])
    s = s.replace(a, b)
ENGINE_END = "if (typeof module !== 'undefined') module.exports = SIM;\n\n</script>\n"
rep(ENGINE_END, ENGINE_END + '<script>\n' + rd('tap.js') + '</script>\n')
def scope(css):
    """Every manager rule is written under #mg, so the game's own styles can neither leak in nor be changed."""
    out, kf = [], []
    import re
    def fix(sel):
        return ', '.join(x.strip() if x.strip().startswith('#mg') else '#mg ' + x.strip() for x in sel.split(','))
    for m in re.finditer(r'([^{}]*)([{}])', css):
        head, br = m.group(1), m.group(2)
        if br == '{':
            h = head.strip()
            if h.startswith('@'): out.append(head + '{'); kf.append(h.startswith('@keyframes')); continue
            if kf and kf[-1] is not None and True in kf: out.append(head + '{'); kf.append(None); continue
            kf.append(None)
            if False: pass
            else:
                cm = re.match(r'(\s*(?:/\*.*?\*/\s*)*)(.*)', head, re.S)
                out.append(cm.group(1) + fix(cm.group(2)) + ' {')
        else:
            out.append(head + '}')
            if kf: kf.pop()
    return ''.join(out) + css[css.rfind('}') + 1:]
i = s.index('</style>'); s = s[:i] + scope(rd('style.css')) + s[i:]
js = '\n'.join(rd(f).replace("if (typeof module !== 'undefined') module.exports = MGR_DATA;", '') for f in FILES if f.endswith('.js') and f != 'tap.js')
boot = """
// open the manager; a tile on the game's opening screen brings it back
(() => { const $ = id => document.getElementById(id); MG.boot(); $('mg').hidden = %s;
  const foot = document.querySelector('#home .homefoot'); if (foot) { const b = document.createElement('button'); b.textContent = 'Six-Day Manager'; b.addEventListener('click', () => { $('mg').hidden = false; MG.render(); }); foot.insertBefore(b, foot.firstChild); } })();
""" % ('true' if TILE else 'false')
rep('</body>', rd('page.html') + '<script>\n' + js + boot + '</script>\n</body>')
rep('<style>', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Barlow:ital,wght@0,400;0,500;0,600;0,700;1,500&display=swap">\n<style>') if s.count('<style>') == 1 else None
if not TILE: rep('<title>Six Days of Ghent</title>', '<title>Six-Day Manager</title>')
open(dst, 'w', encoding='utf-8').write(s)
print('wrote', dst, len(s))
