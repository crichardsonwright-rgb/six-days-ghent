// every "caught by the bunch" call: how far ahead of the bunch were the riders it names at that moment?
const SIM = require(process.env.SIM_JS || require('path').join(__dirname, '..', '..', 'web', 'sim.js'));
const RULES = { rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
const DT = 0.025, LANE = SIM.LANE.sprint, KEY = 0.0125, LAP = SIM.LAP;
const C = JSON.parse(process.argv[2] || '{}'), N = C.n || 10;
const going = t => t.ai.mode === 'attack' || t.ai.mode === 'follow' || t.ai.mode === 'move';
let tot = { races: 0, caught: 0, far: 0, joined: 0, repeat: 0 }; const ex = [];
for (let s = 0; s < N; s++) {
  const ridden = C.mode !== 'ai';
  const R = SIM.createRace(Object.assign({ crashes: false, startRider: 'R', seed: 601 + s, jump: true, event: C.event || 'madison', minutes: 10, autopilot: !ridden }, RULES, ridden ? { rota: true, rotaIn: true } : {}, C.opts || {})), P = R.player;
  let nextChange = 30, ev0 = 0, joinedAt = null, lastFar = -99, bridgeT = -99, withT = null;
  for (let n = 0; n < 40 * 1500 && !R.finished; n++) {
    let inp = {};
    if (ridden) {
      const a = P.active; if (!a) break;
      // C.mode 'bridge': once a computer rider is alone and 40 m clear, the player is set down on its wheel and then just holds the wheel (and takes the front if handed it)
      if (C.mode === 'bridge' && R.move && R.time - bridgeT > 90 && !R.sprint && R.toSprint > 4 * LAP && P.relay.state === 'idle' && !P.relay.called) {
        const ms = R.teams.filter(t => t !== P && t.active && R.move.lap0[t.num] !== undefined && t.ai.mode === 'move');
        if (ms.length === 1 && ms[0].active.dist - R.bunchFront > 40 && ms[0].active.dist - R.bunchFront < 75) { const m = ms[0].active; a.dist = m.dist - 2.2; a.s = SIM.mod(a.dist, LAP); P.lastDist = a.dist; a.h = m.h; a.v = m.v; a.effort = Math.min(a.effort, 0.3); bridgeT = R.time; joinedAt = R.time; tot.joined++; }
      }
      inp = { steer: a.h < LANE - 0.012 ? 1 : a.h > LANE + 0.012 ? -1 : 0, throttleDelta: 0, sprint: false };
      const L = a.nb.lead, gap = a.nb.leadGap, away = joinedAt !== null && R.time - joinedAt < 90;
      const to = away ? (!L || gap > 8 ? 1.1 : gap > 2.5 ? 1.25 : 1.0) : (!L || gap > 8 ? (a.dist > R.median + 2 ? 0.8 : 1.15) : gap > 2.5 ? 1.25 : gap > 1 ? 1.1 : 1.0);
      inp.throttleDelta = a.throttle < to - 0.006 ? KEY : a.throttle > to + 0.006 ? -KEY : 0;
      if (!R.solo) { const q = R.qte; if (q) { if (q.t >= q.ideal - (q.perfectHalf + q.goodHalf) / 2) { inp.slingPress = true; nextChange = R.time + 27; } } else if (P.relay.state === 'idle' && !P.relay.called && R.time >= nextChange && SIM.partnerOf(a).role === 'rest') inp.callToggle = true; }
    }
    const mvBefore = R.move, front0 = Math.max(R.bunchFront, R.mainFront || -1e9), pos0 = new Map(R.teams.filter(t => t.active).map(t => [t.num, { d: t.active.dist, mode: t.ai.mode, res: t.active.reserve, eff: t.active.effort }]));
    SIM.step(R, DT, inp);
    for (; ev0 < R.events.length; ev0++) {
      const e = R.events[ev0], txt = e.text || e.msg || '';
      if (!/been caught by the bunch/.test(txt)) continue;
      tot.caught++;
      const ts = mvBefore ? Object.keys(mvBefore.lap0).map(Number) : [];
      const leads = ts.map(nm => pos0.get(nm) ? pos0.get(nm).d - front0 : 0), far = Math.max(0, ...leads);
      if (far > 30) { tot.far++; if (R.time - lastFar < 30) tot.repeat++; lastFar = R.time;
        if (ex.length < (C.show || 6)) ex.push('seed ' + (601 + s) + ' t ' + R.time.toFixed(1) + ' "' + txt + '" | ' + ts.map(nm => (R.teams[nm - 1] === P || (P && P.num === nm) ? 'PLAYER' : 'team ' + nm) + ' ' + Math.round(pos0.get(nm).d - front0) + ' m ahead, mode ' + pos0.get(nm).mode + ', tank ' + Math.round(pos0.get(nm).res) + ', red ' + Math.round(100 * pos0.get(nm).eff) + '%').join('; ') + ' | others ahead of the bunch: ' + R.teams.filter(t => t.active && !ts.includes(t.num) && t.active.dist - R.bunchFront > 20 && t.active.dist - R.bunchFront < LAP - 20).map(t => 'team ' + t.num + ' ' + Math.round(t.active.dist - R.bunchFront) + ' m ' + t.ai.mode + (t.ai.home ? '/home' : '') + ' tank ' + Math.round(t.active.reserve)).join(', ')); }
    }
  }
  tot.races++;
}
console.log(JSON.stringify(C), '\n  caught calls a race', (tot.caught / tot.races).toFixed(1), '| of those, with a named rider more than 30 m ahead of the bunch:', tot.far, 'in', tot.races, 'races (', tot.repeat, 'within 30 s of another)', C.mode === 'bridge' ? '| times the player was set on a lone mover\'s wheel: ' + tot.joined : '');
for (const x of ex) console.log('   ', x);
