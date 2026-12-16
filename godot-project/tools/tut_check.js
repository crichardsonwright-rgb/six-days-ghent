// The scripted lessons (taking a lap, and the five on tactics) ridden in node by a test rider doing what the tasks say, through the bridge's
// test door (SD.step, SD.tutGo). No browser needed, a second or two a lesson.
//   node tools/tut_check.js              every scripted lesson, three seeds each, one line a run
//   node tools/tut_check.js 7 '{"verbose":true}'    one lesson (its index in LESSONS), printing what the HUD would say every two seconds
// Options: seed, rider ('R' or 'S'), eff (the effort held in the chase and lap lessons), late, lazy, wait (seconds dawdling beside the stalled group), verbose.
const W = require('path').join(__dirname, '..', 'web') + '/';
global.SIM=require(W+'sim.js'); require(W+'bridge.js'); const SD=globalThis.SD;
const up = (a, to) => a.throttle < to - 0.01 ? 0.0125 : a.throttle > to + 0.01 ? -0.0125 : 0;
const LANE=0.10;
const BOT = {
  // reading the race: effort to 100%, sit on the wheel, watch the attack go, out and 120% to 25% red, then ease and drop onto the last wheel
  1: (k, a, R, w) => {
    const behind = R.teams.filter(t => t.pup && t.pup.grp === 'bunch' && t.active.dist < a.dist + 1).length;
    if (k <= 2) return { steer: a.h > 0.105 ? -1 : 0, throttleDelta: up(a, 1.0) };
    if (k === 3) return { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 1.2) };
    return behind > 1 ? { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 0.6) } : behind ? { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 1.0) } : { steer: a.h > 0.105 ? -1 : 0, throttleDelta: up(a, 1.1) };
  },
  5: (k, a, R, w) => {
    const lead = a.nb.lead, tail=Math.min(...R.teams.filter(t=>t.pup&&t.pup.grp==='bunch').map(t=>t.active.dist));
    if (k === 0) return { steer: a.h > 0.12 ? -1 : 0, throttleDelta: up(a, 1.0) };
    if (k === 1) return { steer: a.h < 0.3 ? 1 : 0, throttleDelta: 0.0125, sprint: true };
    if (k === 2) return { steer: a.h < 0.3 && w.d < 3 ? 1 : w.d > 5 && a.h > 0.12 ? -1 : 0, sprint: true };
    if (k === 3) return { steer: a.h > 0.12 ? -1 : 0, throttleDelta: up(a, w.eff || 1.05) };
    return { steer: a.h > 0.12 ? -1 : 0, sprint: true };
  },
  7: (k, a, R, w) => {
    if (k === 0) { if (!w.said) return { throttleDelta: up(a, 1.0) }; return { steer: w.ahead > 0 ? (a.h < 0.26 ? 1 : 0) : 0, throttleDelta: up(a, 1.25) }; }
    return { steer: a.h > 0.12 ? -1 : 0, throttleDelta: up(a, w.eff || 1.12) };
  },
  8: (k, a, R, w) => {
    const mv = R.teams.filter(t => t.pup && t.pup.grp === 'move').map(t => t.active);
    if (!mv.length) return { throttleDelta: up(a, 1.0) };
    const tail = mv.reduce((m, r) => r.dist < m.dist ? r : m), g = tail.dist - a.dist;
    if (k === 0) { const go = g > -1 || w.late; return go ? { steer: a.h < tail.h - 0.01 ? 1 : a.h > tail.h + 0.01 ? -1 : 0, sprint: g > 2.2, throttleDelta: up(a, 1.2) } : { throttleDelta: up(a, 1.0) }; }
    return { steer: a.h < tail.h - 0.01 ? 1 : a.h > tail.h + 0.01 ? -1 : 0, throttleDelta: up(a, g > 4 ? 1.25 : 1.0), sprint: g > 6 };
  },
  9: (k, a, R, w) => {
    if (k === 0) return { throttleDelta: up(a, 1.0) };
    if (R.time - w.home < (w.delay || 1)) return { throttleDelta: up(a, 1.0) };
    return { steer: a.h < 0.3 && w.d < 3 ? 1 : w.d > 5 && a.h > 0.12 ? -1 : 0, sprint: true };
  },
  10: (k, a, R, w, S) => {
    const st = w.st;
    if (w.lazy) return { throttleDelta: up(a, 0.8), steer: a.h > 0.12 ? -1 : 0 };
    if (st === 'off' && w.front) return { steer: 1, throttleDelta: up(a, 0.6) };
    if (st === 'off') { const last = w.last; return last && a.dist < last - 2.2 ? { steer: a.h > 0.105 ? -1 : 0, throttleDelta: up(a, 1.15) } : { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 0.6) }; }
    return { steer: a.h > 0.105 ? -1 : 0, throttleDelta: up(a, 1.0) };
  },
  11: (k, a, R, w) => {
    // w.front: on the front. plan: miss, miss, full turn, miss
    const last = w.last;
    const wantFull = k === 1;
    if (w.front && (!wantFull || w.paid)) return { steer: 1, throttleDelta: up(a, 0.6) };
    if (w.front) return { steer: a.h > 0.105 ? -1 : 0, throttleDelta: up(a, 1.0) };
    if (wantFull && w.t1 === undefined) w.t1 = R.time;
    if (wantFull && w.wait && R.time < w.t1 + w.wait) return { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 0.85) };   // a rider who takes a while to see what is wanted
    if (wantFull) { const clear = a.dist > w.top + 2.4; return { steer: clear ? (a.h > 0.105 ? -1 : 0) : a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 1.2) }; }   // over the top of them, then down in front
    if (a.h > 0.16) return last !== null && a.dist < last - 2.2 ? { steer: -1, throttleDelta: up(a, 1.15) } : { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 0.6) };
    return { steer: a.h > 0.105 ? -1 : 0, throttleDelta: up(a, 1.0) };
  }
};
function run(i, o = {}) {
  SD.create(JSON.stringify({ tut: i, startRider: o.rider || 'R', seed: o.seed || 3 }));
  const R = SD.R, P = R.player, log = []; let lastK = -1, holds = 0, n = 0, w = Object.assign({}, o);
  while (n++ < 40 * 400) {
    const s = JSON.parse(SD.slow()).tut; const a = P.active;
    if (s.hold) { holds++; if (o.verbose) console.log('   HOLD', s.hold.step ? 'step ' + s.hold.step.join('/') : '', s.hold.title, '| point:', s.hold.point, '| task:', s.hold.task, '| news:', s.hold.news); SD.tutGo(); continue; }
    if (s.k !== lastK) { lastK = s.k; log.push(s.k + '@' + R.time.toFixed(1) + ' red' + Math.round(a.effort * 100)); }
    if (s.over) return { i, over: s.over, t: +R.time.toFixed(1), note: s.note, log: log.join(' '), holds, fb: s.fb, red: Math.round(a.effort * 100), tank: Math.round(a.reserve), box: s.box };
    const pb = R.teams.filter(t => t.pup && t.pup.grp === 'bunch').map(t => t.active.dist), fr = Math.max(...pb);
    w.d = a.dist - fr; w.ahead = pb.filter(d => d > a.dist).length; w.att = !!R.teams.find(t => t.pup && t.pup.grp === 'away'); w.said = !/sit in the line|WAIT/.test(s.prog + (s.box ? s.box.big : ''));
    const mvl = R.teams.filter(t => t.pup && t.pup.grp === 'move' && t.pup.mode === 'line').map(t => t.active.dist);
    const mva = R.teams.filter(t => t.pup && t.pup.grp === 'move').map(t => t.active.dist);
    w.last = mvl.length ? Math.min(...mvl) : null; w.top = mva.length ? Math.max(...mva) : -1e9; w.front = mva.length && Math.abs(a.h - LANE) < 0.1 && a.dist > Math.max(...mva) + 0.3;
    if (s.k >= 1 && w.home === undefined && i === 9) w.home = R.time;
    // lesson 9: read the stage from the prog text
    w.st = /turn done|let them|close up/.test(s.prog) ? 'off' : 'x'; w.paid = /turn done|6 of 6/.test(s.prog);
    if (o.verbose && n % 80 === 0) console.log('  ', R.time.toFixed(1), 'k', s.k, s.prog, '|', s.box ? s.box.label + ' ' + s.box.big : '', '| thr', a.throttle.toFixed(2), 'red', Math.round(a.effort * 100), 'v', (a.v * 3.6).toFixed(1), 'h', a.h.toFixed(2), (JSON.parse(SD.slow()).line||{}).txt);
    SD.step(R.time < 0 ? {} : BOT[i](s.k, a, R, w));
  }
  return { i, over: 'TIMEOUT', log: log.join(' ') };
}
module.exports = { run, SD };
if (require.main === module) {
  if (process.argv[2]) console.log(JSON.stringify(run(+process.argv[2], JSON.parse(process.argv[3] || '{}')), null, 1));
  else { let bad = 0; for (const i of [1, 5, 7, 8, 9, 10, 11]) for (const seed of [3, 11, 77]) { const r = run(i, { seed }); if (r.over !== 'done') bad++; console.log((r.over === 'done' ? 'ok   ' : 'FAIL ') + 'lesson ' + (i + 1) + ' seed ' + seed + ' · ' + r.t + ' s · red ' + r.red + '% · ' + r.log + (r.note ? ' · ' + r.note : '')); }
    const lazy = run(10, { lazy: true }); if (lazy.over !== 'fail') bad++; console.log((lazy.over === 'fail' ? 'ok   ' : 'FAIL ') + 'working together, soft-pedalling on the front, fails: ' + lazy.note);
    console.log(bad ? 'SOMETHING FAILED' : 'ALL OK'); }
}
