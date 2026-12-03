#!/usr/bin/env python3
"""Adds changeover practice to the game page.
  make_sandbox.py <index.html> <sandbox.html>     builds the stand-alone sandbox page (practice is the only event; settings panel)
  make_sandbox.py --app <index.html> <out.html>   adds Practice to the game itself as a multiplayer mode (fixed settings)
If the game page already has practice in it (--app run before), strip is not possible: start from a page without it.
Every edit is an exact-text replacement that must match once, so a change in the main game shows up as an error here."""
import sys, os
APP = sys.argv[1] == '--app'
if APP: sys.argv.pop(1)
TILT = sys.argv[1] == '--tilt'      # the sandbox page with tilt steering to try (not in the game yet)
if TILT: sys.argv.pop(1)
src, dst = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
s = open(src).read()
if 'RELAY_DEF' in s: sys.exit('this page already has changeover practice in it')
def rep(a, b, n=1):
    global s
    c = s.count(a)
    assert c == n, ('expected %d, found %d: %s' % (n, c, a[:90]))
    s = s.replace(a, b)
eng = open(os.path.join(here, 'engine_relay.js')).read()
ui = open(os.path.join(here, 'ui_practice.js')).read().replace('/*__SANDBOX__*/true', 'false' if APP else 'true')
css = open(os.path.join(here, 'practice.css')).read()
html = open(os.path.join(here, 'practice.html')).read()

# ---------------- page ----------------
if not APP:
    rep('<title>Six Days of Ghent</title>', '<title>Six Days — changeover sandbox</title>')
    rep('<link rel="manifest" href="manifest.webmanifest">\n', '')
    rep("if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});", "")
rep("  #mob .dim { opacity:.3; }", "  #mob .dim { opacity:.3; }\n" + css)
rep('<div class="overlay" id="home">', html + '<div class="overlay" id="home">')

# ---------------- engine ----------------
rep("  const EVENTS = {\n", "  const EVENTS = {\n    practice: { name: 'Changeover practice', placing: [], practice: true, rank: 'laps', lapPts: 0, sprintPts: [0, 0, 0, 0] },\n")
rep("    R.sprintLaps = sprintLaps; R.nextSprintLap = sprintLaps[0];",
    "    if (EV.practice) { R.timed = false; R.practice = true; sprintLaps.length = 0; sprintLaps.push(9999); R.laps = o.laps = 9999; R.time = 0; o.rollIn = 0; R.relayPar = Object.assign({}, RELAY_DEF, o.relayPar || {}); }\n    if (o.manual && !EV.solo && !R.relayPar) R.relayPar = Object.assign({}, RELAY_DEF, o.relayPar || {});   // a co-op race: the resting rider is ridden by the second player\n    R.sprintLaps = sprintLaps; R.nextSprintLap = sprintLaps[0];")
rep("      if (R.tt) {\n        // a timed run: one team on the track.",
    "      if (R.practice && !team.isPlayer) { team.out = true; team.active = null; act.role = 'off'; rest.role = 'off'; }   // an empty track: just the one team\n      if (R.tt) {\n        // a timed run: one team on the track.")
# the changeover itself
rep("    const out = team.active, fresh = partnerOf(out);\n    fresh.role = 'active'; fresh.dist = out.dist; fresh.s = out.s; fresh.latV = 0;",
    "    const out = team.active, fresh = partnerOf(out), man = R.relayPar && team === R.player && !R.opts.autopilot ? R.relayPar : null;\n    fresh.role = 'active'; fresh.latV = 0;\n    if (man) fresh.dist = out.dist + sd(out, fresh);          // the fresh rider carries on from where they are, not from the outgoing rider's place\n    else { fresh.dist = out.dist; fresh.s = out.s; }")
