// Six Days: the door between the race engine (SIM, untouched) and the Godot front end.
// Runs in the browser beside the Godot canvas, and in node to record a replay for the desktop preview.
(function (root) {
  'use strict';
  const SIM = root.SIM, DT = 0.025, RC = { rest: 0, active: 1, down: 2, out: 3, off: 4 };
  const RULES = /*__RULES__*/{ rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
  const HEAD = 32, PER = 13;
  let R = null, acc = 0, evSeen = 0, sling = false, call = false;
  // combo call-outs (slipstream, slings, drop-ins): the app's own rules, timed on the race clock
  let CUE = { items: [], lastT: -1e9, prev: {}, broken: false };
  function cueTrack() {
    if (R.opts.autopilot) return;
    const a = R.player.active, now = R.time, lq = R.lastQte, pv = CUE.prev;
    if (CUE.items.length && now - CUE.lastT > 6) { CUE.items = []; CUE.broken = false; }
    const add = (k, v, col, id) => { if (CUE.broken) { CUE.items = []; CUE.broken = false; } const it = { k, v, col, id, at: now, live: !!id }; CUE.items.push(it); if (CUE.items.length > 5) CUE.items.shift(); CUE.lastT = now; return it; };
    if (a && pv.id === a.id && a.slingT > (pv.slingT || 0) + 1) add('SLIPSTREAM', 1.2 * Math.max(pv.charge || 0, a.charge || 0) * 3.6, '#60a5fa');
    if (lq && lq.time !== pv.q) {
      pv.q = lq.time;
      if (lq.quality === 'missed') CUE.items = [];
      else {
        const v = lq.quality === 'perfect' ? 1.2 * 3.6 : lq.quality === 'good' ? null : -3.5 * 3.6;
        if (lq.quality === 'fumble') { CUE.items = []; add('FUMBLED SLING', v, '#f87171'); CUE.broken = true; }
        else add(lq.quality.toUpperCase() + ' SLING', v, lq.quality === 'perfect' ? '#4ade80' : '#a3e635');
      }
    }
    for (const it of CUE.items) if (it.live && !(a && 'd' + a.id === it.id && a.diveT > 0)) it.live = false;
    if (a) { const kmh = a.diveT > 0 ? a.diveBoost * 3.6 : 0;
      if (kmh >= 2) { const it = CUE.items.find(x => x.live && x.id === 'd' + a.id); if (it) { if (kmh > it.v + 0.5) { it.v = kmh; CUE.lastT = now; } } else add('DROP IN', kmh, '#fbbf24', 'd' + a.id); } }
    pv.id = a ? a.id : -1; pv.slingT = a ? a.slingT : 0; pv.charge = a ? a.charge : 0;
  }
  // which teams a headline is about, read from its wording (the engine keeps only the text)
  function evTeams(text) {
    const out = new Set(); let m; const re = /\((\d+)\)/g;
    while ((m = re.exec(text))) out.add(+m[1]);
    const tm = /Teams? ([\d, and]+)/.exec(text); if (tm) for (const n of tm[1].match(/\d+/g) || []) out.add(+n);
    if (/\bYou\b|\bYour\b/.test(text)) out.add(R.player.num);
    return [...out];
  }
  function create(json) {
    const o = Object.assign({ crashes: true, startRider: 'R', seed: 1 + Math.floor(Math.random() * 9000), laps: 40 }, RULES, JSON.parse(json || '{}'));
    R = SIM.createRace(o); acc = 0; evSeen = 0; sling = call = false; CUE = { items: [], lastT: -1e9, prev: { q: null }, broken: false };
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
      SIM.step(R, DT, input); acc -= DT; cueTrack();
    }
    const n = R.riders.length, f = new Float32Array(HEAD + n * PER), P = R.player, q = R.qte;
    const pa = P.active, po = pa ? SIM.partnerOf(pa) : P.riders[0];
    f[0] = R.time; f[1] = R.lapsDone; f[2] = R.laps; f[3] = R.finished ? 1 : 0; f[4] = pa ? pa.id : -1; f[5] = po ? po.id : -1;
    f[6] = q ? 1 : 0; if (q) { f[7] = q.t; f[8] = q.dur; f[9] = q.ideal; f[10] = q.goodHalf; f[11] = q.perfectHalf; }
    f[12] = R.nextSprintLap || 0; f[13] = n; f[14] = R.events.length; f[15] = P.relay && P.relay.called ? 1 : 0;
    // the pass point behind the resting partner, the wheel being followed, and the main bunch
    const rl = P.relay;
    if (pa && po && po.role === 'rest' && !R.opts.autopilot && !R.solo && R.time >= 0) {
      f[23] = SIM.mod(po.s - pa.s, SIM.LAP);
      if (rl.called || q) { const len = Math.max(1.5, pa.v * SIM.pathFactor(pa.s, pa.h) - po.v * SIM.pathFactor(po.s, po.h));
        f[16] = 1; f[17] = po.s - Math.min(len, 9); f[18] = po.s; f[19] = Math.max(0.02, pa.h - 0.06); f[20] = Math.min(0.98, pa.h + 0.06); f[21] = q ? 2 : rl.state === 'approach' ? 1 : 0; }
    } else f[23] = -1;
    f[22] = pa ? pa.slingT || 0 : 0; f[24] = pa && pa.wheel && pa.wheel.role === 'active' ? pa.wheel.id : -1;
    f[25] = R.mainFront || 0; f[26] = R.mainTail || 0; f[27] = pa ? pa.diveT || 0 : 0; f[28] = pa ? pa.diveBoost || 0 : 0;
    const span = (R.mainTail || 0) + SIM.LAP - (R.mainFront || 0);
    const a = R.finished ? 0 : acc;
    for (let i = 0; i < n; i++) {
      const r = R.riders[i], k = HEAD + i * PER, moving = r.role === 'active' || r.role === 'rest';
      const ds = moving ? r.v * SIM.pathFactor(r.s, r.h) * a : 0;
      f[k] = SIM.mod(r.s + ds, SIM.LAP); f[k + 1] = r.h; f[k + 2] = r.v; f[k + 3] = RC[r.role] === undefined ? 4 : RC[r.role];
      f[k + 4] = (r.sprint ? 1 : 0) | (r.blown ? 2 : 0) | (r.leading ? 4 : 0) | (r.blocked ? 8 : 0);
      f[k + 5] = (r.dist || 0) + ds; f[k + 6] = r.effort; f[k + 7] = r.reserve; f[k + 8] = r.throttle; f[k + 9] = r.draftRed; f[k + 10] = r.charge || 0; f[k + 11] = r.maxReserve;
      const ahead = r.role === 'active' && R.mainBunch ? r.dist - (R.mainFront || 0) : 0; f[k + 12] = ahead > 5 && span > 20 ? Math.min(1, ahead / span) : 0;
    }
    return f;
  }
  // the slow-changing things, a few times a second
  function slow() {
    if (!R) return '{}';
    const st = SIM.standings(R), ev = R.events.slice(-3).map(e => ({ t: e.t, kind: e.kind, text: e.text, teams: evTeams(e.text) }));
    const lq = R.lastQte ? { quality: R.lastQte.quality, time: R.lastQte.time } : null;
    return JSON.stringify({
      time: R.time, timed: !!R.timed, clock: R.clock || 0, finished: !!R.finished, over: R.over || null, lapsDone: R.lapsDone, laps: R.laps, nextSprint: R.nextSprintLap,
      events: ev, lastQte: lq, combo: { items: CUE.items.map(i => ({ k: i.k, v: i.v, col: i.col, at: i.at })), lastT: CUE.lastT, broken: CUE.broken },
      table: st.map(t => ({ num: t.num, color: t.color, me: !!t.isPlayer, out: !!t.out, laps: t.lapGain, pts: t.points, name: t.active ? t.active.name : t.riders[0].name, kmh: t.active ? t.active.v * 3.6 : 0, status: (!t.isPlayer && t.ai && t.ai.role) || '' }))
    });
  }
  root.SD = { create, tick, slow, press, get R() { return R; } };
})(typeof window !== 'undefined' ? window : globalThis);
