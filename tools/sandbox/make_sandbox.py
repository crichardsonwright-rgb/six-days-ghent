#!/usr/bin/env python3
"""Builds sandbox.html (the changeover practice sandbox) from the game's index.html.
Usage: make_sandbox.py <index.html> <sandbox.html>
Every edit is an exact-text replacement that must match once, so a change in the main game shows up as an error here."""
import sys, os
src, dst = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
s = open(src).read()
def rep(a, b, n=1):
    global s
    c = s.count(a)
    assert c == n, ('expected %d, found %d: %s' % (n, c, a[:90]))
    s = s.replace(a, b)
eng = open(os.path.join(here, 'engine_relay.js')).read()
ui = open(os.path.join(here, 'ui_practice.js')).read()
css = open(os.path.join(here, 'practice.css')).read()
html = open(os.path.join(here, 'practice.html')).read()

# ---------------- page ----------------
rep('<title>Six Days of Ghent</title>', '<title>Six Days — changeover sandbox</title>')
rep('<link rel="manifest" href="manifest.webmanifest">\n', '')
rep("if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});", "")
rep("  #mob .dim { opacity:.3; }", "  #mob .dim { opacity:.3; }\n" + css)
rep('<div class="overlay" id="home">', html + '<div class="overlay" id="home">')

# ---------------- engine ----------------
rep("  const EVENTS = {\n", "  const EVENTS = {\n    practice: { name: 'Changeover practice', placing: [], practice: true, rank: 'laps', lapPts: 0, sprintPts: [0, 0, 0, 0] },\n")
rep("    R.sprintLaps = sprintLaps; R.nextSprintLap = sprintLaps[0];",
    "    if (EV.practice) { R.timed = false; R.practice = true; sprintLaps.length = 0; sprintLaps.push(9999); R.laps = o.laps = 9999; R.time = 0; o.rollIn = 0; R.relayPar = Object.assign({}, RELAY_DEF, o.relayPar || {}); }\n    R.sprintLaps = sprintLaps; R.nextSprintLap = sprintLaps[0];")
rep("      if (R.tt) {\n        // a timed run: one team on the track.",
    "      if (R.practice && !team.isPlayer) { team.out = true; team.active = null; act.role = 'off'; rest.role = 'off'; }   // an empty track: just the one team\n      if (R.tt) {\n        // a timed run: one team on the track.")
# the changeover itself
rep("    const out = team.active, fresh = partnerOf(out);\n    fresh.role = 'active'; fresh.dist = out.dist; fresh.s = out.s; fresh.latV = 0;",
    "    const out = team.active, fresh = partnerOf(out), man = R.relayPar && team === R.player && !R.opts.autopilot ? R.relayPar : null;\n    fresh.role = 'active'; fresh.latV = 0;\n    if (man) fresh.dist = out.dist + sd(out, fresh);          // the fresh rider carries on from where they are, not from the outgoing rider's place\n    else { fresh.dist = out.dist; fresh.s = out.s; }")
rep("    fresh.v = quality === 'perfect' ? out.v + 1.2 : quality === 'good' ? out.v - 0.4 : Math.max(8, out.v - 3.5);",
    "    if (man) fresh.v = slingSpeed(man, quality, out.v, fresh.v, fresh.diveT > 0 ? fresh.diveBoost : 0);\n    else fresh.v = quality === 'perfect' ? out.v + 1.2 : quality === 'good' ? out.v - 0.4 : Math.max(8, out.v - 3.5);")
rep("    out.role = 'rest'; out.v *= 0.85; out.targetH = LANE.relay;", "    out.role = 'rest'; out.v *= man ? man.outKeep : 0.85; out.manV = undefined; out.targetH = LANE.relay;")
rep("    if (p.role !== 'rest') { rl.state = 'idle'; return; }\n    const human = team.isPlayer && !R.opts.autopilot;",
    "    if (p.role !== 'rest') { rl.state = 'idle'; return; }\n    const human = team.isPlayer && !R.opts.autopilot;\n    if (R.relayPar && human && team === R.player) return manualRelay(R, team, dt, input || {});")
rep("  function restKinematics(r, dt, R) {\n", eng + "  function restKinematics(r, dt, R, input) {\n    if (R && R.relayPar && r.team === R.player && !R.opts.autopilot) return restManual(r, dt, R, input || {});\n")
rep("      if (r.role === 'rest') restKinematics(r, dt, R);", "      if (r.role === 'rest') restKinematics(r, dt, R, tin(r.team));")
rep("else if (R.tt) {} else if (R.elim) elimTactics(R);", "else if (R.tt || R.practice) {} else if (R.elim) elimTactics(R);")
rep("      if (R.lab || R.elim || R.tt) break;", "      if (R.lab || R.elim || R.tt || R.practice) break;")
rep("  return { EVENTS, eventResult,", "  return { RELAY_DEF, EVENTS, eventResult,")

# ---------------- menu ----------------
i = s.index('<select id="oMode">'); j = s.index('</select>', i)
s = s[:i] + '<select id="oMode"><option value="practice" selected>Changeover practice (empty track, one team)</option>' + s[j:]
rep('      <label class="opt"><span>Rider who starts (rides, in one-rider events)</span>',
    '      <label class="opt"><span>One player: you ride</span><select id="oPrac"><option value="both">Both riders (keyboard: WASD + arrows)</option><option value="racer">The racing rider (partner on autopilot)</option><option value="rester">The resting rider (partner on autopilot)</option></select></label>\n      <label class="opt"><span>Rider who starts (rides, in one-rider events)</span>')

