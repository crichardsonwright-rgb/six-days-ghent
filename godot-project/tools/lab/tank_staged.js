// A scripted player set down 40 m clear of the bunch, holding a fixed effort: is a rider back within 3 m inside 3 minutes, and how long does it take? Early and late in the race.
const SIM = require(process.env.SIM_JS || '/tmp/sim_tank.js');
const RULES = { rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
const DT = 0.025, LANE = SIM.LANE.sprint, KEY = 0.025, LAP = SIM.LAP, N = +process.argv[2] || 16;
const ARMS = [['Today', {}], ['Marks put right', { stayMark: 20 }], ['No tank limit on chasing', { freeChase: true }], ['...nor on staying in a move', { freeChase: true, freeMove: true }], ['No tank limits at all', { freeChase: true, freeMove: true, freeAll: true }]];
console.log('| Player set 40 m clear | ' + ARMS.map(a => a[0]).join(' | ') + ' |\n|---|' + ARMS.map(() => '---').join('|') + '|');
for (const [at, eff] of [[2, 1.0], [2, 1.15], [9, 1.0], [9, 1.15]]) {
  const cells = [];
  for (const [, opts] of ARMS) {
    let caught = 0, tsum = 0, lap = 0, chShare = 0, nch = 0;
    for (let s = 0; s < N; s++) {
      const R = SIM.createRace(Object.assign({ crashes: false, startRider: 'R', seed: 801 + s, jump: true, rota: true, rotaIn: true, event: 'madison', minutes: 10 }, RULES, opts)), P = R.player;
      let t0 = null, nextChange = 30, done = false, g0 = 0, chT = 0, T = 0, chs = 0;
      for (let n = 0; n < 40 * 1200 && !R.finished && !done; n++) {
        const a = P.active; if (!a) break; const inp = { steer: a.h < LANE - 0.012 ? 1 : a.h > LANE + 0.012 ? -1 : 0, throttleDelta: 0, sprint: false };
        const thr = to => { inp.throttleDelta = a.throttle < to - 0.013 ? KEY : a.throttle > to + 0.013 ? -KEY : 0; };
        if (t0 === null && R.time >= at * 60 && R.toSprint > 6 * LAP && !R.move && !R.sprint && P.relay.state === 'idle' && !P.relay.called) { t0 = R.time; g0 = P.lapGain; a.dist = Math.max(R.bunchFront, R.mainFront || -1e9) + 40; a.s = SIM.mod(a.dist, LAP); P.lastDist = a.dist; a.h = LANE; a.v = R.bunchV + 1; a.effort = Math.min(a.effort, 0.2); }
        const L = a.nb.lead, gap = a.nb.leadGap;
        if (t0 === null) thr(!L || gap > 8 ? 0.9 : gap > 2.5 ? 1.2 : 1.0); else thr(eff);
        const q = R.qte; if (q) { if (q.t >= q.ideal - (q.perfectHalf + q.goodHalf) / 2) { inp.slingPress = true; nextChange = R.time + 27; } } else if (P.relay.state === 'idle' && !P.relay.called && R.time >= nextChange && SIM.partnerOf(a).role === 'rest') inp.callToggle = true;
        SIM.step(R, DT, inp);
        if (t0 !== null && P.active) {
          T += DT; const c = R.teams.filter(t => t.ai.chasing).length; if (c) { chT += DT; chs += c; }
          if (P.lapGain > g0) { lap++; done = true; }
          else if (R.time - t0 > 4 && R.teams.some(t => t !== P && t.active && Math.abs(t.active.dist - P.active.dist) < 3 && t.active.dist < P.active.dist + 3)) { caught++; tsum += R.time - t0; done = true; }
          else if (R.time - t0 > 180) done = true;
        }
      }
      chShare += T ? chT / T : 0; nch += chT ? chs / (chT / DT) : 0;
    }
    cells.push(caught + ' of ' + N + (caught ? ', ' + Math.round(tsum / caught) + ' s' : '') + (lap ? ', ' + lap + ' lap' + (lap > 1 ? 's' : '') : '') + '; chased ' + Math.round(100 * chShare / N) + '% by ' + (nch / N).toFixed(1));
  }
  console.log('| At ' + at + ' min, holds ' + Math.round(eff * 100) + '%: caught, time; share of time chased, by how many teams | ' + cells.join(' | ') + ' |');
}