rep("    fresh.v = quality === 'perfect' ? out.v + 1.2 : quality === 'good' ? out.v - 0.4 : Math.max(8, out.v - 3.5);",
    "    if (man) fresh.v = slingSpeed(man, quality, out.v, fresh.v);\n    else fresh.v = quality === 'perfect' ? out.v + 1.2 : quality === 'good' ? out.v - 0.4 : Math.max(8, out.v - 3.5);")
rep("    team.active = fresh; team.lastDist = fresh.dist;", "    team.active = fresh; team.lastDist = man ? Math.min(team.lastDist, fresh.dist) : fresh.dist;   // the fresh rider may already be over the line the outgoing rider had not reached: still count the crossing")
rep("    out.role = 'rest'; out.v *= 0.85; out.targetH = LANE.relay;", "    out.role = 'rest'; out.v *= man ? man.outKeep : 0.85; out.manV = undefined; out.targetH = LANE.relay;")
rep("    if (p.role !== 'rest') { rl.state = 'idle'; return; }\n    const human = team.isPlayer && !R.opts.autopilot;",
    "    if (p.role !== 'rest') { rl.state = 'idle'; return; }\n    const human = team.isPlayer && !R.opts.autopilot;\n    if (R.relayPar && human && team === R.player) return manualRelay(R, team, dt, input || {});")
rep("  function restKinematics(r, dt, R) {\n", eng + "  function restKinematics(r, dt, R, input) {\n    if (R && R.relayPar && r.team === R.player && !R.opts.autopilot) return restManual(r, dt, R, input || {});\n")
rep("      if (r.role === 'rest') restKinematics(r, dt, R);", "      if (r.role === 'rest') restKinematics(r, dt, R, tin(r.team));")
rep("else if (R.tt) {} else if (R.elim) elimTactics(R);", "else if (R.tt || R.practice) {} else if (R.elim) elimTactics(R);")
rep("      if (R.lab || R.elim || R.tt) break;", "      if (R.lab || R.elim || R.tt || R.practice) break;")
rep("  return { EVENTS, eventResult,", "  return { RELAY_DEF, EVENTS, eventResult,")

# ---------------- menu ----------------
if APP:
    # in the game, practice is a multiplayer mode: co-op on an empty track
    rep('<option value="h2h">Head to head: a team each</option></select>', '<option value="h2h">Head to head: a team each</option><option value="practice">Practice: changeovers on an empty track (co-op)</option></select>')
    rep("    const mode = $('oMode').value; let eo;", "    const mode = NET.mode === 'host' && $('oMpMode').value === 'practice' ? 'practice' : $('oMode').value; let eo;")
    rep("    NET.h2h = !!d.hh; $('oMpMode').value = NET.h2h ? 'h2h' : 'coop';", "    NET.h2h = !!d.hh; $('oMpMode').value = NET.h2h ? 'h2h' : d.hp ? 'practice' : 'coop';")
    rep("hh: NET.h2h ? 1 : 0, scr, sh: NET.shoutOut };", "hh: NET.h2h ? 1 : 0, hp: $('oMpMode').value === 'practice' ? 1 : 0, scr, sh: NET.shoutOut };")
else:
    i = s.index('<select id="oMode">'); j = s.index('</select>', i)
    s = s[:i] + '<select id="oMode"><option value="practice" selected>Changeover practice (empty track, one team)</option>' + s[j:]
rep('      <label class="opt"><span>Rider who starts (rides, in one-rider events)</span>',
    '      <label class="opt"' + (' style="display:none"' if APP else '') + '><span>One player: you ride</span><select id="oPrac"><option value="both">Both riders (keyboard: WASD + arrows)</option><option value="racer">The racing rider (partner on autopilot)</option><option value="rester">The resting rider (partner on autopilot)</option></select></label>\n      <label class="opt"><span>Rider who starts (rides, in one-rider events)</span>')