# ---------------- UI ----------------
rep("    } else { SIX = null; curEv = { event: mode }; eo = { event: mode,", "    } else { SIX = null; curEv = { event: mode }; eo = mode === 'practice' ? { event: mode, crashes: false, relayPar: PRAC.par } : { event: mode,")
rep("    if (NET.mode === 'host') { NET.gameId++; R.qteGrace = 0.35; R.jointSling = !NET.h2h;",
    "    if (R.practice) { R.jointSling = NET.mode === 'host' ? !NET.h2h : pracRole() === 'both'; if (!mpOn()) setView(pracRole() === 'both' ? 'top' : 'cockpit'); }\n    if (NET.mode === 'host') { NET.gameId++; R.qteGrace = 0.35; if (!R.practice) R.jointSling = !NET.h2h;")
rep("  const GAME_KEYS = ['KeyW',", "  const GAME_KEYS = ['Enter', 'KeyW',")
rep("      if (e.code === 'KeyX') netSling();", "      if (e.code === 'KeyX') netSling();\n      if (e.code === 'Enter' && R && R.practice && !mpOn()) sling2 = true;")
rep("  const tacOn = () => tacPref && restingNow();", "  const tacOn = () => tacPref && restingNow() && !R.practice;   // in practice the resting rider is riding, not watching")
rep("    if (coop() && !R.opts.autopilot) { const m = myRider(); if (m && (m.role === 'active' || m.role === 'rest')) return m; }\n    return R.player.active;",
    "    if (coop() && !R.opts.autopilot) { const m = myRider(); if (m && (m.role === 'active' || m.role === 'rest')) return m; }\n    if (R.practice && !mpOn() && pracRole() === 'rester' && R.player.active) { const p = SIM.partnerOf(R.player.active); if (p.role === 'rest') return p; }\n    return R.player.active;")
rep("    const src = NET.mode === 'host' && !iRace() ?", "    if (R.practice) return pracInput(first, loc);\n    const src = NET.mode === 'host' && !iRace() ?")
rep("    const o = NET.out, racing = iRace() && screen === 'race';", "    const o = NET.out, racing = (iRace() || (R && R.practice)) && screen === 'race';   // in practice the resting rider is ridden too")
rep("    S.move = R.move ? { lap0: R.move.lap0, t0: R.move.t0 } : null;", "    S.move = R.move ? { lap0: R.move.lap0, t0: R.move.t0 } : null;\n    if (R.practice) { const rl = R.player.relay; S.rl = { gap: r3(rl.gap), lat: r3(rl.lat), closing: r3(rl.closing), inLine: !!rl.inLine, reach: r3(rl.reach), cd: r3(rl.cd) }; S.par = R.relayPar; }")
rep("    R.counter = S.counter; R.move = S.move;", "    if (S.rl) Object.assign(R.player.relay, S.rl); if (S.par) R.relayPar = S.par;\n    R.counter = S.counter; R.move = S.move;")
rep("  function tickInput(first) {", ui + "  function tickInput(first) {")
# views
rep("    } else if (!MOB) {\n      const laps = R.toSprint / LAP, final = !R.timed && R.nextSprintLap === R.laps, live = !!R.sprint, blink", "    } else if (!MOB && !R.practice) {\n      const laps = R.toSprint / LAP, final = !R.timed && R.nextSprintLap === R.laps, live = !!R.sprint, blink")
rep("  function drawRiders() {\n    if (!R || R.time < 0) return;", "  function drawRiders() {\n    if (!R || R.time < 0 || R.practice) return;")
rep("    // the race in one line: top centre\n    if (R.time >= 0) {", "    // the race in one line: top centre\n    if (R.time >= 0 && !R.practice) {")
rep("    } else {\n      const laps = R.toSprint / LAP, final = !R.timed && R.nextSprintLap === R.laps, live = !!R.sprint;\n      const blink",
    "    } else if (R.practice) {\n      c.textAlign = 'center'; c.fillStyle = '#8b95a5'; c.font = '600 14px ui-monospace, monospace'; c.fillText('CHANGEOVER PRACTICE', OX, OY - 20);\n      const lq = R.lastQte; if (lq && lq.vOut !== undefined) { c.fillStyle = '#e6e9ee'; c.font = '700 20px ui-monospace, monospace'; c.fillText(lq.quality.toUpperCase() + ' · out at ' + (lq.vOut * 3.6).toFixed(0) + ' km/h', OX, OY + 14); }\n    } else {\n      const laps = R.toSprint / LAP, final = !R.timed && R.nextSprintLap === R.laps, live = !!R.sprint;\n      const blink")
rep("    const c = rctx, Wd = 210, Hd = 520, padX = 14, back = 16, ahead = 30, py",
    "    const vr0 = R && R.practice ? viewRider() : null, flip = vr0 && vr0.role === 'rest';   // the resting rider needs to see who is coming up behind\n    const c = rctx, Wd = 210, Hd = 520, padX = 14, back = flip ? 30 : 16, ahead = flip ? 16 : 30, py")
rep("    if (!R || !viewRider()) return;\n    const me = viewRider();\n    const yOf", "    if (!R || !viewRider()) return;\n    const me = viewRider();\n    if (R.practice) pracRadar(c, me, lx, d => Hd - (d + back) * py);\n    const yOf")
rep("    $('mHint').hidden = !sb.hidden ||", "    if (R.practice) pracMob();\n    $('mHint').hidden = !sb.hidden ||")
rep("    drawRadar();\n    if (!R) return;\n", "    drawRadar();\n    pracRender();\n    if (!R) return;\n")
rep("window.__game = { get R() { return R; },", "window.__game = { get PRAC() { return PRAC; }, get R() { return R; },")
open(dst, 'w').write(s)
print('built', dst, len(s))
