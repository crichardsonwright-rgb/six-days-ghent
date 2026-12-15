#!/usr/bin/env python3
"""Take the race engine out of the game page, unchanged, for the Godot front end.
   usage: extract_engine.py GAME_HTML OUT_DIR"""
import re, sys, os
src = open(sys.argv[1]).read(); out = sys.argv[2]
blocks = [m.group(1) for m in re.finditer(r'<script>(.*?)</script>', src, re.S)]
eng = [b for b in blocks if 'const SIM = (() =>' in b]
assert len(eng) == 1, 'expected exactly one engine block'
ui = [b for b in blocks if re.search(r'const RULES = \{', b)]
rules = re.search(r'const RULES = (\{[^}]*\});', ui[0]).group(1)
open(os.path.join(out, 'sim.js'), 'w').write(eng[0] + '\n;(typeof window !== "undefined" ? window : globalThis).SIM = SIM;\n')
b = open(os.path.join(out, 'bridge.js')).read()
b = re.sub(r'/\*__RULES__\*/\{[^}]*\}', '/*__RULES__*/' + rules, b)
open(os.path.join(out, 'bridge.js'), 'w').write(b)
print('engine', len(eng[0]), 'bytes; rules', rules)