# ---------------- UI ----------------
rep("    } else { SIX = null; curEv = { event: mode }; eo = { event: mode,", "    } else { SIX = null; curEv = { event: mode }; eo = mode === 'practice' ? { event: mode, crashes: false, relayPar: PRAC.par } : { event: mode,")
rep("    if (NET.mode === 'host') { NET.gameId++; R.qteGrace = 0.35; R.jointSling = !NET.h2h;",
    "    if (R.practice) { R.jointSling = NET.mode === 'host' ? !NET.h2h : pracRole() === 'both'; if (!mpOn()) setView(pracRole() === 'both' ? 'top' : 'cockpit'); }\n    if (NET.mode === 'host') { NET.gameId++; R.qteGrace = 0.35; if (!R.practice) R.jointSling = !NET.h2h;")
rep("  const GAME_KEYS = ['KeyW',", "  const GAME_KEYS = ['Enter', 'KeyW',")
rep("      if (e.code === 'KeyX') netSling();", "      if (e.code === 'KeyX') netSling();\n      if (e.code === 'Enter' && R && R.practice && !mpOn()) sling2 = true;")
rep("  const tacOn = () => tacPref && restingNow();", "  const tacOn = () => tacPref && restingNow() && !R.relayPar;   // a resting rider who is being ridden is riding, not watching")
rep("    if (coop() && !R.opts.autopilot) { const m = myRider(); if (m && (m.role === 'active' || m.role === 'rest')) return m; }\n    return R.player.active;",
    "    if (coop() && !R.opts.autopilot) { const m = myRider(); if (m && (m.role === 'active' || m.role === 'rest')) return m; }\n    if (R.practice && !mpOn() && pracRole() === 'rester' && R.player.active) { const p = SIM.partnerOf(R.player.active); if (p.role === 'rest') return p; }\n    return R.player.active;")
rep("    const src = NET.mode === 'host' && !iRace() ?", "    if (R.relayPar) return pracInput(first, loc);\n    const src = NET.mode === 'host' && !iRace() ?")
rep("    const o = NET.out, racing = iRace() && screen === 'race';", "    const o = NET.out, racing = (iRace() || (R && R.relayPar)) && screen === 'race';   // a ridden resting rider sends controls too")
rep("    S.move = R.move ? { lap0: R.move.lap0, t0: R.move.t0 } : null;", "    S.move = R.move ? { lap0: R.move.lap0, t0: R.move.t0 } : null;\n    if (R.relayPar) { const rl = R.player.relay; S.rl = { gap: r3(rl.gap), lat: r3(rl.lat), closing: r3(rl.closing), inLine: !!rl.inLine, reach: r3(rl.reach), cd: r3(rl.cd), passT: r3(rl.passT) }; S.par = R.relayPar; }")
rep("    R.counter = S.counter; R.move = S.move;", "    if (S.rl) Object.assign(R.player.relay, S.rl); if (S.par) R.relayPar = S.par;\n    R.counter = S.counter; R.move = S.move;")
rep("  function tickInput(first) {", ui + "  function tickInput(first) {")
# views
rep("    } else if (!MOB) {\n      const laps = R.toSprint / LAP, final = !R.timed && R.nextSprintLap === R.laps, live = !!R.sprint, blink", "    } else if (!MOB && !R.practice) {\n      const laps = R.toSprint / LAP, final = !R.timed && R.nextSprintLap === R.laps, live = !!R.sprint, blink")
rep("  function drawRiders() {\n    if (!R || R.time < 0) return;", "  function drawRiders() {\n    if (!R || R.time < 0 || R.practice) return;")
rep("    // the race in one line: top centre\n    if (R.time >= 0) {", "    // the race in one line: top centre\n    if (R.time >= 0 && !R.practice) {")
rep("    } else {\n      const laps = R.toSprint / LAP, final = !R.timed && R.nextSprintLap === R.laps, live = !!R.sprint;\n      const blink",
    "    } else if (R.practice) {\n      c.textAlign = 'center'; c.fillStyle = '#8b95a5'; c.font = '600 14px ui-monospace, monospace'; c.fillText('CHANGEOVER PRACTICE', OX, OY - 20);\n      const lq = R.lastQte; if (lq && lq.vOut !== undefined) { c.fillStyle = '#e6e9ee'; c.font = '700 20px ui-monospace, monospace'; c.fillText(lq.quality.toUpperCase() + ' · out at ' + (lq.vOut * 3.6).toFixed(0) + ' km/h', OX, OY + 14); }\n    } else {\n      const laps = R.toSprint / LAP, final = !R.timed && R.nextSprintLap === R.laps, live = !!R.sprint;\n      const blink")
