// All-computer races with and without an engine option: does the option change racing that has no person in it?
//   node tools/lab/regress.js [races an event = 10] '{"sideFix":true}' ['{"rota":true,"room":0.8}' ...]
// Every race is ridden by the computer (autopilot), the Godot version's rules, crashes off; points race, Madison of 10 minutes + 50 laps, scratch.
// The first column is the engine with no option. "same" under a column means every race ended in exactly the same state as with no option.
const path = require('path');
const SIM = require(process.env.SIM_JS || path.join(__dirname, '..', '..', 'web', 'sim.js'));      // SIM_JS: another copy of the engine to try
const RULES = { rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
const DT = 0.025;
function race(event, seed, opts) {
  const R = SIM.createRace(Object.assign({ crashes: false, startRider: 'R', seed, jump: true, event, autopilot: true }, RULES, event === 'madison' ? { minutes: 10 } : {}, opts));
  let ldr = null, changes = 0, vSum = 0, n = 0, blown = 0, t = 0, blockedSide = 0;
  for (let k = 0; k < 40 * 3000 && !R.finished; k++) {
    SIM.step(R, DT, {});
    if (R.time <= 0) continue;
    const f = R.bunchOrder && R.bunchOrder[0];
    if (f && f.active) { if (ldr && f !== ldr) changes++; ldr = f; vSum += f.active.v; n++; if (f.active.blown) blown += DT; }
    t += DT;
  }
  const live = R.teams.filter(x => x.active);
  const sum = R.riders.reduce((s, r) => s + r.dist + r.reserve * 1000 + r.effort * 1e6, 0) + R.teams.reduce((s, x) => s + x.points * 1e7 + x.lapGain * 1e9, 0);
  const res = {}; for (const e of R.moveLog) res[e.result] = (res[e.result] || 0) + 1;
  return { changes: changes / (t / 60), kmh: vSum / n * 3.6, laps: R.teams.reduce((s, x) => s + Math.max(0, x.lapGain - x.start.laps), 0), tank: live.reduce((s, x) => s + x.active.reserve, 0) / live.length, blown, contacts: R.stats.contacts, moves: R.moveLog.length, lap: (res.lap || 0), caught: res.caught || 0, sum, time: R.time };
}
const per = +(process.argv[2] || 10), sets = [{}].concat(process.argv.slice(3).map(a => JSON.parse(a)));
const f1 = x => x.toFixed(1), mean = (a, k) => a.reduce((s, r) => s + r[k], 0) / a.length;
console.log('| Event | Measure | ' + sets.map((o, i) => i ? JSON.stringify(o) : 'No option').join(' | ') + ' |'); console.log('|---|---|' + sets.map(() => '---').join('|') + '|');
for (const event of ['points', 'madison', 'scratch']) {
  const cols = sets.map(o => { const a = []; for (let s = 0; s < per; s++) a.push(race(event, 201 + s * 11, o)); return a; });
  const row = (name, f) => console.log('| ' + event + ' | ' + name + ' | ' + cols.map(f).join(' | ') + ' |');
  row('Ended in the same state as with no option (races)', (a) => a === cols[0] ? '–' : a.filter((r, i) => r.sum === cols[0][i].sum && r.time === cols[0][i].time).length + ' of ' + a.length);
  row('Front changes a minute', a => f1(mean(a, 'changes'))); row('Front speed, km/h', a => f1(mean(a, 'kmh'))); row('Laps gained a race', a => f1(mean(a, 'laps')));
  row('Tank left at the finish', a => Math.round(mean(a, 'tank')) + '%'); row('Blown seconds on the front', a => Math.round(mean(a, 'blown')));
  row('Moves a race: all / took a lap / caught', a => f1(mean(a, 'moves')) + ' / ' + f1(mean(a, 'lap')) + ' / ' + f1(mean(a, 'caught'))); row('Contacts a race', a => f1(mean(a, 'contacts')));
}
