// The player on the front of a chase: a small check for stage 1 of "working in a move with the player" (the move bench does not cover the chase).
//   node tools/lab/chase_lab.js one '{"event":"points","seed":101,"verbose":true}'
//   node tools/lab/chase_lab.js run [races an event = 20] ['{"opts":{...engine options...}}']      prints one line of totals an event
// Set-up, the harness's choices: the Godot version's rules, crashes off, everyone level. At lap 2 two computer riders are set down 25 m clear of the
// bunch (as the move bench stages a move) and no other team may attack or get across. Once at least two computer teams are chasing in a line, the
// scripted player is set down on the front of that line at its speed. They then ride as a chaser would: a turn of 8 s at the chase's own pace, swing
// up, drop back onto the last wheel of the line, and lead again when the rotation brings them to the front. (Getting to the front through a strung-out
// bunch was tried first: the scripted rider kept running into riders coming off their turns, so that part is left to a person.)
const path = require('path');
const SIM = require(process.env.SIM_JS || path.join(__dirname, '..', '..', 'web', 'sim.js'));      // SIM_JS: another copy of the engine to try
const RULES = { rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
const DT = 0.025, LANE = SIM.LANE.sprint, BL = SIM.BIKE_LEN, KEY = 0.0125;

function runOne(c) {
  const o = Object.assign({ crashes: false, startRider: 'R', seed: c.seed, jump: true, event: c.event }, RULES, c.event === 'madison' ? { minutes: 20 } : {}, c.opts || {});
  const R = SIM.createRace(o), P = R.player;
  const S = { phase: 'bunch', sub: 'wheel', subT: 0 }, M = { turnT: 0, roundT: 0, passed: 0, turns: 0, ups: 0, upFail: 0, chaserT: 0, chaseT: 0, lineT: 0, alongT: 0, boxT: 0 };
  let movers = [], staged = false, t0 = null, log0 = 0, outcome = null, lead0 = null, leadEnd = null, vSum = 0, vN = 0;
  const going = t => t.ai.mode === 'attack' || t.ai.mode === 'follow' || t.ai.mode === 'move';
  const say = (...a) => { if (c.verbose) console.log(R.time.toFixed(1).padStart(6), ...a); };
  const line = () => R.gChase.inLine.filter(t => t !== P && t.active);

  function input() {
    const a = P.active, inp = { steer: 0, throttleDelta: 0, sprint: false };
    const thr = to => { inp.throttleDelta = a.throttle < to - 0.006 ? KEY : a.throttle > to + 0.006 ? -KEY : 0; };
    const lane = to => { inp.steer = a.h < to - 0.012 ? 1 : a.h > to + 0.012 ? -1 : 0; };
    const L = a.nb.lead, gap = a.nb.leadGap;
    if (S.phase === 'bunch') { lane(LANE); thr(!L || gap > 8 ? 0.9 : gap > 2.5 ? 1.1 : 1.0); return inp; }
    const ln = line(); S.subT += DT;
    const go = s => { say('  player:', S.sub, '->', s, '| red', Math.round(a.effort * 100), 'v', (a.v * 3.6).toFixed(1), 'h', a.h.toFixed(2)); S.sub = s; S.subT = 0; };
    if (!ln.length) { lane(LANE); thr(1.0); if (S.sub !== 'wheel') go('wheel'); return inp; }
    const front = ln[0].active.dist, tail = ln[ln.length - 1].active.dist, leading = a.dist > front + 0.3, onLine = Math.abs(a.h - LANE) < 0.1;
    if (S.sub === 'wheel') {
      lane(LANE); thr(!L || gap > 3 ? 1.3 : gap > 1 ? 1.2 : 1.05); if (L && gap > 5 && a.v < L.v + 0.3 && !a.blown && a.effort < 0.7) inp.sprint = true;
      if (leading && onLine && !a.blown && a.effort < 0.85) { M.turns++; go('turn'); }
      else if (c.up && !leading && !a.blown && a.effort < 0.5 && S.subT > 18 * ln.length) { M.ups++; go('up'); }      // only with '{"up":true}': over the top when a whole round of turns has gone by without one
    } else if (S.sub === 'up') {
      const clear = a.dist > front + BL + 0.6;
      const slowAhead = L && gap < 5 && L.v < a.v - 0.3 && a.h > LANE + 0.08;        // a rider coming off a turn is in the way up there: go round the outside of them
      if (slowAhead) S.wide = 2; else if (S.wide > 0) S.wide -= DT;
      lane(clear && !(S.wide > 0) ? LANE : S.wide > 0 ? 0.42 : Math.max(LANE + 0.16, 0.26)); thr(1.3); if (S.subT > 1 && !clear && !a.blown && a.effort < 0.75) inp.sprint = true;
      if (leading && onLine) { M.turns++; go('turn'); }
      else if (!clear && (S.subT > 8 || a.blown || a.effort > 0.8)) { M.upFail++; go(a.dist < tail - BL - 0.4 ? 'down' : 'wheel'); }
    } else if (S.sub === 'turn') {
      lane(LANE); M.turnT += DT;
      const vT = R.lineSet !== undefined ? R.lineSet : R.chaseV;
      thr(Math.max(0.9, Math.min(1.3, a.throttle + (a.v < vT - 0.1 ? 0.02 : a.v > vT + 0.1 ? -0.02 : 0))));
      if (!leading) { M.passed++; say('  PASSED while leading,', S.subT.toFixed(1), 's into the turn'); go('wheel'); }
      else if (a.blown || S.subT >= 8 || a.effort >= 0.9) go('off');
    } else if (S.sub === 'off') {
      lane(Math.max(LANE + 0.16, 0.26)); thr(0.75);
      if (a.dist < tail - BL - 0.4) go('down'); else if (S.subT > 6 && a.dist > front - 0.3) go('wheel');
    } else if (S.sub === 'down') {
      lane(LANE); thr(a.dist < tail - BL - 1.5 ? 1.25 : 1.05);
      if (onLine && Math.abs(a.h - LANE) < 0.03) go('wheel');
    }
    return inp;
  }

  for (let n = 0; n < 40 * 600 && !R.finished && !outcome; n++) {
    const a = P.active; if (!a) { outcome = 'down'; break; }
    if (!staged && R.time > 0 && R.lapsDone >= 2 && R.toSprint > 4.5 * SIM.LAP && !R.sprint && !R.move && R.bunchOrder.includes(P) && !R.teams.some(t => t !== P && (going(t) || t.ai.home || t.ai.mode === 'sprint')) && (R.solo || P.relay.state === 'idle')) {
      const ok = R.teams.filter(t => t !== P && t.active && !t.out && t.ai.mode === 'bunch' && t.active.reserve > 40 && (R.solo || (t.relay.state === 'idle' && !t.relay.called))).sort((x, y) => y.active.dist - x.active.dist);
      if (ok.length >= 2) {
        movers = ok.slice(0, 2); staged = true; log0 = R.moveLog.length;
        const v = Math.max(R.bunchV + 1.5, 17.5), head = R.frontNorm + 25 + (BL + 0.3);
        movers.forEach((t, i) => { const r = t.active, ai = t.ai; r.dist = head - i * (BL + 0.3); r.s = SIM.mod(r.dist, SIM.LAP); t.lastDist = r.dist; r.h = LANE; r.targetH = LANE; r.latV = 0; r.v = v; r.effort = 0.4; r.blown = false; r.sprint = false; r.charge = 0; r.wheel = null;
          ai.chasing = false; ai.pl = null; ai.swing = false; ai.satUp = false; ai.mode = 'attack'; ai.attackT = 4; ai.attackLapGain = t.lapGain; ai.bestLead = undefined; ai.bestT = 4; ai.tgtH = LANE; r.throttle = 1.25; });
        say('MOVE: teams', movers.map(t => t.num).join(', '));
      }
    }
    if (staged) for (const t of R.teams) if (t !== P && !movers.includes(t) && (t.ai.mode === 'attack' || t.ai.mode === 'follow')) t.ai.mode = 'bunch';
    if (staged && S.phase === 'bunch' && R.move && line().length >= 2 && R.toSprint > 3 * SIM.LAP) {
      // the player is set down on the front of the chase line, at its speed, with fresh legs
      const ln = line(), first = ln[0].active;
      if (R.teams.some(t => t.active && t !== P && t.active.dist > first.dist + 0.2 && t.active.dist < first.dist + 2 * BL + 1 && Math.abs(t.active.h - LANE) < 0.1)) continue;      // somebody is in that space: wait
      a.dist = first.dist + BL + 0.3; a.s = SIM.mod(a.dist, SIM.LAP); P.lastDist = a.dist; a.h = LANE; a.latV = 0; a.v = first.v; a.throttle = 1.1; a.effort = Math.min(a.effort, 0.2);
      S.phase = 'chase'; S.sub = 'turn'; S.subT = 0; M.turns = 1; t0 = R.time; say('CHASE: the player is on the front of', ln.map(t => t.num).join(', '));
    }
    if (c.trace && S.phase === 'chase' && n % 40 === 0) say('    t', line().map(t => t.num + ':' + (t.ai.pl ? t.ai.pl.state : '-') + '/' + (t.ai.role || '') + ' ' + (t.active.dist - a.dist).toFixed(1) + 'm red' + Math.round(t.active.effort * 100)).join(' | '), '| P', S.sub, P.ai.rch ? '[chaser ' + (P.ai.pl ? P.ai.pl.state : '') + ']' : '', 'h' + a.h.toFixed(2), 'thr' + a.throttle.toFixed(2), 'red' + Math.round(a.effort * 100), 'v' + (a.v * 3.6).toFixed(1), '| gap', R.escapeLead ? R.escapeLead.toFixed(0) : '-', 'set', R.lineSet ? (R.lineSet * 3.6).toFixed(1) : '-');
    const h0 = a.h, inp = input();
    SIM.step(R, DT, inp);
    if (S.phase !== 'chase') { if (staged && !R.move && R.moveLog.length > log0) outcome = 'over before the chase formed'; continue; }
    const b = P.active; if (!b) { outcome = 'down'; break; }
    M.chaseT += DT; if (P.ai.rch) M.chaserT += DT; if (R.gChase.inLine.includes(P)) M.lineT += DT;
    { const ln = line(); if (ln.length) { vSum += ln[0].active.v; vN++; } }
    if (S.sub === 'turn') {
      if (R.teams.some(t => t !== P && t.active && t.ai.chasing && b.dist - t.active.dist > 0 && b.dist - t.active.dist < 8 && t.ai.role === 'moving up')) M.roundT += DT;
      if (R.teams.some(t => t !== P && t.active && t.active.h > b.h + 0.02 && Math.abs(t.active.dist - b.dist) < BL)) M.alongT += DT;
    }
    if (inp.steer > 0 && b.h <= h0 + 1e-6 && (S.sub === 'off' || S.sub === 'up')) M.boxT += DT;
    const e = R.moveLog.slice(log0).find(e => movers.some(t => e.teams.includes(t.num)));
    if (e) outcome = e.result; else if (R.time - t0 > 240) outcome = 'timeout';
  }
  return { event: c.event, seed: c.seed, outcome: outcome || (staged ? 'race over' : 'no window'), chaseT: M.chaseT, turns: M.turns, turnT: M.turnT, roundT: M.roundT, alongT: M.alongT, passed: M.passed, ups: M.ups, upFail: M.upFail, chaserT: M.chaserT, lineT: M.lineT, boxT: M.boxT, kmh: vN ? vSum / vN * 3.6 : null, red: P.active ? P.active.effort : null };
}

if (require.main === module) {
  const [cmd, a1, a2] = process.argv.slice(2);
  if (cmd === 'one') console.log(JSON.stringify(runOne(JSON.parse(a1))));
  else {
    const per = +(a1 || 20), extra = JSON.parse(a2 || '{}');
    for (const event of ['points', 'madison']) {
      const rs = []; for (let s = 0; s < per; s++) rs.push(runOne({ event, seed: 101 + s * 7, opts: extra.opts }));
      const ok = rs.filter(r => r.chaseT > 5), sum = k => ok.reduce((x, r) => x + (r[k] || 0), 0), f1 = x => x.toFixed(1);
      console.log(JSON.stringify({ event, races: rs.length, withChase: ok.length, turnsARace: +f1(sum('turns') / ok.length), leadingS: +f1(sum('turnT') / ok.length), roundShare: Math.round(100 * sum('roundT') / Math.max(1, sum('turnT'))) + '%', alongsideShare: Math.round(100 * sum('alongT') / Math.max(1, sum('turnT'))) + '%',
        passedAMinute: +f1(sum('passed') / Math.max(1, sum('turnT') / 60)), overTheTop: +f1(sum('ups') / ok.length), gaveUp: sum('upFail'), countedChaser: Math.round(100 * sum('chaserT') / Math.max(1, sum('chaseT'))) + '%', held: +f1(sum('boxT') / ok.length),
        caught: ok.filter(r => r.outcome === 'caught').length, lap: ok.filter(r => r.outcome === 'lap' || r.outcome === 'conceded').length, other: ok.filter(r => !['caught', 'lap', 'conceded'].includes(r.outcome)).map(r => r.outcome).join(','), chaseKmh: +f1(ok.reduce((x, r) => x + r.kmh, 0) / ok.length), chaseS: Math.round(sum('chaseT') / ok.length) }));
    }
  }
}
