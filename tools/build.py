#!/usr/bin/env python3
"""Build the app from the one game page.

  python3 tools/build.py                 writes index.html, sandbox.html and tilt.html in the project root
  python3 tools/build.py --artifact OUT  also writes OUT: the game without the files that only exist beside the app
                                         (linking library, manifest, icons, offline copy), for the Claude artifact copy

tools/base/game.html is the game page WITHOUT the changeover mechanic. Race, AI and menu changes are made there.
tools/sandbox/make_sandbox.py adds the changeover mechanic, Practice mode and the on-screen cues on top of it.
After a build that changes index.html, bump VERSION in sw.js so phones drop their old offline copy.
"""
import os, re, subprocess, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
base = os.path.join(root, 'tools', 'base', 'game.html')
mk = os.path.join(root, 'tools', 'sandbox', 'make_sandbox.py')
subprocess.run([sys.executable, mk, '--app', base, os.path.join(root, 'index.html')], check=True)
subprocess.run([sys.executable, mk, base, os.path.join(root, 'sandbox.html')], check=True)
subprocess.run([sys.executable, mk, '--tilt', base, os.path.join(root, 'tilt.html')], check=True)
if '--artifact' in sys.argv:
    out = sys.argv[sys.argv.index('--artifact') + 1]
    a = open(os.path.join(root, 'index.html')).read()
    for pat in [r'<link rel="manifest"[^>]*>\n', r'<link rel="apple-touch-icon"[^>]*>\n', r'<link rel="icon"[^>]*>\n',
                r'<script src="https://unpkg.com/peerjs[^>]*></script>\n', r"<script>\n// installed as an app: keep a copy for offline play\n.*?</script>\n"]:
        a, n = re.subn(pat, '', a, flags=re.S)
        assert n == 1, 'artifact copy: pattern no longer matches: ' + pat
    open(out, 'w').write(a)
    print('artifact copy', out, len(a))
