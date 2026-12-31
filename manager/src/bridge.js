/* ============================================================
   SIX-DAY MANAGER — the bridge to the race engine. The engine is used exactly as it stands:
   a race is created, the manager's riders are written over the engine's own field, and the engine runs it.
   ============================================================ */
(() => {
  // the rule switches the game itself races with. In the full game page these are read from the game's own calls (see the tap), so they cannot drift apart
  const RULES_DEFAULT = { rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
  const TAP = typeof MGTAP !== 'undefined' ? MGTAP : null;
  MG.rules = () => (TAP && TAP.rules) || RULES_DEFAULT;
  const create = o => (TAP ? TAP.real : SIM.createRace)(o);
  // write the manager's field over the engine's: names, colours, stats, tired legs, attacking temper
  function inject(R, field) {
    R.teams.forEach((t, i) => {
      const f = field[i]; if (!f) return;
      t.color = f.col; t.mgId = f.id; t.mgName = f.name;
      [f.S, f.R].forEach((x, k) => {
        const r = t.riders[k]; r.name = x.name; r.stats = Object.assign({}, x.stats); r.par = SIM.derive(r.stats); r.mgId = x.rid;
        r.fatigue = x.fat || 0; r.maxReserve = r.reserve = r.startReserve = Math.max(10, 100 - r.fatigue);
      });
      t.name = f.S.name + ' / ' + f.R.name;
      if (f.aggr != null) t.ai.aggr = f.aggr; else if (f.aggrMul) t.ai.aggr = Math.max(0.3, Math.min(2, t.ai.aggr * f.aggrMul));
      t.strength = t.riders.reduce((a, r) => a + (r.stats.thr + r.stats.stam + r.stats.top + r.stats.rec) / 4, 0) / 2;      // the engine's own measure of a pair, taken again on the new numbers
    });
    const ss = R.teams.map(t => t.strength), lo = Math.min(...ss), hi = Math.max(...ss);
    for (const t of R.teams) t.strength = (t.strength - lo) / (hi - lo || 1);
    return R;
  }
  MG.inject = inject;
  function raceOpts(spec, extra) {
    const o = Object.assign({}, MG.rules(), { event: spec.event, standings: spec.standings, startRider: spec.startRider, crashes: spec.crashes, seed: spec.seed, minutes: spec.minutes || 0 });
    if (spec.laps) o.laps = spec.laps; if (spec.elimEvery) o.elimEvery = spec.elimEvery;
    return Object.assign(o, extra || {});
  }
  MG.raceOpts = raceOpts;
  // timed runs: every other team's time comes from riding the same run on its own numbers
  function ttTimes(spec, extra) {
    const out = {};
    for (let i = 0; i < 12; i++) if (i !== 6) {
      const sub = inject(create(raceOpts(spec, Object.assign({ only: i + 1, autopilot: true, _sub: true, crashes: false, seed: spec.seed * 31 + i + 1 }, extra))), spec.field);
      let n = 0; while (!sub.finished && n++ < 8000) SIM.step(sub, 0.025, {});
      out[i + 1] = sub.tt && sub.tt.time ? sub.tt.time : 99;
    }
    return out;
  }
  // a race ready to run. auto = the engine rides the player's pair as well
  MG.makeRace = (spec, auto) => {
    const isTT = !!(SIM.EVENTS[spec.event] || {}).tt;
    const R = inject(create(raceOpts(spec, Object.assign({ autopilot: !!auto }, isTT ? { _sub: true } : {}))), spec.field);
    if (isTT) R.ttTimes = ttTimes(spec);
    if (spec.goals) R.mgGoals = spec.goals;
    return R;
  };
  MG.dress = (R, spec) => { inject(R, spec.field); if (R.tt) R.ttTimes = ttTimes(spec, R.opts && R.opts.jump ? { jump: true } : null); return R; };     // for a race the game page created itself (ride mode)
  MG.harvest = R => {
    const res = SIM.eventResult(R), use = {}, hurt = [];
    for (const t of R.teams) {
      use[t.num] = t.riders.map(r => ({ used: Math.max(0, r.startReserve - r.reserve), rode: !!r.rode, crashFat: r.crashFat || 0, crashes: r.crashes || 0 }));
      if (!R.tt && t.out && !t.elimOut && t.riders.some(r => r.role === 'out' && r.crashes > 0)) {
        let k = t.riders.findIndex(r => r.downT > 0); if (k < 0) k = t.riders[1].crashes > t.riders[0].crashes ? 1 : 0;
        hurt.push({ num: t.num, k });
      }
    }
    for (const t of R.teams) if (!res.some(x => x.num === t.num)) res.push({ num: t.num, name: t.name, pos: res.length + 1, laps: 0, pts: 0, placing: 0, lapsToOverall: 0, time: R.tt ? 99 : undefined });      // a pair that fell out of an elimination is listed last
    return { res, use, hurt, sprints: (R.sprintResults || []).map(s => ({ lap: s.lap, order: s.order.slice() })), moves: (R.moveLog || []).map(m => ({ teams: m.teams, laps: m.laps || [], result: m.result })), feed: (R.events || []).map(e => ({ k: e.kind, t: e.text, at: e.t })), over: R.over, time: R.time };
  };
  MG.progress = R => {
    if (R.finished) return 1;
    if (R.tt) return Math.min(0.98, Math.max(0, R.time) / (R.event === 'flying' ? 46 : 65));
    if (R.elim) return Math.min(0.98, R.elim.order.length / 11);
    if (R.timed) return Math.min(0.98, Math.max(0, R.time) / (R.clock + R.endLaps * 10.7));
    return Math.min(0.98, (R.lapsDone || 0) / (R.laps || 1));
  };
  MG.runAll = R => { let n = 0; while (!R.finished && n++ < 4e6) MG.stepRace(R, 0.025); return R; };
  // a stand-in result for testing the management model without the engine (never used in the game itself)
  MG.fastHarvest = (G, spec) => {
    const rnd = () => MG.rnd(G), key = { madison: null, points: 'R', elim: 'S', scratch: 'S', flying: 'S', tt500: 'S', teamelim: null };
    const score = spec.field.map((f, i) => {
      const o = t => MG.ov({ type: t, stats: f[t].stats }) - f[t].fat * 0.07, k = key[spec.event];
      return { num: i + 1, v: (k ? o(i === 6 ? spec.startRider : k) : (o('S') + o('R')) / 2) + (rnd() + rnd() + rnd() - 1.5) * 5.5 };
    }).sort((a, b) => b.v - a.v);
    const EV = SIM.EVENTS[spec.event], laps = {};
    if (EV.lapsCount && spec.event !== 'scratch') score.forEach((s, i) => { laps[s.num] = (i < 4 && rnd() < 0.45 - i * 0.08 ? 1 : 0) + (i > 8 && rnd() < 0.3 ? -1 : 0); });
    if (spec.event === 'madison') score.sort((a, b) => (laps[b.num] - laps[a.num]) || (b.v - a.v));
    const res = score.map((s, i) => ({ num: s.num, pos: i + 1, laps: laps[s.num] || 0, pts: 0, placing: EV.placing[i] || 0, lapsToOverall: EV.lapsCount ? laps[s.num] || 0 : 0, time: EV.tt ? 8 + i * 0.05 : undefined }));
    const use = {}, sprints = [], moves = [];
    spec.field.forEach((f, i) => { const solo = !!EV.solo || !!EV.tt, st = i === 6 ? spec.startRider : (key[spec.event] || 'S'); use[i + 1] = ['S', 'R'].map(t => ({ used: solo && t !== st ? 0 : (EV.tt ? 6 : 25 + rnd() * 35) * (i === 6 && f.aggr > 1.2 ? 1.15 : i === 6 && f.aggr < 0.6 ? 0.85 : 1), rode: !(solo && t !== st), crashFat: 0, crashes: 0 })); });
    if (spec.event === 'madison' || spec.event === 'points') for (let l = 10; l <= (spec.laps || 60); l += 10) { const o = score.slice().sort((a, b) => (b.v + rnd() * 9) - (a.v + rnd() * 9)).slice(0, 4).map(s => s.num); sprints.push({ lap: l, order: o }); }
    for (const n in laps) if (laps[n] > 0) moves.push({ teams: [+n], laps: [+n], result: 'lap' });
    return { res, use, hurt: [], sprints, moves, feed: [], over: null, time: 0 };
  };
})();
