// Every tutorial lesson ridden in node by a test rider doing what the tasks say, through the bridge's test door (SD.step, SD.tutGo).
// No browser needed, a second or two a lesson. Each lesson is a list of steps: a card is acknowledged with SD.tutGo, a task is ridden.
//   node tools/tut_check.js                          every lesson, three seeds each, one line a run
//   node tools/tut_check.js 8 '{"verbose":true}'      one lesson (its index in LESSONS), printing each card and what the HUD would say
// Options: seed, rider ('R' or 'S'), eff (the effort held in the chase and lap lessons), late, lazy, wait (seconds dawdling beside the stalled group), verbose.
const W = require('path').join(__dirname, '..', 'web') + '/';
global.SIM = require(W + 'sim.js'); require(W + 'bridge.js'); const SD = globalThis.SD;
const up = (a, to) => a.throttle < to - 0.01 ? 0.0125 : a.throttle > to + 0.01 ? -0.0125 : 0;
const LANE = 0.10, down = (a, lim) => a.h > (lim || 0.105) ? -1 : 0;
const ride = (a, thr) => ({ steer: down(a), throttleDelta: up(a, thr || 1.0) });
const BOT = {
  controls: (k, a) => k === 0 ? { throttleDelta: 0.0125 } : k === 1 ? { throttleDelta: up(a, 0.65) } : k === 2 ? { steer: 1 } : k === 3 ? { steer: -1 } : { sprint: true },
  // reading the race: sit on the wheel, watch the attack go, then out, ease, and drop onto the last wheel
  read: (k, a, R, w) => k <= 1 ? ride(a) : w.behind > 1 ? { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 0.6) } : w.behind ? { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 1.0) } : ride(a, 1.1),
  energy: (k, a) => k === 0 ? { steer: a.h < 0.45 ? 1 : 0, sprint: true } : { steer: down(a, 0.15), throttleDelta: up(a, 0.7) },
  // slingshots and drops: wind up, pull out, go high and drop, then the two together
  boost: (k, a, R, w) => {
    if (k === 0) return ride(a);
    if (k === 1) return { steer: 1, throttleDelta: up(a, 1.0) };
    if (k === 2) { if (a.h >= 0.56) w.hi = true; return { steer: w.hi ? -1 : 1, throttleDelta: up(a, 1.0) }; }
    if (w.ss3 === undefined) w.ss3 = a.slingshots;
    if (a.slingshots > w.ss3) w.fired = true;
    if (w.fired) { if (a.h >= 0.45) w.hi2 = true; return { steer: w.hi2 ? -1 : 1, throttleDelta: up(a, 1.0) }; }
    return (a.charge || 0) >= 0.97 || w.out ? (w.out = true, { steer: 1, throttleDelta: up(a, 1.0) }) : ride(a);
  },
  sling: (k, a, R, w, P) => { const q = P.qte; return { steer: a.h > 0.3 ? -1 : 0, throttleDelta: up(a, 0.95), callToggle: !P.relay.called && !q && P.relay.state === 'idle' && Math.round(R.time * 40) % 40 === 0, slingPress: !!q && q.t >= q.ideal - 0.02 }; },
  sprint: (k, a, R) => ({ steer: a.h > 0.25 ? -1 : 0, throttleDelta: up(a, 1.0), sprint: R.toSprint < 250 }),
  attack: (k, a, R, w) => {
    if (k === 0) return { steer: a.h > 0.12 ? -1 : 0, throttleDelta: up(a, 1.0) };
    if (k === 1) return { steer: a.h < 0.3 ? 1 : 0, throttleDelta: 0.0125, sprint: true };
    if (k === 2) return { steer: a.h < 0.3 && w.d < 3 ? 1 : w.d > 5 && a.h > 0.12 ? -1 : 0, sprint: true };
    if (k === 3) return { steer: a.h > 0.12 ? -1 : 0, throttleDelta: up(a, w.eff || 1.05) };
    return { steer: a.h > 0.12 ? -1 : 0, sprint: true };
  },
  // the pace line: lead at 100%, swing up wide and ease, let three through, then onto the last wheel
  paceline: (k, a, R, w, P) => {
    const front = R.bunchOrder && R.bunchOrder[0] === P, pos = SIM.roadOrder(R).indexOf(P);
    if (w.lazy) return { steer: 1, throttleDelta: up(a, 0.5) };
    if (k === 0) return front ? ride(a, 1.0) : { steer: a.h < 0.3 && w.lead < 2 ? 1 : w.lead > 3 ? down(a, 0.12) : 0, throttleDelta: up(a, 1.2) };
    if (k === 1) return { steer: a.h < 0.5 ? 1 : 0, throttleDelta: up(a, 0.8) };
    return pos >= 3 ? { steer: -1, throttleDelta: up(a, 1.05) } : { steer: a.h < 0.45 ? 1 : 0, throttleDelta: up(a, 0.8) };
  },
  chase: (k, a, R, w) => k <= 1 ? (w.said ? { steer: w.ahead > 0 ? (a.h < 0.26 ? 1 : 0) : 0, throttleDelta: up(a, 1.25) } : { throttleDelta: up(a, 1.0) }) : { steer: a.h > 0.12 ? -1 : 0, throttleDelta: up(a, w.eff || 1.12) },
  mark: (k, a, R, w) => {
    const mv = R.teams.filter(t => t.pup && t.pup.grp === 'move').map(t => t.active);
    if (!mv.length) return { throttleDelta: up(a, 1.0) };
    const tail = mv.reduce((m, r) => r.dist < m.dist ? r : m), g = tail.dist - a.dist, st = a.h < tail.h - 0.01 ? 1 : a.h > tail.h + 0.01 ? -1 : 0;
    if (k <= 1) return g > -1 || w.late ? { steer: st, sprint: g > 2.2, throttleDelta: up(a, 1.2) } : { throttleDelta: up(a, 1.0) };
    return { steer: st, throttleDelta: up(a, g > 4 ? 1.25 : 1.0), sprint: g > 6 };
  },
  counter: (k, a, R, w) => k === 0 || R.time - w.home < (w.delay || 1) ? { throttleDelta: up(a, 1.0) } : { steer: a.h < 0.3 && w.d < 3 ? 1 : w.d > 5 && a.h > 0.12 ? -1 : 0, sprint: true },
  group: (k, a, R, w) => {
    if (w.lazy) return { throttleDelta: up(a, 0.8), steer: a.h > 0.12 ? -1 : 0 };
    if (w.st === 'off' && w.front) return { steer: 1, throttleDelta: up(a, 0.6) };
    if (w.st === 'off') return w.last !== null && a.dist < w.last - 2.2 ? { steer: down(a), throttleDelta: up(a, 1.15) } : { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 0.6) };
    return ride(a);
  },
  // sitting on: off the front at once, except for the one full turn the stalled group needs (task 2)
  sit: (k, a, R, w) => {
    const full = k === 1;
    if (w.front && (!full || w.paid)) return { steer: 1, throttleDelta: up(a, 0.6) };
    if (w.front) return ride(a);
    if (full && w.t1 === undefined) w.t1 = R.time;
    if (full && w.wait && R.time < w.t1 + w.wait) return { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 0.85) };   // a rider who takes a while to see what is wanted
    if (full) { const clear = a.dist > w.top + 2.4; return { steer: clear ? down(a) : a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 1.2) }; }   // over the top of them, then down in front
    if (a.h > 0.16) return w.last !== null && a.dist < w.last - 2.2 ? { steer: -1, throttleDelta: up(a, 1.15) } : { steer: a.h < 0.3 ? 1 : 0, throttleDelta: up(a, 0.6) };
    return ride(a);
  }
};
const LIST = JSON.parse(SD.menu()).lessons;
function run(i, o = {}) {
  SD.create(JSON.stringify({ tut: i, startRider: o.rider || 'R', seed: o.seed || 3 }));
  const R = SD.R, P = R.player, log = [], id = o.id; let lastK = -1, cards = 0, n = 0, w = Object.assign({}, o);
  while (n++ < 40 * 600) {
    const s = JSON.parse(SD.slow()).tut; const a = P.active;
    if (s.hold) { cards++; if (o.verbose) console.log('   CARD', s.hold.step ? s.hold.step.join('/') : '', '·', s.hold.title, '| points at:', s.hold.point || '-', s.hold.news ? '| update: ' + s.hold.news : '', s.hold.task ? '| task: ' + s.hold.task : ''); SD.tutGo(); continue; }
    if (s.k !== lastK) { lastK = s.k; log.push(s.k + '@' + R.time.toFixed(1)); }
    if (s.over) return { i, id, over: s.over, t: +R.time.toFixed(1), note: s.note, log: log.join(' '), cards, fb: s.fb, red: Math.round(a.effort * 100), tank: Math.round(a.reserve) };
    const pb = R.teams.filter(t => t.pup && t.pup.grp === 'bunch').map(t => t.active.dist), fr = pb.length ? Math.max(...pb) : Math.max(...R.teams.filter(t => t !== P && t.active).map(t => t.active.dist));
    w.d = w.lead = a.dist - fr; w.ahead = pb.filter(d => d > a.dist).length; w.behind = pb.filter(d => d < a.dist + 1).length;
    const att = R.teams.find(t => t.pup && t.pup.grp === 'away'); w.said = !!att && att.active.dist > a.dist + 1.5;
    const mvl = R.teams.filter(t => t.pup && t.pup.grp === 'move' && t.pup.mode === 'line').map(t => t.active.dist), mva = R.teams.filter(t => t.pup && t.pup.grp === 'move').map(t => t.active.dist);
    w.last = mvl.length ? Math.min(...mvl) : null; w.top = mva.length ? Math.max(...mva) : -1e9; w.front = mva.length && Math.abs(a.h - LANE) < 0.1 && a.dist > Math.max(...mva) + 0.3;
    if (id === 'counter' && s.k >= 1 && w.home === undefined) w.home = R.time;
    w.st = /turn done|let them|close up/.test(s.prog) ? 'off' : 'x'; w.paid = /turn done|6 of 6/.test(s.prog);
    if (o.verbose && n % 80 === 0) console.log('  ', R.time.toFixed(1), 'task', s.k + 1, '|', s.prog, '| top line:', (JSON.parse(SD.slow()).line || {}).txt || '-', '| effort', a.throttle.toFixed(2), 'red', Math.round(a.effort * 100), 'h', a.h.toFixed(2));
    SD.step(R.time < 0 ? {} : BOT[id](s.k, a, R, w, P));
  }
  return { i, id, over: 'TIMEOUT', log: log.join(' '), t: 600, red: 0 };
}
// the lessons by id, in the order the game lists them
const IDS = ['controls', 'read', 'energy', 'boost', 'sling', 'sprint', 'attack', 'paceline', 'chase', 'mark', 'counter', 'group', 'sit'];
module.exports = { run, SD, IDS };
if (require.main === module) {
  if (LIST.length !== IDS.length) { console.log('The game lists', LIST.length, 'lessons and this check knows', IDS.length, ': update IDS and BOT.'); process.exit(1); }
  if (process.argv[2]) console.log(JSON.stringify(run(+process.argv[2], Object.assign({ id: IDS[+process.argv[2]] }, JSON.parse(process.argv[3] || '{}'))), null, 1));
  else {
    let bad = 0, miss = 0;      // the bunch sprint is a real sprint against computer riders: a well-ridden one misses the top six about one time in eight, so it may miss once
    IDS.forEach((id, i) => { for (const seed of [3, 11, 77]) { const r = run(i, { id, seed }); if (r.over !== 'done') { if (id === 'sprint' && !miss++) r.note = '(allowed once) ' + r.note; else bad++; } console.log((r.over === 'done' ? 'ok   ' : 'FAIL ') + (i + 1) + ' ' + LIST[i].title + ' · seed ' + seed + ' · ' + r.t + ' s · ' + r.cards + ' cards · red ' + r.red + '% · ' + r.log + (r.note ? ' · ' + r.note : '')); } });
    const lazy = run(IDS.indexOf('group'), { id: 'group', lazy: true }); if (lazy.over !== 'fail') bad++; console.log((lazy.over === 'fail' ? 'ok   ' : 'FAIL ') + 'working together, soft-pedalling on the front, fails: ' + lazy.note);
    const drop = run(IDS.indexOf('paceline'), { id: 'paceline', lazy: true }); if (drop.over !== 'fail') bad++; console.log((/^Dropped/.test(drop.note || '') ? 'ok   ' : 'FAIL ') + 'the pace line, never getting back on, fails: ' + drop.note);
    console.log(bad ? 'SOMETHING FAILED' : 'ALL OK');
  }
}
