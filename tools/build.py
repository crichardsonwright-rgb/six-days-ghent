#!/usr/bin/env python3
"""Build the app from the one game page.

  python3 tools/build.py                 writes index.html, sandbox.html and tilt.html in the project root
  python3 tools/build.py --artifact OUT  also writes OUT: the game without the files that only exist beside the app
                                         (linking library, manifest, icons, offline copy), for the Claude artifact copy

It also builds manager.html, the Six-Day Manager: a separate page with the game underneath, from manager/ (see manager/README.md),
and runs manager/test/contract.js, which stops the build if the race engine no longer offers what the manager uses.

tools/base/game.html is the game page WITHOUT the changeover mechanic. Race, AI and menu changes are made there.
tools/sandbox/make_sandbox.py adds the changeover mechanic, Practice mode and the on-screen cues on top of it.
After a build that changes index.html, bump VERSION in sw.js so phones drop their old offline copy.
"""
import os, re, shutil, subprocess, sys, tempfile
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
base = os.path.join(root, 'tools', 'base', 'game.html')
mk = os.path.join(root, 'tools', 'sandbox', 'make_sandbox.py')
subprocess.run([sys.executable, mk, '--app', base, os.path.join(root, 'index.html')], check=True)
subprocess.run([sys.executable, mk, base, os.path.join(root, 'sandbox.html')], check=True)
subprocess.run([sys.executable, mk, '--tilt', base, os.path.join(root, 'tilt.html')], check=True)
def artifact_copy(a):
    """The game without the files that only exist beside the app: linking library, manifest, icons, offline copy."""
    for pat in [r'<link rel="manifest"[^>]*>\n', r'<link rel="apple-touch-icon"[^>]*>\n', r'<link rel="icon"[^>]*>\n',
                r'<script src="https://unpkg.com/peerjs[^>]*></script>\n', r"<script>\n// installed as an app: keep a copy for offline play\n.*?</script>\n"]:
        a, n = re.subn(pat, '', a, flags=re.S)
        assert n == 1, 'artifact copy: pattern no longer matches: ' + pat
    return a
game = artifact_copy(open(os.path.join(root, 'index.html')).read())
if '--artifact' in sys.argv:
    out = sys.argv[sys.argv.index('--artifact') + 1]
    open(out, 'w').write(game)
    print('artifact copy', out, len(game))
# the Six-Day Manager: its own page, built on the same game, so the two always share one engine
with tempfile.TemporaryDirectory() as tmp:
    g = os.path.join(tmp, 'game.html'); open(g, 'w').write(game)
    subprocess.run([sys.executable, os.path.join(root, 'manager', 'make_manager.py'), g, os.path.join(root, 'manager.html')], check=True)
if shutil.which('node'):
    r = subprocess.run(['node', os.path.join(root, 'manager', 'test', 'contract.js'), os.path.join(root, 'index.html')])
    if r.returncode: sys.exit('build stopped: the manager no longer fits the race engine (manager/test/contract.js above)')
else:
    print('WARNING: node not found, so the engine-manager contract was not checked (manager/test/contract.js)')
# the manager as an app that plays offline, with races ridden in the Godot version (needs the Godot page in godot/ to be on the same engine)
subprocess.run([sys.executable, os.path.join(root, 'manager', 'make_app.py')], check=True)
