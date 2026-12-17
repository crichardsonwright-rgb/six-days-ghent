// What happens to chases and moves when the computer riders' tank limits are taken off, in steps. All-computer whole races, same seeds in every arm.
//   first: python3 tools/lab/tank_switches.py web/sim.js /tmp/sim_tank.js
//   node tools/lab/tank_lab.js [races = 30] [event = madison]
const SIM = require(process.env.SIM_JS || '/tmp/sim_tank.js');
const RULES = { rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
const DT = 0.025, LAP = SIM.LAP, N = +process.argv[2] || 30, EV = process.argv[3] || 'madison';
const ARMS = [
  ['Today', {}],
  ['Marks put right (stay in a chase to 20)', { stayMark: 20 }],
  ['No tank limit on chasing', { freeChase: true }],
  ['...nor on staying in a move', { freeChase: true, freeMove: true }],
  ['No tank limits at all', { freeChase: true, freeMove: true, freeAll: true }],
];
const going = t => t.ai.mode === 'attack' || t.ai.mode === 'follow' || t.ai.mode === 'move';
function one(seed, opts) {
  const R = SIM.createRace(Object.assign({ crashes: false, startRider: 'R', seed, jump: true, event: EV, autopilot: true }, RULES, EV === 'madison' ? { minutes: 10 } : {}, opts));
  const S = { T: 0, chaseT: 0, moveT: 0, blinks: 0, chOn: 0, frontV: 0, frontN: 0, blownT: 0, emptyT: 0, lowT: 0, riderT: 0, ranOut: 0, spread: 0, spreadN: 0, chasers: 0, lateMoves: 0, q: [0, 0, 0, 0] };
  const last = new Map(); let pm = null, mvLead = 0;
  for (let n = 0; n < 40 * 2400 && !R.finished; n++) {
    const mv0 = R.move, lead0 = mv0 ? Math.max(...R.teams.filter(t => t.active && mv0.lap0[t.num] !== undefined).map(t => t.active.dist - Math.max(R.bunchFront, R.mainFront || -1e9)), 0) : 0;
    SIM.step(R, DT, {});
    if (R.time < 0) continue;
    S.T += DT; if (R.move) S.moveT += DT;
    if (mv0 && !R.move) { const e = R.moveLog[R.moveLog.length - 1]; if (e && e.result === 'caught' && lead0 > 30) S.ranOut++; }
    if (!mv0 && R.move) S.q[Math.min(3, Math.floor(4 * R.lapsDone / Math.max(1, R.laps)))]++;
    let any = 0;
    for (const t of R.teams) {
      const r = t.active; if (!r || t.out) continue;
      S.riderT += DT; if (r.blown) S.blownT += DT; if (r.reserve < 5) S.emptyT += DT; if (r.reserve < 20) S.lowT += DT;
      const ch = !!t.ai.chasing, st = last.get(t.num) || { on: false, off: -9 };
      if (ch) any++;
      if (ch && !st.on) { S.chOn++; if (R.time - st.off < 0.5) S.blinks++; }
      if (!ch && st.on) st.off = R.time;
      st.on = ch; last.set(t.num, st);
    }
    if (any) { S.chaseT += DT; S.chasers += any; const bo = R.bunchOrder.filter(t => t.active); if (bo.length) { S.frontV += bo[0].active.v * 3.6; S.frontN++; } }
    if (n % 40 === 0) { const od = R.teams.filter(t => t.active && !t.out).map(t => t.active.dist - R.median).filter(d => Math.abs(d) < 70).sort((a, b) => b - a); if (od.length > 3) { S.spread += od[0] - od[od.length - 1]; S.spreadN++; } }
  }
  S.log = R.moveLog; S.laps = R.teams.map(t => t.lapGain); S.tank = R.teams.filter(t => t.active).map(t => t.active.reserve);
  S.tankAll = R.riders.filter(r => r.role !== 'off').map(r => r.reserve);
  return S;
}
const f1 = x => x.toFixed(1), pc = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const rows = [];
for (const [name, opts] of ARMS) {
  const runs = []; for (let s = 0; s < N; s++) runs.push(one(701 + s, opts));
  const log = runs.flatMap(r => r.log), by = k => log.filter(e => e.result === k).length, sum = k => runs.reduce((a, r) => a + r[k], 0);
  const real = log.filter(e => e.dur >= 5), durs = real.map(e => e.dur), lapsUp = runs.map(r => r.laps.reduce((a, l) => a + Math.max(0, l), 0)), tanks = runs.flatMap(r => r.tankAll);
  rows.push([name,
    f1(log.length / N), pc(by('lap') + log.filter(e => e.result === 'conceded' && e.laps && e.laps.length).length, log.length), pc(by('caught'), log.length), pc(by('sat up'), log.length), pc(by('conceded'), log.length),
    f1(sum('ranOut') / N), Math.round(med(durs)) + ' s', pc(real.filter(e => e.dur > 120).length, real.length), f1(real.filter(e => e.dur > 180).length / N),
    pc(sum('moveT'), sum('T')), pc(sum('chaseT'), sum('T')), f1(sum('chasers') / Math.max(1, sum('chaseT') / DT)), f1(sum('blinks') / N), f1(sum('frontV') / Math.max(1, sum('frontN'))),
    f1(lapsUp.reduce((a, b) => a + b, 0) / N), pc(runs.filter(r => Math.max(...r.laps) >= 2).length, N), runs.reduce((a, r) => a + r.q[3], 0) + ' of ' + log.length,
    Math.round(tanks.reduce((a, b) => a + b, 0) / tanks.length), pc(tanks.filter(t => t < 5).length, tanks.length), pc(sum('lowT'), sum('riderT')), pc(sum('emptyT'), sum('riderT')), pc(sum('blownT'), sum('riderT')), Math.round(sum('spread') / Math.max(1, sum('spreadN'))) + ' m', f1(sum('T') / 60 / N)]);
}
const H = ['Arm', 'Moves a race', 'ended in a lap', 'caught', 'sat up', 'conceded', 'Ran out while over 30 m clear, a race', 'Median length of a move', 'Moves over 2 minutes', 'Moves over 3 minutes, a race', 'Share of race with a move away', 'with a chase on', 'Teams in the chase', 'Chase blinks a race', 'Front of bunch in a chase km/h', 'Laps gained a race', 'Races where a team gained 2 or more', 'Moves starting in the last quarter', 'Tank at the finish (all riders)', 'Riders finishing empty (under 5)', 'Rider time with tank under 20', 'Rider time empty', 'Rider time blown', 'Length of the bunch', 'Minutes a race'];
console.log('\n## ' + EV + ', all computer, ' + N + ' races an arm, same seeds');
console.log('| Measure | ' + rows.map(r => r[0]).join(' | ') + ' |\n|---|' + rows.map(() => '---').join('|') + '|');
for (let i = 1; i < H.length; i++) console.log('| ' + H[i] + ' | ' + rows.map(r => r[i]).join(' | ') + ' |');