rep("    const c = rctx, Wd = 210, Hd = 520, padX = 14, back = 16, ahead = 30, py",
    "    const vr0 = R && R.relayPar ? viewRider() : null, flip = vr0 && vr0.role === 'rest';   // the resting rider needs to see who is coming up behind\n    const c = rctx, Wd = 210, Hd = 520, padX = 14, back = flip ? 30 : 16, ahead = flip ? 16 : 30, py")
rep("    if (!R || !viewRider()) return;\n    const me = viewRider();\n    const yOf", "    if (!R || !viewRider()) return;\n    const me = viewRider();\n    if (R.relayPar) pracRadar(c, me, lx, d => Hd - (d + back) * py);\n    const yOf")
rep("    $('mHint').hidden = !sb.hidden ||", "    if (R.relayPar) pracMob();\n    $('mHint').hidden = !sb.hidden ||")
rep("    drawRadar();\n    if (!R) return;\n", "    drawRadar();\n    pracRender();\n    if (!R) return;\n")
rep("window.__game = { get R() { return R; },", "window.__game = { get PRAC() { return PRAC; }, get R() { return R; },")
# co-op races use the ridden resting rider too
rep("NET.h2h ? { rival: 5, rivalStart: 'R' } : {}));", "NET.h2h ? { rival: 5, rivalStart: 'R' } : {}, NET.mode === 'host' && !NET.h2h && mode !== 'practice' ? { manual: true } : {}));")
rep("tap('mViewB', () => { if (restingNow()) tacPref", "tap('mViewB', () => { if (restingNow() && !R.relayPar) tacPref")
rep("' · RESTING — R to drop in'", "(R.relayPar ? ' · RESTING — ride down beside your partner to change' : ' · RESTING — R to drop in')")
rep("(racing ? '' : ' — tap DROP IN')", "(racing ? '' : R.relayPar ? ' — ride down to them' : ' — tap DROP IN')")
rep("(racing ? '' : ' — press R')", "(racing ? '' : R.relayPar ? ' — ride down to them' : ' — press R')")
rep("!a ? 'RESTING · recovering' :", "!a ? restCue() :")
# ---------- cues in every mode: the pass point, the slingshot glow, combo call-outs ----------
cues = open(os.path.join(here, 'ui_cues.js')).read()
rep("  function tickInput(first) {", cues + "  function tickInput(first) {")
rep("// ---------- cockpit + HUD ----------", open(os.path.join(here, 'cock_zone.js')).read() + "// ---------- cockpit + HUD ----------")
rep("  drawScene(R, me);\n", "  drawScene(R, me);\n  if (R._zone) drawZone(R._zone);\n")
rep("</style>", open(os.path.join(here, 'cues.css')).read() + "</style>")
rep("    const tac = tacOn(); document.body.classList.toggle('tactic', tac && MOB);", "    if (R) R._zone = cueZone();\n    const tac = tacOn(); document.body.classList.toggle('tactic', tac && MOB);")
rep("    drawToast(); if (MOB) mobRender();", "    cueTrack(); cueDraw(); drawToast(); if (MOB) mobRender();")
rep("c.fillText(sl ? '» SLINGSHOT »' : inD ? '◀ IN THE DRAFT  −'", "c.fillText(sl ? '» SLINGSHOT »' : cueReady(me) ? '» SLINGSHOT READY — PULL OUT »' : inD ? '◀ IN THE DRAFT  −'", 2)
rep("c.fillStyle = sl ? '#60a5fa' : inD ? '#22c55e' : '#f59e0b';", "c.fillStyle = sl || cueReady(me) ? '#60a5fa' : inD ? '#22c55e' : '#f59e0b';", 2)
rep("sl ? '» SLINGSHOT »' : inD ? '◀ IN THE DRAFT · saving '", "sl ? '» SLINGSHOT »' : cueReady(gr) ? '» SLINGSHOT READY · pull out to pass »' : inD ? '◀ IN THE DRAFT · saving '")
rep("el.style.background = !a || R.time < 0 ? '#3a4352' : sl ? '#2563eb' :", "el.classList.toggle('ssr', cueReady(gr)); el.style.background = !a || R.time < 0 ? '#3a4352' : sl || cueReady(gr) ? '#2563eb' :")
rep("window.__game = { get PRAC() { return PRAC; },", "window.__game = { get CUE() { return CUE; }, get PRAC() { return PRAC; },")
if TILT:
    rep("<title>Six Days — changeover sandbox</title>", "<title>Six Days — tilt steering test</title>")
    rep('<option value="on">On</option><option value="off">Off</option></select></label>', '<option value="on">On</option><option value="off">Off</option></select></label>\n      <label class="opt"><span>Tilt steering (test)</span><select id="oTilt"><option value="off">Off: thumb pad</option><option value="on">On: tip the phone like a steering wheel</option><option value="rev">On, reversed</option></select></label>\n      <label class="opt"><span>Tilt sensitivity</span><select id="oTiltS"><option value="28">Low (full steer at 28°)</option><option value="20">Medium (20°)</option><option value="13">High (13°)</option></select></label>\n      <label class="opt"><span>Tilt for effort (test)</span><select id="oTiltE"><option value="off">Off: thumb pad</option><option value="on">On: tip away to raise, level to hold, tip back to ease</option><option value="rev">On, reversed</option></select></label>')
    rep('<div class="note" id="setNote" hidden>The host sets the race.</div>', '<div class="note" id="setNote" hidden>The host sets the race.</div>\n    <div class="note" id="tiltNote" style="margin-top:6px;color:var(--amber)"></div>')
    rep('<button class="mbtn" id="mViewB"', '<button class="mbtn" id="mTiltB" aria-label="Re-centre tilt steering" hidden>CENTRE</button>\n    <button class="mbtn" id="mViewB"')
    rep("  if (isTouch()) $('oPrac').value = 'rester';", "  if (isTouch()) $('oPrac').value = 'racer';   // tilt test: ride the racing rider on your own")
    rep("  function tickInput(first) {", open(os.path.join(here, 'ui_tilt.js')).read() + "  function tickInput(first) {")
    rep("+ touch.steer))", "+ touch.steer + tiltSteer()))", 2)
    rep("+ touch.thr))", "+ touch.thr + tiltThr()))", 2)
    rep("</style>", "  /* tilt for both steering and effort: the thumb pad goes and the gauges sit in its corner */\n  body.mob.tiltui #mob .bl { display:none; }\n  body.mob.tiltui #mob .bc { left:calc(14px + env(safe-area-inset-left)); bottom:14px; transform:scale(var(--k)); transform-origin:0 100%; }\n</style>")
    rep("  function resume() { screen = 'race';", "  function resume() { tiltCentre(); screen = 'race';")
    rep("    cueTrack(); cueDraw(); drawToast();", "    tiltShow(); cueTrack(); cueDraw(); drawToast();")
    rep("window.__game = { get CUE() { return CUE; },", "window.__game = { get TILT() { return TILT; }, get CUE() { return CUE; },")
open(dst, 'w').write(s)
print('built', dst, len(s))
