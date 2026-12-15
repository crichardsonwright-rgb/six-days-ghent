// Six Days: the door between the race engine (SIM, untouched) and the Godot front end.
// Runs in the browser beside the Godot canvas, and in node to record a replay for the desktop preview.
(function (root) {
  'use strict';
  const SIM = root.SIM, DT = 0.025, RC = { rest: 0, active: 1, down: 2, out: 3, off: 4 };
  const RULES = /*__RULES__*/{ rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
  const HEAD = 16, PER = 12;
  let R = null, acc = 0, evSeen = 0, sling = false, call = false;
  function create(json) {
    const o = Object.assign({ crashes: true, startRider: 'R', seed: 1 + Math.floor(Math.random() * 9000), laps: 40 }, RULES, JSON.parse(json || '{}'));
    R = SIM.createRace(o); acc = 0; evSeen = 0; sling = call = false;
    return JSON.stringify({
      lap: SIM.LAP, width: SIM.W, rBend: SIM.R_BEND, straight: SIM.STRAIGHT, lanes: SIM.LANE, head: HEAD, per: PER,
      event: (SIM.EVENTS[R.event] || SIM.EVENTS.madison).name, laps: R.laps, player: R.player.num,
      teams: R.teams.map(t => ({ num: t.num, name: t.name, color: t.color, isPlayer: !!t.isPlayer, riders: t.riders.map(r => ({ id: r.id, name: r.name, type: r.type })) }))
    });
  }
  function press(what) { if (what === 'sling') sling = true; else if (what === 'call') call = true; }
  // advance by real seconds; returns one Float32Array: header then PER floats a rider
  function tick(real, steer, thr, sprint, speed) {
    if (!R) return new Float32Array(0);
    acc += Math.min(0.1, real) * (speed || 1);
    let first = true;
    while (acc >= DT && !R.finished) {
      const input = R.opts.autopilot ? {} : { steer: steer, throttleDelta: thr * 0.5 * DT, sprint: !!sprint };
      if (first) { if (sling) input.slingPress = true; if (call) input.callToggle = true; sling = call = false; first = false; }
      SIM.step(R, DT, input); acc -= DT;
    }
    const n = R.riders.length, f = new Float32Array(HEAD + n * PER), P = R.player, q = R.qte;
    const pa = P.active, po = pa ? SIM.partnerOf(pa) : P.riders[0];
    f[0] = R.time; f[1] = R.lapsDone; f[2] = R.laps; f[3] = R.finished ? 1 : 0; f[4] = pa ? pa.id : -1; f[5] = po ? po.id : -1;
    f[6] = q ? 1 : 0; if (q) { f[7] = q.t; f[8] = q.dur; f[9] = q.ideal; f[10] = q.goodHalf; f[11] = q.perfectHalf; }
    f[12] = R.nextSprintLap || 0; f[13] = n; f[14] = R.events.length; f[15] = P.relay && P.relay.called ? 1 : 0;
    const a = R.finished ? 0 : acc;
    for (let i = 0; i < n; i++) {
      const r = R.riders[i], k = HEAD + i * PER, moving = r.role === 'active' || r.role === 'rest';
      const ds = moving ? r.v * SIM.pathFactor(r.s, r.h) * a : 0;
      f[k] = SIM.mod(r.s + ds, SIM.LAP); f[k + 1] = r.h; f[k + 2] = r.v; f[k + 3] = RC[r.role] === undefined ? 4 : RC[r.role];
      f[k + 4] = (r.sprint ? 1 : 0) | (r.blown ? 2 : 0) | (r.leading ? 4 : 0) | (r.blocked ? 8 : 0);
      f[k + 5] = (r.dist || 0) + ds; f[k + 6] = r.effort; f[k + 7] = r.reserve; f[k + 8] = r.throttle; f[k + 9] = r.draftRed; f[k + 10] = r.charge || 0; f[k + 11] = r.maxReserve;
    }
    return f;
  }
  // the slow-changing things, a few times a second
  function slow() {
    if (!R) return '{}';
    const st = SIM.standings(R), ev = R.events.slice(-3).map(e => ({ t: e.t, kind: e.kind, text: e.text }));
    const lq = R.lastQte ? { quality: R.lastQte.quality, time: R.lastQte.time } : null;
    return JSON.stringify({
      time: R.time, timed: !!R.timed, clock: R.clock || 0, finished: !!R.finished, over: R.over || null, lapsDone: R.lapsDone, laps: R.laps, nextSprint: R.nextSprintLap,
      events: ev, lastQte: lq,
      table: st.map(t => ({ num: t.num, color: t.color, me: !!t.isPlayer, out: !!t.out, laps: t.lapGain, pts: t.points, name: t.active ? t.active.name : t.riders[0].name, kmh: t.active ? t.active.v * 3.6 : 0, status: (!t.isPlayer && t.ai && t.ai.role) || '' }))
    });
  }
  root.SD = { create, tick, slow, press, get R() { return R; } };
})(typeof window !== 'undefined' ? window : globalThis);
