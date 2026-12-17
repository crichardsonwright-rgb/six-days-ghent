
'use strict';
/* ============================================================
   SIX DAYS — race simulation core (no DOM). Debug build: one Madison.
   ============================================================ */
const SIM = (() => {
  // ---------- track ----------
  const LAP = 166;                 // metres, measured on the inside line
  const W = 6.0;                   // track width, metres
  const R_BEND = 16;               // inside bend radius
  const STRAIGHT = (LAP - 2 * Math.PI * R_BEND) / 2;
  const BANK_BEND = 4.2, BANK_STRAIGHT = 1.6, BANK_CLIMB = 2.6; // effective banking height: diving in a bend / on a straight, and the cost of climbing
  const G = 9.81;
  const BIKE_LEN = 1.8, BIKE_WID = 0.55;
  const KICK_OUT = 0.6, KICK_OUT_AI = 0.75, KICK_V = 0.8;   // slingshot: how far out from the wheel the rider must move (m; a bike is 0.55 m wide, so this is just clear of it), and the kick at full charge (m/s)
  const KD = 0.15, MASS = 80;      // drag constant, rider+bike mass
  const LANE = { sprint: 0.10, race: 0.35, relay: 0.88 };
  const REST_V = 9.5;              // relay-lane rolling speed, m/s
  const SPRINT_PTS = [5, 3, 2, 1];
  const LAP_PTS = 20;

  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const mod = (x, m) => ((x % m) + m) % m;
  function rng32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const A = STRAIGHT / 2, BEND_LEN = Math.PI * R_BEND;
  function isBend(s) {
    return (s >= A && s < A + BEND_LEN) || (s >= A + BEND_LEN + STRAIGHT && s < A + 2 * BEND_LEN + STRAIGHT);
  }
  // riding high on a bend is a longer way round
  function pathFactor(s, h) { return isBend(s) ? R_BEND / (R_BEND + h * W) : 1; }
  // world coordinates (metres, origin at track centre, y down) for drawing
  function posXY(s, h) {
    const r = R_BEND + h * W;
    if (s < A) return [s, r];
    s -= A;
    if (s < BEND_LEN) { const t = s / R_BEND; return [A + r * Math.sin(t), r * Math.cos(t)]; }
    s -= BEND_LEN;
    if (s < STRAIGHT) return [A - s, -r];
    s -= STRAIGHT;
    if (s < BEND_LEN) { const t = s / R_BEND; return [-A - r * Math.sin(t), -r * Math.cos(t)]; }
    s -= BEND_LEN;
    return [-A + s, r];
  }

  // ---------- stats ----------
  const STAT_KEYS = ['top', 'acc', 'thr', 'sprEnd', 'rec', 'stam', 'resil', 'draft', 'hand', 'sling', 'tt', 'derny'];
  const STAT_NAMES = {
    top: 'Top Speed', acc: 'Acceleration', thr: 'Threshold', sprEnd: 'Sprint Endurance', rec: 'Recovery',
    stam: 'Stamina', resil: 'Resilience', draft: 'Drafting', hand: 'Bike Handling', sling: 'Hand Sling',
    tt: 'Time Trial', derny: 'Derny'
  };
  // The two-part sprint (opts.jump, off unless asked for; tested 16 Dec, see the project note "Sprinter and roller sprints").
  // A rider with real acceleration has a JUMP: a short store apart from the red bar. While it lasts the sprint has more power and a higher top
  // speed and the red bar is not touched. When it is empty the sprint carries on as before, paid for from the red bar over the rider's sprint
  // clock (sprT: short for a sprinter, long for a roller). Once the store has been emptied there is no JUMP until it is full again (jumpRec
  // seconds); the ordinary sprint is always there (16 Dec, evening: the strict lock, no sprinting of any kind while the store refills, read
  // to a newcomer as a broken sprint; it survives as the test option opts.jumpStrict). A sprint ridden until blown is followed by a fade that is hard for a rider
  // with little sprint endurance and nothing new for one with a lot.
  let SPR2 = false;
  function derive(st) {
    const J = SPR2, accX = Math.max(0, st.acc / 100 - 0.6);
    const vTop = (64 + 11 * st.top / 100) / 3.6;
    const thrPct = 0.74 + 0.12 * st.thr / 100;
    const vThr = vTop * thrPct;
    return {
      vTop, vThr, thrPct,
      pThr: KD * vThr ** 3,
      pHold: KD * vTop ** 3,
      pPeak: KD * vTop ** 3 * (1.15 + 0.45 * st.acc / 100 + (J ? 1.5 * accX : 0)),      // with the jump: more for the quick
      pPeak0: KD * vTop ** 3 * (1.15 + 0.45 * st.acc / 100),                             // the sprint without the jump
      vSpr: vTop * (J ? 1 + 0.3 * accX : 1),                                             // top speed while the jump lasts
      jumpT: J ? 8 * Math.max(0, st.acc / 100 - 0.4) : 0, jumpRec: 60,                    // seconds of jump; seconds to refill it
      sprT: J ? 16 * Math.pow(st.sprEnd / 100, 1.5) : 0,                                 // seconds of sprint from an empty red bar (0: burstT, as before)
      fadeCap: J ? Math.max(0.3, Math.min(0.92, -0.3 + 1.4 * st.sprEnd / 100)) : 0.92,   // share of threshold left just after a sprint ridden until blown
      burstT: 5 + 8 * st.sprEnd / 100,          // seconds of full sprint
      drainT: 30 - 18 * st.rec / 100,           // seconds to clear the red bar at rest
      reserveT: 420 + 600 * st.stam / 100,      // seconds at threshold to empty the night reserve
      draftMax: 0.28 + 0.12 * st.draft / 100,
      dive: 0.45 + 0.40 * st.hand / 100,        // share of banking height returned as speed
      slingWin: 0.15 + 0.25 * st.sling / 100,   // seconds, total "good" window
      slingPerfect: 0.25 + 0.25 * st.sling / 100, // share of the window that is "perfect"
      ttDrag: 1 - 0.09 * st.tt / 100,           // solo drag multiplier (≈ +3% speed at 100)
      fatPerNight: 10 - 6 * st.resil / 100
    };
  }

  const TEAM_COLORS = ['#e6194b', '#f58231', '#ffe119', '#bfef45', '#3cb44b', '#42d4f4', '#4363d8', '#911eb4', '#f032e6', '#a9a9a9', '#9a6324', '#469990'];
  const S_NAMES = ['Brouckx', 'Halloran', 'Dekeyne', 'Morvan', 'Stahlberg', 'Okonjo', 'Pellizza', 'Rasmund', 'Tavares', 'Wijnants', 'Kessler'];
  const R_NAMES = ['Verschoote', 'Hauben', 'Ostrowski', 'McAllan', 'Gervais', 'Thorsen', 'Baumeler', 'Castellano', 'De Rycke', 'Nakashima', 'Villeroy'];
  const PLAYER_TEAM = {
    S: { name: 'Van Aerde', stats: { top: 86, acc: 82, thr: 54, sprEnd: 50, rec: 55, stam: 50, resil: 55, draft: 70, hand: 72, sling: 68, tt: 45, derny: 50 } },
    R: { name: 'Lindqvist', stats: { top: 58, acc: 55, thr: 84, sprEnd: 90, rec: 72, stam: 84, resil: 78, draft: 62, hand: 66, sling: 75, tt: 78, derny: 70 } }
  };
  const RANGES = {
    S: { top: [78, 92], acc: [72, 90], thr: [46, 62], sprEnd: [38, 60], rec: [40, 70], stam: [40, 62], resil: [40, 70], draft: [50, 85], hand: [50, 90], sling: [40, 90], tt: [30, 70], derny: [30, 70] },
    R: { top: [48, 66], acc: [45, 65], thr: [72, 92], sprEnd: [82, 98], rec: [55, 85], stam: [70, 92], resil: [60, 90], draft: [45, 80], hand: [45, 85], sling: [40, 90], tt: [50, 90], derny: [45, 90] }
  };
  function genStats(type, rng) {
    const o = {};
    for (const k of STAT_KEYS) { const [a, b] = RANGES[type][k]; o[k] = Math.round(a + (b - a) * rng()); }
    return o;
  }

  // ---------- events ----------
  const EVENTS = {
    practice: { name: 'Changeover practice', placing: [], practice: true, rank: 'laps', lapPts: 0, sprintPts: [0, 0, 0, 0] },
    madison:  { name: 'Madison', lapPts: 20, placing: [20, 12, 10, 8, 6, 4], laps: 0, lapsCount: true, rank: 'laps' },
    points:   { name: 'Points race', placing: [10, 6, 5, 4, 3, 2], laps: 50, solo: true, lapsCount: true, rank: 'points', lapPts: 20, pick: { type: 'R', p: 0.8 } },
    elim:     { name: 'Elimination', placing: [10, 6, 5, 4, 3, 2], solo: true, elim: 3, rank: 'elim', lapPts: 0, sprintPts: [0, 0, 0, 0], pick: { type: 'S', p: 0.6 } },
    teamelim: { name: 'Team elimination', placing: [20, 12, 10, 8, 6, 4], elim: 10, rank: 'elim', lapPts: 0, sprintPts: [0, 0, 0, 0] },
    flying:   { name: 'Flying lap', placing: [10, 6, 5, 4, 3, 2], tt: 1, rank: 'time', lapPts: 0, sprintPts: [0, 0, 0, 0], pick: { type: 'S', p: 0.9 } },
    tt500:    { name: '500 m time trial', placing: [20, 12, 10, 8, 6, 4], tt: 3, rank: 'time', lapPts: 0, sprintPts: [0, 0, 0, 0], pick: { type: 'S', p: 0.6 } },
    scratch:  { name: 'Scratch', placing: [10, 6, 5, 4, 3, 2], laps: 25, solo: true, lapsCount: true, rank: 'finish', noSprints: true, lapPts: 0, sprintPts: [0, 0, 0, 0], pick: { type: 'S', p: 0.65 } }
  };
  // the result of an event: teams in finishing order, what each scored in it, and what it pays into the six-day classification
  function eventResult(R) {
    const EV = EVENTS[R.event] || EVENTS.madison, fo = R.finishOrder || [], fd = R.finishDist || {};
    const row = t => ({ t, laps: t.lapGain - t.start.laps, pts: t.points - t.start.points, fin: fo.indexOf(t.num) < 0 ? 99 : fo.indexOf(t.num), d: fd[t.num] !== undefined ? fd[t.num] : (t.active ? t.active.dist : -1e9) });
    if (R.tt) {
      const times = Object.assign({}, R.ttTimes); times[R.tt.team] = R.tt.time || 99;
      return Object.keys(times).map(n => ({ n: +n, time: times[n] })).sort((a, b) => a.time - b.time).map((x, i) => { const t = R.teams.find(q => q.num === x.n); return { num: x.n, name: t.name, pos: i + 1, laps: 0, pts: 0, time: x.time, placing: EV.placing[i] || 0, lapsToOverall: 0 }; });
    }
    if (R.elim) {
      // eliminations: the winner of the last sprint, then the rest in reverse order of going out
      const live = R.teams.filter(t => !R.elim.order.includes(t.num)).sort((a, b) => (b.active ? b.active.dist : -1e9) - (a.active ? a.active.dist : -1e9)).map(t => t.num);
      const nums = (R.elim.result || live).concat(R.elim.result ? [] : R.elim.order.slice().reverse()).concat(R.elim.result ? R.elim.order.slice().reverse().filter(n => !R.elim.result.includes(n)) : []);
      for (const t of R.teams) if (!nums.includes(t.num)) nums.push(t.num);          // a team taken out by a crash is not in the order of going out: it is placed last
      return nums.map((n, i) => { const t = R.teams.find(q => q.num === n); return { num: n, name: t.name, pos: i + 1, laps: 0, pts: 0, placing: EV.placing[i] || 0, lapsToOverall: 0 }; });
    }
    const rows = R.teams.map(row);
    const byFinish = (a, b) => (a.fin - b.fin) || (b.d - a.d);
    rows.sort((a, b) => (a.t.out - b.t.out) || (EV.rank === 'points' ? (b.pts - a.pts) : EV.rank === 'laps' ? (b.laps - a.laps) || (b.pts - a.pts) : EV.rank === 'finish' ? (b.laps - a.laps) : 0) || byFinish(a, b));
    return rows.map((x, i) => ({ num: x.t.num, name: x.t.name, pos: i + 1, laps: x.laps, pts: x.pts, placing: EV.placing[i] || 0, lapsToOverall: EV.lapsCount ? x.laps : 0 }));
  }

  // ---------- the six days: a programme of events each night, a running classification, and fatigue carried from event to event ----------
  const NIGHT_ORDER = ['madison', 'points', 'teamelim', 'flying', 'derny', 'elim', 'scratch', 'tt500', 'madison'];
  function sixProgramme(night, length) {
    const full = length === 'full' || length === 'night';      // 'full': six full-length nights; 'night': the last night alone, full length; 'night-short': the last night alone, short
    const open = full ? 20 : 3, close = full ? ([30, 45, 30, 45, 30, 60][night - 1] || 60) : (night === 6 ? 8 : 5);
    const list = NIGHT_ORDER.filter(e => EVENTS[e]).map(e => ({ event: e }));
    list[0].minutes = open; list[list.length - 1].minutes = close;
    if (!full) for (const e of list) if (e.event === 'teamelim') e.elimEvery = 5;      // short nights: a team goes every 5 laps, not 10
    return list;
  }
  function sixNew(length) {
    const S = { night: String(length).indexOf('night') === 0 ? 6 : 1, idx: 0, length: length || 'short', table: {}, nightFat: {}, tourFat: {}, history: [] };
    for (let n = 1; n <= 12; n++) { S.table[n] = { laps: 0, pts: 0 }; S.nightFat[n] = [0, 0]; S.tourFat[n] = [0, 0]; }
    return S;
  }
  const sixLaps = x => x.laps + Math.floor(x.pts / 100);       // a bonus lap for every 100 points
  function sixRanking(S) { return Object.keys(S.table).map(n => ({ num: +n, laps: sixLaps(S.table[n]), pts: S.table[n].pts })).sort((a, b) => (b.laps - a.laps) || (b.pts - a.pts) || (a.num - b.num)); }
  function sixCurrent(S) { const p = sixProgramme(S.night, S.length); return S.night > 6 ? null : Object.assign({ n: S.idx + 1, of: p.length, night: S.night }, p[S.idx]); }
  function sixOpts(S) {
    const ev = sixCurrent(S), standings = [], fatigue = {};
    for (let n = 1; n <= 12; n++) { standings.push({ laps: sixLaps(S.table[n]), points: S.table[n].pts }); fatigue[n] = [0, 1].map(i => Math.min(85, S.nightFat[n][i] + S.tourFat[n][i])); }
    const out = { event: ev.event, minutes: ev.minutes || 0, standings, fatigue, tank: true }; if (ev.elimEvery) out.elimEvery = ev.elimEvery; return out;
  }
  function sixApply(S, R) {
    const res = eventResult(R), ev = sixCurrent(S);
    for (const x of res) { S.table[x.num].pts += x.placing; S.table[x.num].laps += x.lapsToOverall; }
    for (const t of R.teams) t.riders.forEach((r, i) => {
      const used = Math.max(0, r.startReserve - r.reserve), rode = !!r.rode;
      if (rode) S.nightFat[t.num][i] += used * (0.30 - 0.15 * r.stats.resil / 100) + (r.crashFat || 0) * 0.5;
      else S.nightFat[t.num][i] = Math.max(0, S.nightFat[t.num][i] - 4);            // sat this one out: a little comes back
    });
    S.history.push({ night: S.night, event: ev.event, result: res });
    S.idx++;
    if (S.idx >= sixProgramme(S.night, S.length).length) {                          // the night is over: sleep clears most of it, the rest is carried through the week
      for (let n = 1; n <= 12; n++) for (const i of [0, 1]) { S.tourFat[n][i] = (S.tourFat[n][i] + S.nightFat[n][i]) * 0.4; S.nightFat[n][i] = 0; }
      S.night = String(S.length).indexOf('night') === 0 ? 7 : S.night + 1; S.idx = 0;
    }
    return res;
  }

  // ---------- race set-up ----------
  function createRace(opts) {
    const o = Object.assign({ crashes: true, night: 1, laps: 40, seed: 7, startRider: 'R', autopilot: false, teams: 12, restDrainMul: 1, reserveHard: 1, moves: false, sprintAware: false, counters: false, phases: false, sc1: false, sc2: false, sc3: false, posture: false, standings: null, rollIn: 0, minutes: 0, endLaps: 50, tank: false, tankBase: 0.35, fatigue: null, event: 'madison', bunchPace: true, untether: true, holdWheel: true, throughOff: true, counterGate: true, topTeam: true }, opts || {});
    const rng = rng32(o.seed * 7919 + 13);
    const statRng = rng32(20261201);  // the field is the same every race
    const R = {
      opts: o, rng, time: -o.rollIn, laps: o.laps, lapsDone: 0, finished: false, over: null,
      teams: [], riders: [], log: [], sprint: null, sprintResults: [],
      nextSprintLap: 0, toSprint: 0, median: 0, frontNorm: 0, anyAway: false,
      stats: { contacts: 0, crashes: 0 }, qte: null, finishT: 0
    };
    // ----- the event -----
    const EV = EVENTS[o.event] || EVENTS.madison;
    R.event = o.event; R.solo = !!EV.solo; R.sprintPts = EV.sprintPts || SPRINT_PTS; R.lapPts = EV.lapPts || 0;
    if (EV.laps && !opts.laps) { o.laps = EV.laps; o.minutes = 0; R.laps = o.laps; }
    const sprintLaps = [];
    if (EV.noSprints) { sprintLaps.push(o.laps); }
    else
    // a Madison run to the clock: so many minutes, then a fixed number of laps. Until time is up the finish lap is only an estimate.
    if (o.minutes > 0) { R.timed = true; R.clock = o.minutes * 60; R.endLaps = o.endLaps; o.laps = Math.round(R.clock / 10.6) + o.endLaps; R.laps = o.laps; for (let l = 10; l < o.laps + 400; l += 10) sprintLaps.push(l); }
    else {
    for (let l = 10; l < o.laps; l += 10) sprintLaps.push(l);
    sprintLaps.push(o.laps);
    }
    if (EV.noSprints) { R.timed = false; }
    if (EV.tt) { R.timed = false; R.tt = { laps: EV.tt, wind: 3, windLap: 1, kick: [1.4, 0.6, -1.2], phase: 'windup', time: null, t0: null, n: 0, team: o.only || 0 }; sprintLaps.length = 0; sprintLaps.push(9999); R.laps = o.laps = 9999; R.time = 0; o.rollIn = 0; }
    if (EV.elim) { R.timed = false; R.elim = { every: opts.elimEvery || EV.elim, nextLap: opts.elimEvery || EV.elim, order: [], final: false, result: null }; R.eStats = { lapped: 0, awayT: 0, bridges: 0, longMoves: 0, covers: 0, overs: 0 }; sprintLaps.length = 0; sprintLaps.push(R.elim.nextLap); R.laps = o.laps = 9999; }
    if (EV.practice) { R.timed = false; R.practice = true; sprintLaps.length = 0; sprintLaps.push(9999); R.laps = o.laps = 9999; R.time = 0; o.rollIn = 0; R.relayPar = Object.assign({}, RELAY_DEF, o.relayPar || {}); }
    if (o.manual && !EV.solo && !R.relayPar) R.relayPar = Object.assign({}, RELAY_DEF, o.relayPar || {});   // a co-op race: the resting rider is ridden by the second player
    R.sprintLaps = sprintLaps; R.nextSprintLap = sprintLaps[0]; R.toSprint = sprintLaps[0] * LAP;

    const playerIdx = Math.min(6, o.teams - 1);
    let ni = 0;
    for (let i = 0; i < o.teams; i++) {
      const isPlayer = i === playerIdx;
      const team = {
        id: i, num: i + 1, color: isPlayer ? '#ffffff' : TEAM_COLORS[i % TEAM_COLORS.length], isPlayer,
        riders: [], active: null, points: 0, lapGain: 0, out: false, lastDist: 0,
        relay: { called: false, state: 'idle', qteT: 0 }, slings: { perfect: 0, good: 0, fumble: 0, missed: 0 },
        ai: { mode: 'bunch', pullT: 0, pullDur: 8 + rng() * 8, swing: false, swingT: 0, changeAt: 14 + rng() * 22, attackT: 0, attackLapGain: 0, sprintLap: -1, contest: false, aggr: 0.5 + rng(), sprintDoneT: 0, tgtH: LANE.sprint }
      };
      for (const type of ['S', 'R']) {
        let name, stats;
        if (isPlayer) { name = PLAYER_TEAM[type].name; stats = Object.assign({}, PLAYER_TEAM[type].stats); }
        else { name = (type === 'S' ? S_NAMES : R_NAMES)[ni % 11]; stats = genStats(type, statRng);          // the draw is always made, so the rest of the field is the same in every mode
          if (o.rival === i) stats = Object.assign({}, PLAYER_TEAM[type].stats); }                                     // head to head: the second player's pair rides on exactly the first player's numbers, under its own names
        SPR2 = !!o.jump; const par = derive(stats);
        const fatigue = (o.night - 1) * par.fatPerNight;
        const rd = {
          id: R.riders.length, team, name, type, stats, par,
          s: 0, h: LANE.relay, v: REST_V, dist: 0, role: 'rest', latV: 0,
          effort: 0, blown: false, fatigue, maxReserve: 100 - fatigue, reserve: 100 - fatigue, startReserve: 100 - fatigue,
          throttle: 0.7, sprint: false, targetH: LANE.relay, targetV: REST_V,
          draftRed: 0, charge: 0, slingT: 0, slingRed: 0, slingshots: 0, wheel: null, diveT: 0, diveBoost: 0, pUsed: 0, intensity: 0, blocked: false, wobbleT: 0, contactCd: 0, downT: 0, crashes: 0,
          nb: { lead: null, leadGap: 99, gapAny: 999, behind: 0 }
        };
        team.riders.push(rd); R.riders.push(rd);
      }
      if (!isPlayer) ni++;
      team.name = team.riders[0].name + ' / ' + team.riders[1].name;
      team.strength = team.riders.reduce((a, r) => a + (r.stats.thr + r.stats.stam + r.stats.top + r.stats.rec) / 4, 0) / 2;
      R.teams.push(team);
    }
    R.player = R.teams[playerIdx];
    // head to head: a second team ridden by a person on another device
    if (o.rival != null && R.teams[o.rival] && R.teams[o.rival] !== R.player) { R.rival = R.teams[o.rival]; R.rival.isPlayer = true; }
    { const ss = R.teams.map(t => t.strength), lo = Math.min(...ss), hi = Math.max(...ss); for (const t of R.teams) t.strength = (t.strength - lo) / (hi - lo || 1); }
    R.chaseLevel = 0; R.respThr = 0.6; R.bunchOrder = []; R.frontResp = false;
    // the tank: sitting in the wheels for the whole event costs a fixed share of it whatever the length; what empties it is riding over threshold
    if (o.tank) { const secs = o.minutes > 0 ? o.minutes * 60 + o.endLaps * 10.7 : o.laps * 10.7; R.baseDrain = clamp(o.tankBase * 700 / (secs * 0.55), 0.05, 1); } else R.baseDrain = 1;
    if (o.fatigue) for (const t of R.teams) { const f = o.fatigue[t.num]; if (f) t.riders.forEach((r, i) => { r.fatigue = f[i] || 0; r.maxReserve = r.reserve = r.startReserve = Math.max(10, 100 - r.fatigue); }); }
    R.events = []; R.restDrainMul = o.restDrainMul; R.reserveHard = o.reserveHard; R.moveLog = []; R.move = null; R.conceded = null;
    if (o.moves) {
      R.linePar = { turn: 14, maxEffort: 0.6, cap: 1.3, slide: 1.0, offset: 0.105, slot: 1.4, gain: 0.9, kick: -1.4, escThr: 1.3, escOpen: 30, escEff: 0.42, tiredTempo: 0.58, tiredOut: 0.72, escKick: 0, escKickTo: 0.5, escTurnEnd: 0.6, escTurn: 14, homeThr: 1.1, pullKick: 1.5, cruise: o.cruise || 0.95 };
      R.gChase = { pull: chasePull(R), inLine: [], dropping: false, smooth: true }; R.gEsc = { pull: escapePull(R), smooth: true, inLine: [], all: [], dropping: false };
      R.gHome = { pull: (team, r, n, pl) => { r.throttle = R.bunchV > r.v - 1.5 ? 1.3 : R.linePar.homeThr;   // if the bunch winds up again, defend the lap
        pl.pullThr = r.throttle; return n > 1 && (pl.t >= 10 || (r.effort >= 0.5 && pl.t > 2)); }, smooth: true, inLine: [], all: [], dropping: false };
      R.counter = null; R.counters = 0; R.softPedal = false; R.homeHold = false; R.bunchFront = 0; R.homeHist = []; R.reopened = 0; R.fadeFollows = 0; R.bridges = 0; R.counterSlings = 0; R.homeJoined = 0;
    }
    // a race can start from a set of standings (laps and points already on the board), which is what drives who attacks, joins, works and chases
    if (o.standings === 'random') {
      const rk = R.teams.map(t => ({ t, k: t.strength + (rng() - 0.5) * 0.9 })).sort((a, b) => b.k - a.k);
      const lapsBy = [0, 0, 0, 0, -1, -1, -1, -1, -2, -2, -3, -4];
      rk.forEach((x, i) => { x.t.lapGain = lapsBy[Math.min(i, lapsBy.length - 1)]; x.t.points = Math.round(rng() * 50 + x.t.strength * 30); });
    } else if (Array.isArray(o.standings)) o.standings.forEach((x, i) => { if (R.teams[i]) { R.teams[i].lapGain = x.laps || 0; R.teams[i].points = x.points || 0; } });
    for (const t of R.teams) t.start = { laps: t.lapGain, points: t.points };
    // grid: single file in the sprinters' lane, rolling start; partners spread round the relay lane
    const order = R.teams.map((t, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    // put the player mid-pack
    const pi = order.indexOf(playerIdx); const mid = Math.floor(o.teams / 2);
    [order[pi], order[mid]] = [order[mid], order[pi]];
    order.forEach((ti, k) => {
      const team = R.teams[ti];
      let startType = team.isPlayer ? (team === R.rival ? o.rivalStart || 'R' : o.startRider) : EV.pick ? (rng() < EV.pick.p ? EV.pick.type : EV.pick.type === 'S' ? 'R' : 'S') : (rng() < 0.5 ? 'S' : 'R');
      const act = team.riders.find(r => r.type === startType), rest = team.riders.find(r => r !== act);
      act.role = 'active'; act.dist = -4 - k * 2.3 - o.rollIn * 13.4; act.s = mod(act.dist, LAP); act.h = LANE.sprint; act.targetH = LANE.sprint; act.v = 14;
      rest.role = R.solo ? 'off' : 'rest'; rest.s = mod(60 + k * (LAP / o.teams), LAP); rest.h = LANE.relay; rest.v = REST_V;
      team.active = act; team.lastDist = act.dist;
      if (R.practice && !team.isPlayer) { team.out = true; team.active = null; act.role = 'off'; rest.role = 'off'; }   // an empty track: just the one team
      if (R.tt) {
        // a timed run: one team on the track. The partner rides the run-up and launches the timed rider with a sling
        if (!R.tt.team) R.tt.team = R.player.num;
        if (team.num !== R.tt.team) { team.out = true; team.active = null; act.role = 'off'; rest.role = 'off'; }
        else {
          // the wind-up: the partner paces for three laps with the timed rider on the wheel, and releases them at the start line
          const w0 = R.tt.wind * LAP;
          rest.role = 'active'; rest.dist = -w0 - 2; rest.s = mod(rest.dist, LAP); rest.h = 0.45; rest.targetH = 0.45; rest.v = 11.5; rest.throttle = 0.6;
          act.role = 'active'; act.dist = rest.dist - BIKE_LEN - 0.6; act.s = mod(act.dist, LAP); act.h = 0.45; act.targetH = 0.45; act.v = 11.5; act.throttle = 0.6; act.follow = rest;
          team.active = rest; team.lastDist = rest.dist; team.ttRider = act; team.ttLead = rest;
        }
      }
    });
    if (R.tt && !o._sub) {
      // every other team's time comes from riding the same run under the same rules
      R.ttTimes = {};
      for (const t of R.teams) if (t.num !== R.tt.team) {
        const sub = createRace(Object.assign({}, opts, { only: t.num, autopilot: true, _sub: true, crashes: false, seed: o.seed * 31 + t.num }));
        let n = 0; while (!sub.finished && n++ < 8000) step(sub, 0.025, {});
        R.ttTimes[t.num] = sub.tt.time || 99;
      }
    }
    log(R, R.timed ? 'Rolling start — ' + o.minutes + ' minutes, then ' + o.endLaps + ' laps; a sprint every 10 laps' : 'Rolling start — ' + o.laps + ' laps, sprints on laps ' + sprintLaps.join(', '), 'info');
    return R;
  }

  // headline events for the on-screen commentary
  const isYou = (R, t) => t === R.player && !R.opts.autopilot && !R.rival;   // with two human teams, every message uses names
  const who = (R, t) => isYou(R, t) ? 'You' : (t.active ? t.active.name : t.riders[0].name) + ' (' + t.num + ')';
  const names = (R, ts) => { const a = ts.map(t => who(R, t)); return a.length < 2 ? a[0] || '' : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };
  const have = (R, ts) => ts.length > 1 || (ts[0] && isYou(R, ts[0])) ? 'have' : 'has';
  function headline(R, kind, text, merge) {
    const last = R.events[R.events.length - 1];
    if (merge && last && last.kind === kind && R.time - last.t < 4 && last.items) { last.items.push(merge); last.text = text(last.items); last.rev = (last.rev || 0) + 1; return; }
    R.events.push(merge ? { t: R.time, kind, items: [merge], text: text([merge]) } : { t: R.time, kind, text });
  }
  function log(R, msg, kind) {
    R.log.push({ t: R.time, msg, kind: kind || 'info' });
    if (R.log.length > 200) R.log.shift();
  }
  const partnerOf = r => r.team.riders[0] === r ? r.team.riders[1] : r.team.riders[0];
  const sd = (a, b) => { let d = mod(b.s - a.s, LAP); return d > LAP / 2 ? d - LAP : d; }; // signed: b ahead of a => +
  // Working in a move with the player, stage 1 (three options, all off unless asked for; tested 16 Dec, see the project note of that date):
  //   opts.rota     a ridden team that rides in a move's line, or goes to the front of a chase at its pace, is part of that line
  //   opts.room     metres a computer rider leaves behind a person, in place of the usual 0.25 (so a person on the front can always swing up)
  //   opts.sideFix  the sideways overlap test compares both riders where they were at the start of the step (riders are moved one at a time)
  const sd0 = (a, b) => { let d = mod((b.s0 === undefined ? b.s : b.s0) - a.s, LAP); return d > LAP / 2 ? d - LAP : d; };
  const ridden = (R, r) => r.team.isPlayer && !R.opts.autopilot && !r.follow;
  const roomFor = (R, r, L) => R.opts.room && L && ridden(R, L) && !ridden(R, r) ? Math.max(0, R.opts.room - 0.25) : 0;
  const inRota = t => !!(t.ai.pl && t.ai.pl.ridden && t.ai.pl.state !== 'out');
  // Where a ridden team stands in a line the computer has not put it in, read from where it rides: 'line' on the black line and on the wheel of the
  // line (within 2.5 m of the rider in it ahead; or at its head with the others close behind), 'drop' up the track beside them (coming off a turn),
  // otherwise 'out'. A rider who leaves more room than that is sitting behind the line, and riders coming off a turn drop in ahead of them.
  // others: the computer riders of the group; workers: those who take turns; ref: the pace the line is riding (null while a move is still opening its gap).
  // At the head of the line (nobody of the group ahead), 2 s at the line's pace is a turn. A visit to the head that ends without one is a missed turn, and
  // the rider is then sitting on (opts.rotaSit: after how many in a row, 1 unless set): the line leaves them at the back, as it does a computer passenger,
  // until they come to the front and lead. A turn missed on tired legs (red bar past the computer riders' own "tired" mark) is forgiven as theirs is:
  // the rider is back in the rotation once the red bar is under 40%. A leader who rides well under the pace for 3 s, or stays on the front far beyond a normal turn, is come
  // through on by the usual "rider in the way" rule; if nobody gets past in 8 s they go back onto the wheel.
  function riddenLine(R, t, others, workers, ref) {
    const r = t.active, pl = t.ai.pl && t.ai.pl.ridden ? t.ai.pl : (t.ai.pl = { ridden: true, state: 'out', t: 0, pass: false, miss: R.opts.rotaIn ? 0 : 1, head0: null, slow0: null, work0: null, turn: false });
    const lat = (r.h - LANE.sprint) * W, o = others.filter(x => x !== t && x.active).map(x => x.active);
    const gapTo = a => Math.abs(a.dist - r.dist) - BIKE_LEN;
    pl.near = o.some(a => gapTo(a) < 8); pl.on = lat < 0.4;
    const tail = o.length ? Math.min(...o.map(a => a.dist)) : r.dist;
    const up = workers.filter(x => x.active && (!x.ai.pl || x.ai.pl.state === 'line') && x.active.dist > r.dist).map(x => x.active.dist);
    const reach = up.length ? Math.min(...up) - r.dist - BIKE_LEN < (R.opts.rotaReach || 2.5) : o.some(a => gapTo(a) < 3);
    const head = pl.on && reach && workers.length > 0 && !up.length && o.every(a => a.dist < r.dist - 0.3);
    if (head) {
      if (pl.head0 === null) { pl.head0 = R.time; pl.slow0 = null; pl.work0 = null; pl.v0 = r.v; pl.turn = false; }
      const slow = r.intensity < 0.95 && r.v < (ref === null ? pl.v0 : ref) - 0.5;
      if (slow) { pl.work0 = null; if (pl.slow0 === null) pl.slow0 = R.time; }
      else { pl.slow0 = null; if (pl.work0 === null) pl.work0 = R.time; pl.led = R.time; if (R.time - pl.work0 >= 2) { pl.turn = true; pl.miss = 0; } }
      const tooSlow = pl.slow0 !== null && R.time - pl.slow0 > 3;
      if (!pl.pass && (tooSlow || R.time - pl.head0 > (R.opts.rotaLong || 28))) { pl.pass = true; pl.pass0 = R.time; pl.passSlow = tooSlow; }
      else if (pl.pass && pl.passSlow && pl.work0 !== null && R.time - pl.work0 > 2) pl.pass = false;                    // back up to pace: the wheel behind stays there
      else if (pl.pass && R.time - pl.pass0 > 8) { pl.pass = false; pl.head0 = R.time; pl.slow0 = null; }           // nobody could get past: try again after another long turn
    } else {
      if (pl.head0 !== null && !pl.turn) { pl.miss++; pl.tiredMiss = r.effort >= R.linePar.tiredTempo || r.blown; }
      pl.head0 = null; pl.pass = false; pl.slow0 = null; pl.work0 = null;
    }
    const sitN = R.opts.rotaSit === undefined ? 1 : R.opts.rotaSit;
    if (pl.miss > 0 && pl.tiredMiss && r.effort < 0.4 && !r.blown) pl.miss = 0;
    // a rider who is sitting on but will not give up the wheel: the computer rider coming off its turn rides beside them waiting for the place, and after
    // 10 s (opts.rotaWait) drops in behind them instead. That puts the rider back in the line, so the rotation carries them to the front again
    if (pl.miss > 0 && pl.on && up.length && Math.min(...up) - r.dist - BIKE_LEN < (R.opts.rotaReach || 2.5) && workers.some(x => x.active && x.ai.pl && x.ai.pl.state === 'drop' && x.active.dist > r.dist - BIKE_LEN - 1.5 && x.active.dist < r.dist + BIKE_LEN + 2)) {
      if (pl.wait0 == null) pl.wait0 = R.time; else if (R.time - pl.wait0 > (R.opts.rotaWait || 10)) { pl.miss = 0; pl.wait0 = null; }
    } else pl.wait0 = null;
    pl.sit = sitN > 0 && pl.miss >= sitN; pl.head = head;
    pl.state = pl.pass ? 'out' : pl.on && reach ? (pl.sit && !head ? 'out' : 'line') : !pl.on && pl.near && !pl.sit && r.dist > tail - BIKE_LEN - 1 ? 'drop' : 'out';
  }
  function riddenClear(R) { for (const t of R.teams) { if (t.ai.pl && t.ai.pl.ridden) t.ai.pl = null; t.ai.rch = null; t.ai.rq0 = null; } R.gEsc.grp = null; R.gEsc.pair = false; R.gEsc.thru = false; R.gEsc.thru0 = null; }

  // ---------- neighbours & draft ----------
  function computeNeighbours(R, act) {
    for (const r of act) {
      let lead = null, leadGap = 99, gapAny = 999, gapBack = 999, behind = 0, best = 0, sum = 0;
      for (const o of act) {
        if (o === r) continue;
        const fw = mod(o.s - r.s, LAP);            // o is fw metres ahead
        const lat = Math.abs(o.h - r.h) * W;
        if (fw < gapAny) gapAny = fw;
        const bw = LAP - fw;
        if (bw < 12) behind++;
        if (bw < gapBack) gapBack = bw;
        if (fw <= 14) {
          const net = Math.max(0, fw - BIKE_LEN);
          const c = Math.pow(clamp(1 - net / 9, 0, 1), 1.2) * clamp(1 - lat / 1.4, 0, 1);
          if (c > best) best = c; sum += c;
          if (lat < BIKE_WID && fw - BIKE_LEN < leadGap) { lead = o; leadGap = fw - BIKE_LEN; }
        }
      }
      r.nb.lead = lead; r.nb.leadGap = leadGap; r.nb.gapAny = gapAny; r.nb.gapBack = gapBack; r.nb.behind = behind;
      r.draftRed = r.par.draftMax * best + Math.min(0.10, 0.03 * (sum - best)) * Math.min(1, best / 0.3);
    }
  }
  function slotFree(act, r, h, back, ahead) {
    for (const o of act) {
      if (o === r) continue;
      if (Math.abs(o.h - h) * W < BIKE_WID + 0.08) { const d = sd(r, o); if (d > -back && d < ahead) return false; }
    }
    return true;
  }

  // ---------- contact & crashes ----------
  function contact(R, a, b, kind, sev) {
    if (R.tt) return;                             // a pacer and the rider on their wheel: nobody else on the track, nothing to crash into
    if (a.contactCd > 0 || b.contactCd > 0) return;
    a.contactCd = b.contactCd = 1.5;
    R.stats.contacts++;
    const human = (a.team.isPlayer || b.team.isPlayer) && !R.opts.autopilot;
    let S = 0.2 + 0.6 * clamp(sev, 0, 1.5) + (a.blown ? 0.2 : 0) + (a.effort > 0.8 ? 0.1 : 0) - 0.5 * a.stats.hand / 100;
    let pCrash = R.opts.crashes ? clamp(0.03 + 0.18 * S, 0.01, 0.35) * (human ? 1 : 0.15) : 0;
    const roll = R.rng();
    if (roll < pCrash) {
      crash(R, a, kind);
      if (R.rng() < 0.35) crash(R, b, kind);
    } else if (roll < pCrash + 0.4) {
      a.v *= 0.93; a.effort = Math.min(1, a.effort + 0.08); b.v *= 0.98; a.wobbleT = 0.8;
      if (human) log(R, 'Touch of wheels: ' + a.name + ' and ' + b.name + ' (speed and effort lost)', 'warn');
    } else {
      a.v *= 0.97; a.wobbleT = 0.5;
      if (human) log(R, 'Wobble: ' + a.name + ' brushes ' + b.name, 'warn');
    }
  }
  function crash(R, r, kind) {
    if (r.role !== 'active') return;
    const team = r.team;
    R.stats.crashes++;
    r.crashes++;
    const serious = R.rng() < 0.10;
    const act = R.riders.filter(x => x.role === 'active' && x !== r);
    r.role = serious ? 'out' : 'down'; r.downT = 20; r.sprint = false; r.latV = 0;
    r.reserve = Math.max(0, r.reserve - 15); r.crashFat = (r.crashFat || 0) + 8;
    log(R, 'CRASH: ' + r.name + ' (team ' + team.num + ') goes down' + (serious ? ' — serious, out of the Six Days' : ''), 'crash');
    { const pr = partnerOf(r), rep = serious ? 'out of the race' : pr.role === 'rest' ? pr.name + ' takes over' : 'the team waits for a rider to remount';
      headline(R, 'crash', it => 'Crash! ' + it.join('; '), (isYou(R, team) ? 'You are down' : r.name + ' (' + team.num + ') is down') + ' — ' + rep); }
    // pile-up check for riders close behind
    for (const o of act) {
      const d = sd(o, r);
      if (d > 0 && d < 7 && Math.abs(o.h - r.h) * W < 1.0) {
        if (R.rng() < 0.3 * (1 - o.stats.hand / 130)) crash(R, o, 'pileup'); else { o.v *= 0.9; o.wobbleT = 0.8; }
      }
    }
    if (serious) {
      team.out = true; team.active = null;
      for (const x of team.riders) if (x.role !== 'out') x.role = 'out';
      if (team.isPlayer && !R.opts.autopilot) { R.finished = true; R.over = 'crash'; }
      return;
    }
    team.relay.state = 'idle'; team.relay.called = false; team.qte = null; if (R.qte && R.qte.team === team) R.qte = null;
    const p = partnerOf(r);
    if (p.role === 'rest') {
      // partner takes over wherever they are on the track (neutralised)
      p.role = 'active'; p.dist = r.dist + sd(r, p); p.s = mod(p.dist, LAP);
      p.throttle = 1.0; p.sprint = false; p.targetH = LANE.sprint; p.latV = 0;
      team.active = p; team.lastDist = p.dist;
      team.ai.mode = 'bunch'; team.ai.swing = false;
      if (team.isPlayer) log(R, p.name + ' takes over — get down to the bunch', 'info');
    } else {
      team.active = null; team.waitDist = r.dist;
    }
  }

  // ---------- relays / hand slings ----------
  function resolveSling(R, team, quality) {
    const out = team.active, fresh = partnerOf(out), man = R.relayPar && team === R.player && !R.opts.autopilot ? R.relayPar : null;
    fresh.role = 'active'; fresh.latV = 0;
    if (man) fresh.dist = out.dist + sd(out, fresh);          // the fresh rider carries on from where they are, not from the outgoing rider's place
    else { fresh.dist = out.dist; fresh.s = out.s; }
    if (!(team.isPlayer && !R.opts.autopilot)) fresh.h = out.h;   // thrown straight into the outgoing rider's place in the line
    team.lastSling = { q: quality, t: R.time, seen: false };
    if (quality === 'fumble' && !(team.isPlayer && !R.opts.autopilot)) fresh.h = clamp(out.h + 0.11, 0.02, 0.98);   // a fumbled change lands beside the line, not in it
    if (man) fresh.v = slingSpeed(man, quality, out.v, fresh.v);
    else fresh.v = quality === 'perfect' ? out.v + 1.2 : quality === 'good' ? out.v - 0.4 : Math.max(8, out.v - 3.5);
    fresh.throttle = out.throttle; fresh.sprint = false; fresh.charge = 0; fresh.slingT = 0; fresh.wheel = null; fresh.targetH = team.ai.tgtH;
    out.role = 'rest'; out.v *= man ? man.outKeep : 0.85; out.manV = undefined; out.targetH = LANE.relay; out.targetV = REST_V; out.sprint = false;
    team.active = fresh; team.lastDist = man ? Math.min(team.lastDist, fresh.dist) : fresh.dist;   // the fresh rider may already be over the line the outgoing rider had not reached: still count the crossing
    team.relay.called = false; team.relay.state = 'idle';
    team.slings[quality]++;
    team.ai.changeAt = R.time + 20 + R.rng() * 14;
    if (team.isPlayer) log(R, 'Sling ' + quality.toUpperCase() + ': ' + out.name + ' → ' + fresh.name, quality === 'fumble' ? 'warn' : 'good');
    if (quality === 'fumble') {
      for (const o of R.riders) {
        if (o.role !== 'active' || o === fresh) continue;
        const d = sd(o, fresh);
        if (d > 0 && d < 3.5 && Math.abs(o.h - fresh.h) * W < 1.0) { contact(R, o, fresh, 'sling', 0.6); break; }
      }
    }
  }
  function relayUpdate(R, team, dt, input) {
    if (R.tt) return;                             // time trials have their own hand-over: see ttWind
    const a = team.active; if (!a) return;
    const p = partnerOf(a); const rl = team.relay;
    if (p.role !== 'rest') { rl.state = 'idle'; return; }
    const human = team.isPlayer && !R.opts.autopilot;
    if (R.relayPar && human && team === R.player) return manualRelay(R, team, dt, input || {});
    const gap = mod(p.s - a.s, LAP);     // active is `gap` metres behind partner
    if (rl.state === 'idle') {
      p.targetH = LANE.relay; p.targetV = REST_V;
      if (rl.called && gap < 45 && gap > 6) rl.state = 'approach';
    }
    if (rl.state === 'approach' || rl.state === 'qte') {
      p.targetH = clamp(a.h + 0.14, 0.24, 0.92);
      p.targetV = Math.max(a.v - 3, 9);
    }
    if (rl.state === 'approach') {
      if (!rl.called) { rl.state = 'idle'; return; }
      if (gap > LAP / 2) { rl.state = 'idle'; team.slings.missed++; return; }
      const closing = Math.max(0.5, a.v * pathFactor(a.s, a.h) - p.v * pathFactor(p.s, p.h));
      if (human) {
        if (gap <= Math.max(closing * 1.0, 1.5)) {
          rl.state = 'qte'; rl.qteT = 0;
          const win = a.par.slingWin;
          team.qte = { team, t: 0, dur: 1.6, ideal: 1.0, goodHalf: win / 2, perfectHalf: win * a.par.slingPerfect / 2 };
          if (team === R.player) R.qte = team.qte;
        }
      } else if (gap <= 1.0) {
        const roll = R.rng(), sl = a.stats.sling / 100;
        const pf = 0.2 + 0.5 * sl, ff = 0.03 + 0.10 * (1 - sl);
        resolveSling(R, team, roll < ff ? 'fumble' : roll < ff + pf ? 'perfect' : 'good');
      }
    } else if (rl.state === 'qte') {
      const q = team.qte; if (!q) { rl.state = 'idle'; return; } q.t += dt;
      if (R.jointSling && team === R.player) {
        // co-op: both riders time the sling. Both perfect = perfect; any fumble = fumble; otherwise good
        const grade = tp => { const e = Math.abs(tp - q.ideal); return e <= q.perfectHalf ? 'perfect' : e <= q.goodHalf ? 'good' : 'fumble'; };
        const done = quality => { team.qte = null; team.lastQte = { quality, err: ((q.t1 != null ? q.t1 : q.ideal) + (q.t2 != null ? q.t2 : q.ideal)) / 2 - q.ideal, time: R.time, a: q.p1 || 'no press', b: q.p2 || 'no press' }; R.qte = null; R.lastQte = team.lastQte; resolveSling(R, team, quality); };
        if (input && input.slingPress && !q.p1) { q.t1 = input.slingT != null ? input.slingT : q.t; q.p1 = grade(q.t1); }       // the rider racing
        if (input && input.slingPress2 && !q.p2) { q.t2 = input.slingT2 != null ? input.slingT2 : q.t; q.p2 = grade(q.t2); }   // the rider coming in
        if (q.p1 && q.p2) done(q.p1 === 'fumble' || q.p2 === 'fumble' ? 'fumble' : q.p1 === 'perfect' && q.p2 === 'perfect' ? 'perfect' : 'good');
        else if (q.t >= q.dur + (R.qteGrace || 0)) {
          if (q.p1 || q.p2) done('fumble');                    // one of you never pressed
          else { team.qte = null; rl.state = 'idle'; team.slings.missed++; team.lastQte = { quality: 'missed', err: 0, time: R.time }; R.qte = null; R.lastQte = team.lastQte; log(R, 'Missed change — ' + p.name + ' goes round again', 'warn'); }
        }
      } else if (input && input.slingPress) {
        // a press from the other device carries the time its player saw on their own screen
        const tp = input.slingT != null ? input.slingT : q.t, err = Math.abs(tp - q.ideal);
        const quality = err <= q.perfectHalf ? 'perfect' : err <= q.goodHalf ? 'good' : 'fumble';
        team.qte = null; team.lastQte = { quality, err: tp - q.ideal, time: R.time }; if (team === R.player) { R.qte = null; R.lastQte = team.lastQte; }
        resolveSling(R, team, quality);
      } else if (q.t >= q.dur + (R.qteGrace || 0)) {   // a short grace when the press may still be on its way from the other device
        team.qte = null; rl.state = 'idle'; team.slings.missed++; team.lastQte = { quality: 'missed', err: 0, time: R.time }; if (team === R.player) { R.qte = null; R.lastQte = team.lastQte; }
        log(R, 'Missed change — ' + p.name + ' goes round again', 'warn');
      }
    }
  }
  // ---------- the changeover, ridden by both riders (simplified rules, 3 Dec) ----------
  // The resting rider is ridden like any other (speed and position), up to their threshold pace, so resting never costs energy.
  // A sling can be made at any speeds: it starts when the two are lined up and the racing rider is inside the zone, and is then locked in.
  // While locked in, both riders are held to the speed they came in at (or their threshold pace if they were over it).
  // Closely matched speeds = a long pass: a slow, easy timing bar, the fresh rider is already near full speed, and the throw adds little.
  // A big speed difference = a quick pass: a fast bar, a bigger jump from the throw, but the fresh rider still comes out short of full speed.
  const RELAY_DEF = {
    // the sling zone
    boxWid: 1.5,      // m: the resting rider must be no more than this far up the track from the racing rider
    boxMin: 0.3,      // m: and at least this far (not on top of each other)
    passDist: 6.0,    // m: the sling starts when the racing rider is this close behind; the pass is over when that distance is closed
    tMin: 0.5,        // s: shortest pass (big speed difference)
    tMax: 2.5,        // s: longest pass (matched speeds)
    winMul: 1.0,      // timing window, as a multiple of the rider's Hand Sling stat window (which also grows with the length of the pass)
    cooldown: 3.0,    // s: after a sling or a miss before another can start
    // the throw: how much speed it can add to the fresh rider
    throwPerfect: 5.0, throwGood: 3.0, throwFumble: 0.5,   // m/s, at low speed
    fadeFrom: 15.0,   // m/s (54 km/h, the slow end of bunch pace): above this racing speed the throw gets weaker...
    fadeTo: 18.33,    // m/s (66 km/h, attack pace): ...down to
    fadeMin: 0.5,     // this share of its strength
    overPerfect: 0.5, overGood: 0,   // m/s: how far past the racing rider's speed the throw may take the fresh rider
    fumbleLoss: 1.0,  // m/s lost on a fumble
    outKeep: 0.85,    // share of speed the outgoing rider keeps
    // riding the resting rider (top speed is the rider's own threshold pace)
    vMin: 6.0,        // m/s
    vRate: 2.0,       // m/s of target speed per second of full push on the control
    acc: 2.0, dec: 2.5,      // m/s2
    latRate: 1.6,     // m/s up and down the track
    hMin: 0.14,       // lowest line the resting rider may take (share of track width)
    diveMul: 1.0,     // speed gained by dropping down the banking, as a multiple of what the racing rider gets
    climbMul: 1.0,    // speed lost by climbing it
    diveHold: 2.0,    // s: after a dive the speed is held this long before it fades
    coast: 0.6,       // m/s2: how quickly speed above the chosen pace fades after that (easing the control brakes harder)
    // autopilot (one-player practice)
    autoOff: 0.85,    // m above the racing rider's line
    autoV: 10.5       // m/s when dropping in
  };
  function slingSpeed(P, quality, vRacer, vRest) {
    const fade = 1 - (1 - P.fadeMin) * clamp((vRacer - P.fadeFrom) / Math.max(0.1, P.fadeTo - P.fadeFrom), 0, 1);   // harder to throw at speed
    if (quality === 'fumble') return Math.max(5, vRest + P.throwFumble * fade - P.fumbleLoss);
    const S = (quality === 'perfect' ? P.throwPerfect : P.throwGood) * fade, over = quality === 'perfect' ? P.overPerfect : P.overGood;
    return vRest + Math.max(0, Math.min(S, vRacer - vRest + over));
  }
  function manualRelay(R, team, dt, input) {
    const a = team.active, p = partnerOf(a), rl = team.relay, P = R.relayPar;
    let g = mod(p.s - a.s, LAP); if (g > LAP / 2) g -= LAP;               // the resting rider is g metres ahead of the racing rider
    const lat = (p.h - a.h) * W, closing = a.v * pathFactor(a.s, a.h) - p.v * pathFactor(p.s, p.h);
    rl.gap = g; rl.lat = lat; rl.closing = closing; rl.reach = P.passDist; rl.inLine = lat >= P.boxMin && lat <= P.boxWid;
    rl.passT = clamp(P.passDist / Math.max(closing, 0.1), P.tMin, P.tMax);  // how long the pass would take at these speeds
    if (rl.state !== 'qte') {
      rl.state = 'idle'; rl.cd = Math.max(0, (rl.cd || 0) - dt);
      if (rl.cd <= 0 && rl.inLine && g >= -1 && g <= P.passDist) {
        const ideal = rl.passT, win = a.par.slingWin * P.winMul * ideal;   // a longer pass is easier to time
        rl.state = 'qte';                                                  // locked in: drifting apart now does not cancel it
        team.qte = { team, t: 0, dur: ideal * 1.4 + 0.2, ideal, goodHalf: win / 2, perfectHalf: win * a.par.slingPerfect / 2, manual: true,
          capA: Math.min(a.v, a.par.vThr), capP: Math.min(p.v, p.par.vThr) };
        R.qte = team.qte;
      }
      return;
    }
    const q = team.qte; if (!q) { rl.state = 'idle'; return; } q.t += dt;
    // locked in: both hold the speed they came in at (threshold pace at most), no sprinting
    a.sprint = false; a.throttle = Math.min(a.throttle, 1.0); if (a.v > q.capA) a.v = q.capA;
    const grade = tp => { const e = Math.abs(tp - q.ideal); return e <= q.perfectHalf ? 'perfect' : e <= q.goodHalf ? 'good' : 'fumble'; };
    const finish = (quality, err, extra) => {
      const info = Object.assign({ quality, err, time: R.time, vRacer: a.v, vRest: p.v, closing, lat, passT: q.ideal }, extra);
      team.qte = null; R.qte = null; resolveSling(R, team, quality);
      info.vOut = team.active.v; team.lastQte = info; R.lastQte = info; rl.cd = P.cooldown; rl.called = false;
    };
    const missed = () => { team.qte = null; R.qte = null; rl.state = 'idle'; rl.cd = P.cooldown; team.slings.missed++; team.lastQte = { quality: 'missed', err: 0, time: R.time }; R.lastQte = team.lastQte; log(R, 'Missed change', 'warn'); };
    const late = q.t >= q.dur + (R.qteGrace || 0);
    if (R.jointSling) {
      if (input.slingPress && !q.p1) { q.t1 = input.slingT != null ? input.slingT : q.t; q.p1 = grade(q.t1); }       // the rider racing
      if (input.slingPress2 && !q.p2) { q.t2 = input.slingT2 != null ? input.slingT2 : q.t; q.p2 = grade(q.t2); }   // the rider coming in
      const both = (x, y) => x === 'fumble' || y === 'fumble' ? 'fumble' : x === 'perfect' && y === 'perfect' ? 'perfect' : 'good';
      if (q.p1 && q.p2) finish(both(q.p1, q.p2), (q.t1 + q.t2) / 2 - q.ideal, { a: q.p1, b: q.p2 });
      else if (late) { if (q.p1 || q.p2) finish('fumble', 0, { a: q.p1 || 'no press', b: q.p2 || 'no press' }); else missed(); }
    } else if (input.slingPress || input.slingPress2) {
      const tp = input.slingT != null ? input.slingT : input.slingT2 != null ? input.slingT2 : q.t;
      finish(grade(tp), tp - q.ideal);
    } else if (late) missed();
  }
  function restManual(r, dt, R, input) {
    const P = R.relayPar, rl = r.team.relay, a = r.team.active, ri = input.rest, q = r.team.qte;
    const vTop = q ? q.capP : r.par.vThr;                                  // threshold pace at most; while locked in, the speed they came in at
    let h1, braking = false;
    if (ri && !input.restAuto) {                                           // ridden by a player
      r.targetV = clamp((r.manV ? r.targetV : r.v) + (ri.thr || 0) * P.vRate * dt, P.vMin, vTop); r.manV = 1;
      h1 = clamp(r.h + (ri.steer || 0) * P.latRate * dt / W, P.hMin, 0.97); braking = (ri.thr || 0) < 0;
    } else {                                                               // autopilot: waits in the relay lane, drops in when a change is called
      const drop = rl.called && a;
      r.targetH = drop ? clamp(a.h + P.autoOff / W, P.hMin, 0.95) : LANE.relay; r.targetV = Math.min(drop ? P.autoV : REST_V, vTop); r.manV = undefined;
      h1 = r.h + clamp(r.targetH - r.h, -P.latRate * dt / W, P.latRate * dt / W);
    }
    // the banking: dropping down it gives speed (most in the bends), climbing it costs speed
    const dh = h1 - r.h; r.h = h1;
    if (dh < 0) { const v0 = r.v; r.v = Math.sqrt(r.v * r.v + 2 * G * -dh * (isBend(r.s) ? BANK_BEND : BANK_STRAIGHT) * r.par.dive * P.diveMul); if (r.diveT <= 0) r.diveBoost = 0; r.diveBoost += r.v - v0; r.diveT = P.diveHold; }
    else if (dh > 0) r.v = Math.sqrt(Math.max(r.v * r.v - 2 * G * dh * BANK_CLIMB * P.climbMul, P.vMin * P.vMin));
    if (r.diveT > 0) r.diveT -= dt;
    r.v += clamp(r.targetV - r.v, -(braking ? P.dec : r.diveT > 0 ? 0 : P.coast) * dt, P.acc * dt);   // speed from a dive is kept for a while, not braked away
    if (r.v > vTop) r.v = vTop;
    r.s = mod(r.s + r.v * pathFactor(r.s, r.h) * dt, LAP);
    const rec = clamp(1 - (r.v - REST_V) / Math.max(0.5, r.par.vThr - REST_V), 0, 1);   // full recovery at relay-lane pace, none at threshold pace, never a cost
    r.effort = clamp(r.effort - dt / (r.par.drainT * (R.restDrainMul || 1)) * rec, 0, 1);
    if (r.blown && r.effort < 0.5) r.blown = false;
    r.reserve = clamp(r.reserve + dt * 100 / 2400 * rec, 0, r.maxReserve);
    r.draftRed = 0; r.intensity = 0.3; r.pUsed = 0;
  }
  function restKinematics(r, dt, R, input) {
    if (R && R.relayPar && r.team === R.player && !R.opts.autopilot) return restManual(r, dt, R, input || {});
    const dv = r.targetV - r.v;
    r.v += clamp(dv, -1.5 * dt, 2.5 * dt);
    r.h += clamp(r.targetH - r.h, -0.25 * dt, 0.25 * dt);
    r.s = mod(r.s + r.v * pathFactor(r.s, r.h) * dt, LAP);
    r.effort = Math.max(0, r.effort - dt / (r.par.drainT * ((R && R.restDrainMul) || 1)));
    if (r.blown && r.effort < 0.5) r.blown = false;
    r.reserve = Math.min(r.maxReserve, r.reserve + dt * 100 / 2400);
    r.draftRed = 0; r.intensity = 0.3; r.pUsed = 0;
  }

  // ---------- who takes responsibility ----------
  // Leaders and strong teams have most to lose, so they do the pace-making and the chasing.
  // Once an escape has half a lap, the threshold drops and most of the field joins in (panic).
  function updateTactics(R) {
    const st = R.teams.filter(t => !t.out).sort((a, b) => (b.lapGain - a.lapGain) || (b.points - a.points) || (b.strength - a.strength));
    const n = st.length;
    st.forEach((t, i) => { t.ai.resp = 0.6 * (n > 1 ? 1 - i / (n - 1) : 1) + 0.4 * t.strength; });
    const live = R.teams.filter(t => !t.out && t.active);
    // the escape: whoever is furthest clear of the bunch (an AI attack counts as soon as it has a few metres)
    // (a real gap behind them, with most of the field on the other side of it)
    let maxLead = 0, esc = null;
    const ord = live.slice().sort((a, b) => b.active.dist - a.active.dist);
    for (let i = 0; i < Math.floor(ord.length / 2); i++) {
      if (ord[i].active.dist - ord[i + 1].active.dist > 12) {
        const d = ord[0].active.dist - R.median;
        if (d > 15 && d < LAP - 40) { maxLead = d; esc = ord[0]; }
        break;
      }
    }
    R.escapeT = esc ? (R.escapeT || 0) + 1 / 40 : 0;
    R.escapeLead = maxLead; R.escapeTeam = esc;
    // commitment grows with the gap, with time away, and with how dangerous the escaping team is
    const threat = esc ? esc.ai.resp : 0;
    const commit = esc ? clamp(maxLead / (LAP * 0.5), 0, 1) * 0.5 + clamp(R.escapeT / 60, 0, 1) * 0.3 + (threat - 0.5) * 0.4 : 0;
    R.commit = commit;
    R.respThr = esc ? clamp(0.8 - commit * 0.75, 0.12, 0.9) : 0.6;
    R.chasePace = 1.06 + 0.14 * clamp(commit, 0, 1);
    const lvl = !esc ? 0 : commit > 0.6 ? 2 : 1;
    R.nChasers = esc ? live.filter(t => t !== esc && t.ai.resp >= R.respThr).length : 0;
    if (lvl !== R.chaseLevel) {
      if (lvl === 2) log(R, 'Full chase: ' + R.nChasers + ' teams are working to bring team ' + esc.num + ' back', 'warn');
      else if (lvl === 1 && R.chaseLevel === 0) log(R, 'Team ' + esc.num + ' is clear — ' + (R.nChasers ? R.nChasers + ' team' + (R.nChasers > 1 ? 's' : '') + ' react' + (R.nChasers > 1 ? '' : 's') : 'nobody reacts yet'), 'info');
      R.chaseLevel = lvl;
    }
    const human = t => t.isPlayer && !R.opts.autopilot;
    R.bunchOrder = live.filter(t => { const d = t.active.dist - R.median; return d <= 20 && d > -40 && (human(t) || t.ai.mode !== 'attack'); }).sort((a, b) => b.active.dist - a.active.dist);
    R.frontResp = R.bunchOrder.slice(0, 2).some(t => !human(t) && t.ai.resp >= R.respThr);
  }

  // ---------- pace line ----------
  // A group shares the work: the front rider takes a turn, pulls off, slides back beside the
  // line and drops in behind the last working rider. Used by the chase and by an escape group.
  function powerFor(r, v, dragMul) {
    const cond = 0.72 + 0.28 * Math.sqrt(clamp(r.reserve, 0, 100) / 100);
    return KD * dragMul * v ** 3 / (r.par.pThr * cond);
  }
  function lineTactics(g, teams) {
    for (const t of teams) if (!t.ai.pl) t.ai.pl = { state: 'line', t: 0 };
    g.inLine = teams.filter(t => t.active && t.ai.pl.state === 'line').sort((a, b) => b.active.dist - a.active.dist);
    g.dropping = teams.some(t => t.active && t.ai.pl.state === 'drop');
  }
  function chasePace(R, chasers) {
    // the chase sets its own pace: push on while the legs are fresh, back off when the red bars fill up
    const act = chasers.filter(t => t.active);
    const avgEff = act.length ? act.reduce((a, t) => a + t.active.effort, 0) / act.length : 0;
    if (R.lineMargin === undefined) R.lineMargin = 0.4;
    let target = clamp(0.6 + 3.0 * (0.42 - avgEff), -0.6, 2.0);
    // through and off: ask for a real closing speed while the legs are there (more of it the more riders share the work), and ease back only as the red bars near the top
    if (R.opts.throughOff) target = clamp((act.length >= 3 ? 1.2 : act.length === 2 ? 0.8 : 0.5) * (0.75 - avgEff) / 0.2, -0.3, act.length >= 3 ? 1.2 : act.length === 2 ? 0.8 : 0.5);
    if (R.lineGap !== undefined && R.lineGap < 20) target = Math.max(target, 0.5);   // catch in sight: commit and finish it
    R.lineMargin += (target - R.lineMargin) / 40 / 3;
    R.lineAvgEff = avgEff;
  }
  // the speed the chase line is asked to ride: it moves towards the chase's target at no more than 0.3 m/s a second
  function lineRamp(R) {
    const f = R.gChase.inLine[0], v0 = f && f.active ? f.active.v : null;
    if (v0 === null) { R.lineSet = undefined; return; }
    if (R.lineSet === undefined) R.lineSet = v0;
    R.lineSet = clamp(R.chaseV, R.lineSet - 0.02, R.lineSet + (R.opts.ramp || 0.2) / 40);
    // a line is only as fast as the riders in the wheels can hold: the pace stops rising where they would be riding at their threshold (a little over it once the catch is in sight)
    const fol = R.gChase.inLine.slice(1).filter(t => t.active && !t.active.blown);
    if (fol.length) {
      const xm = fol.reduce((s, t) => s + powerFor(t.active, R.lineSet, 1 - Math.max(t.active.draftRed, 0.25)), 0) / fol.length, lim = R.lineGap !== undefined && R.lineGap < 25 ? (R.opts.folLim || 1.0) + 0.1 : (R.opts.folLim || 1.0);
      if (xm > lim) R.lineSet *= Math.cbrt(lim / xm);
    }
    R.lineSet = clamp(R.lineSet, v0 - 0.6, v0 + (R.opts.setUp || 1.5));   // a new rider on the front who is a little slower does not drag the pace down: they are asked to bring it back up
  }
  function paceLine(R, g, team, r, dt, act) {
    const ai = team.ai, pl = ai.pl, lane = LANE.sprint, inLine = g.inLine, n = inLine.length, P = R.linePar;
    r.gapWant = 0.25; r.sprint = false;
    if (pl.state === 'drop') {
      pl.t += dt; ai.role = 'off turn';
      const last = inLine[n - 1];
      if (!last || pl.t > 15) { pl.state = 'line'; pl.t = 0; pl.merge = false; r.targetH = lane; r.throttle = 1.0; return; }
      const lineV = Math.max(inLine[0].active.v, g.floorV || 0);        // never let a slow handover drag the reference down
      const posErr = sd(r, last.active) - (BIKE_LEN + P.slot / 2);       // > 0: I have dropped past the slot
      const clear = (r.h - lane) * W >= 0.56;                             // off the racing line before easing, or the line runs into me
      const vDes = clear || pl.merge ? clamp(lineV + P.gain * posErr, lineV - (g.fastSlide ? (R.opts.slide || 1.0) : P.slide), lineV + 0.8) : Math.max(lineV, r.v) + 0.4;   // keep the pace on until clear of the line
      r.throttle = clamp(powerFor(r, vDes, 1 - r.draftRed) + 0.7 * (vDes - r.v), clear || pl.merge ? 0.25 : Math.max(1.0, pl.pullThr || 1.0), 1.3);
      if (posErr > P.kick && r.v < lineV - 0.3 && !r.blown) r.sprint = true;   // a short kick to get back on the last wheel
      if (!pl.merge && Math.abs(posErr) < 0.7 && slotFree(act, r, lane, 1.95, 1.95)) pl.merge = true;
      if (pl.merge && posErr < -1.2) pl.merge = false;
      r.targetH = pl.merge ? lane : lane + P.offset;
      if (pl.merge && Math.abs(r.h - lane) * W < 0.12) { pl.state = 'line'; pl.t = 0; pl.merge = false; }
      return;
    }
    r.targetH = lane;
    if (inLine[0] === team) {
      ai.role = 'PULLING'; pl.t += dt; ai.work = (ai.work || 0) + dt;
      if (g.pull(team, r, n, pl)) { pl.state = 'drop'; pl.t = 0; }
    } else {
      ai.role = 'in line'; pl.t = 0;
      const L = r.nb.lead;                                               // sit on the wheel; close a gap firmly
      if ((g.smooth || g.fastSlide) && L) {                                               // close a gap in proportion to its size; only sprint for a wheel that is really going
        const vDes = L.v + clamp(0.6 * (r.nb.leadGap - 0.4 - roomFor(R, r, L)), -0.4, 1.6);
        r.throttle = clamp(powerFor(r, vDes, 1 - r.draftRed) + 0.7 * (vDes - r.v), 0.3, 1.3);
        if (r.nb.leadGap > 4 && r.v < L.v + 0.3 && !r.blown && r.effort < 0.7) r.sprint = true;
      } else {
      r.throttle = L && r.nb.leadGap < 0.7 ? 1.0 : L && r.nb.leadGap < 3.0 ? 1.15 : 1.3;
      if ((!L || r.nb.leadGap > 1.5) && L !== null && r.v < L.v + 0.3 && !r.blown && r.effort < 0.7) r.sprint = true;
      }
    }
  }
  // turn on the front of the chase: hold the line's speed and ease it towards the target
  function chasePull(R) {
    return (team, r, n, pl) => {
      const P = R.linePar, TO = R.opts.throughOff, cap = n > 1 ? P.cap : TO ? (r.effort < 0.6 ? 1.3 : 1.05) : (r.effort < 0.5 ? 1.15 : 1.0);
      const dm = (1 - r.draftRed) * (r.draftRed < 0.02 ? r.par.ttDrag : 1);
      // through and off: the more riders share the work, the shorter and harder the turns. The line winds up to its speed smoothly (R.lineSet), so nobody is blown off a wheel
      const vTarget = clamp(TO && R.lineSet !== undefined ? R.lineSet : R.chaseV, r.v - 0.15, r.v + 0.5);
      r.throttle = clamp(powerFor(r, Math.max(vTarget, pl.t < 3 ? r.v : 0), dm) + 0.9 * (vTarget - r.v), 0.6, cap); pl.pullThr = r.throttle;
      if (TO) { if (n >= 3 && r.throttle >= cap - 0.01 && r.v < vTarget - 0.12 && r.effort < (R.opts.ovTo || 0.55) && !r.blown) r.sprint = true; }   // with enough riders behind to take over, a turn can go over the top
      else if (P.pullKick && r.v < R.chaseV - P.pullKick && r.effort < 0.45 && !r.blown) r.sprint = true;   // the bunch was rolling along: get up to chasing speed with a kick
      return n > 1 && (pl.t >= P.turn || (r.effort >= (TO ? (R.opts.turnEnd || 0.65) : P.maxEffort) && pl.t > 2));
    };
  }
  // turn on the front of an escape: a committed rider pulls at escape pace, a tempo rider gives a shorter, softer turn
  function escapePull(R) {
    return (team, r, n, pl) => {
      const P = R.linePar, full = team.ai.commitNow === 'full';
      if (R.opts.rota && R.gEsc.pair) {
        // one computer rider and a person: its own turns are the effort it rides alone today (flat out; in bursts where there is nobody to change with),
        // and it swings off after a turn for a partner who is taking theirs
        const ai = team.ai; let thr = 1.3;
        if (R.solo) { if (r.effort > 0.82) ai.easing = true; else if (r.effort < 0.5) ai.easing = false; if (ai.easing) thr = 1.0; }
        if (R.gEsc.thru) thr = Math.min(thr, 1.0);
        r.throttle = thr; pl.pullThr = thr;
        return n > 1 && pl.t > 2 && (r.effort >= P.escTurnEnd || pl.t >= P.escTurn);
      }
      let cap = full ? P.escThr : Math.min(1.08, P.escThr);
      if (R.opts.rota && R.gEsc.thru) cap = Math.min(cap, 1.0);
      if (R.conceded) cap = Math.min(cap, P.homeThr || 1.0);
      // the move rides a pace its workers can hold: flat out to open the gap, then whatever keeps the red bars turning over
      const dm = (1 - r.draftRed) * (r.draftRed < 0.02 ? r.par.ttDrag : 1);
      const vTarget = clamp(R.escLineV, r.v - 0.15, r.v + 0.5);
      const thr = (R.moveT === undefined ? R.time : R.moveT) < P.escOpen ? cap : clamp(powerFor(r, Math.max(vTarget, pl.t < 3 ? r.v : 0), dm) + 0.9 * (vTarget - r.v), 0.6, cap);
      r.throttle = thr; pl.pullThr = thr;
      // a committed rider with company can afford to go over the top on the front: a short full-gas turn, then into the wheels
      if (full && n > 1 && P.escKick && !R.conceded && !r.blown && pl.t < P.escKick && r.effort < P.escKickTo) r.sprint = true;
      return n > 1 && (pl.t >= (full ? P.escTurn : 8) || (r.effort >= (full ? P.escTurnEnd : 0.45) && pl.t > 2));
    };
  }

  // ---------- moves in the race ----------
  // Would team m taking a lap hurt team t? Yes if they are level on laps, or if the lap would lift m past t.
  // standings as the riders see them: the six-day table in team events, the race's own table in single-rider events
  const Lp = (R, t) => R.solo ? t.lapGain - t.start.laps : t.lapGain, Pp = (R, t) => R.solo ? t.points - t.start.points : t.points;
  function threatens(m, t, R) {
    if (R.event === 'scratch') return true;                                      // anyone up the road can win it
    if (R.event === 'points') return Pp(R, m) + LAP_PTS > Pp(R, t) - 5;          // a lap is worth 20: would it put them past you, or out of reach?
    return (R.opts.oldThreat ? Lp(R, m) === Lp(R, t) : Lp(R, m) >= Lp(R, t)) || (Lp(R, m) === Lp(R, t) - 1 && Pp(R, m) + LAP_PTS > Pp(R, t));   // level with you or ahead of you on laps, or a lap behind and about to pass you
  }
  function standOf(R, t) { if (t === R.stLeader) return 'leader'; const d = R.stTop - Lp(R, t); return d <= 0 ? 'lead' : d === 1 ? 'down1' : 'down2'; }
  // pacing the tank: how much a rider wants in hand before spending on a move, falling as the race runs out
  const need = R => 15 + 40 * clamp((R.laps - R.lapsDone) / Math.max(1, R.laps), 0, 1);
  const going = t => t.ai.mode === 'attack' || t.ai.mode === 'follow' || t.ai.mode === 'move';
  // Why get on a move: (a) it holds a rival who would lap you, (b) it looks strong enough to win the chase, (c) you live off sprint points and they are riding away
  function joinScore(R, B, movers) {
    const a = movers.some(m => threatens(m, B, R)) ? (B === R.stLeader ? 0.8 : 0.5) : 0;
    const str = movers.reduce((x, m) => x + m.strength, 0) / movers.length;
    const b = (movers.length >= 2 ? 0.2 : 0) + (str > 0.55 ? 0.25 : 0);
    const c = R.stTop - Lp(R, B) >= 2 && movers.length >= 3 && R.toSprint < 6 * LAP ? 0.5 : 0;
    return { p: Math.min(0.9, a + b + c), why: [a ? 'cover' : '', b ? 'strong move' : '', c ? 'sprint points' : ''].filter(Boolean).join(' + ') };
  }
  function recruit(R) {
    const movers = R.teams.filter(t => !t.out && t.active && going(t));
    if (!movers.length) return;
    const tail = Math.min(...movers.map(t => t.active.dist));
    for (const B of R.teams) {
      if (B.out || !B.active || (B.isPlayer && !R.opts.autopilot) || B.ai.mode !== 'bunch' || B.ai.satUp || B.ai.swing) continue;
      const r = B.active, back = tail - r.dist;
      if (back <= 0 || back > 8 || r.effort > 0.5 || r.reserve < (R.opts.tank ? 0.8 * need(R) : 45)) continue;
      const js = joinScore(R, B, movers);
      if (R.rng() < js.p) { B.ai.mode = 'follow'; B.ai.followT = 0; B.ai.joinWhy = js.why; B.ai.chasing = false; B.ai.pl = null; }
    }
  }
  function sitOn(R, g, r) {
    const last = g.inLine[g.inLine.length - 1];
    if (g.inLine.length > 1 && g.dropping && last && r.nb.lead === last.active) r.gapWant = BIKE_LEN + R.linePar.slot;
    r.targetH = LANE.sprint;
    return r.nb.lead && r.nb.leadGap < r.gapWant + 0.8;
  }
  function endMove(R, how) {
    const mv = R.move; if (!mv) return;
    const laps = R.teams.filter(t => mv.lap0[t.num] !== undefined && t.lapGain > mv.lap0[t.num]).map(t => t.num);
    const entry = { t0: mv.t0, dur: R.time - mv.t0, teams: Object.keys(mv.lap0).map(Number), decisions: mv.decisions, laps, result: mv.conceded ? 'conceded' : laps.length ? 'lap' : mv.gaveUp ? 'sat up' : 'caught', conceded: mv.conceded ? mv.conceded.t - mv.t0 : null, maxLead: mv.maxLead, maxChasers: mv.maxChasers, why: mv.why, counter: mv.counter || null };
    R.moveLog.push(entry);
    if (mv.conceded) {}
    else if (laps.length) log(R, 'The move is home: team' + (laps.length > 1 ? 's ' : ' ') + laps.join(', ') + ' gain a lap', 'info');
    else { log(R, 'The move is over — ' + (mv.gaveUp ? 'it sat up' : 'caught'), 'info'); if (!mv.gaveUp) { const ts = R.teams.filter(t => mv.lap0[t.num] !== undefined); headline(R, 'end', names(R, ts) + ' ' + have(R, ts) + ' been caught by the bunch'); } }
    // the moment a move is settled is the moment to counter: the riders who did the work are in the red
    if (R.opts.counters) {
      const inMove = R.teams.filter(t => mv.lap0[t.num] !== undefined);
      const worked = R.teams.filter(t => mv.lap0[t.num] !== undefined || (t.ai.work || 0) - (mv.work0[t.num] || 0) > 4);
      if (mv.conceded && R.opts.sc2) entry._cw = { worked, inMove };   // held back until the rider is 60% of the way round
      else R.counter = { at: R.time, until: R.time + 10, kind: mv.conceded ? 'concession' : 'catch', worked, inMove };
    }
    R.move = null; R.moveT = undefined; R.conceded = null;
    return entry;
  }
  // a move stuck part-way round draws out the aggressive riders with most in hand
  function bridgeOut(R, live) {
    if (R.toSprint <= 2 * LAP || R.laps - R.lapsDone <= 6) return;
    for (const t of live) {
      if ((t.isPlayer && !R.opts.autopilot) || t.ai.mode !== 'bunch' || t.ai.swing || t.ai.satUp || t.ai.aggr < 1.17) continue;
      const r = t.active;
      if (r.effort < 0.3 && r.reserve > R.avgReserve + 8 && R.rng() < 0.03 / 40) {
        t.ai.mode = 'attack'; t.ai.attackT = 0; t.ai.attackLapGain = t.lapGain; t.ai.bestLead = undefined; t.ai.bestT = 0; t.ai.chasing = false; t.ai.pl = null; R.bridges++;
        log(R, 'BRIDGE: team ' + t.num + ' (' + r.name + ') goes after the move that is stuck out front', 'info');
        headline(R, 'attack', who(R, t) + ' has gone after the riders out front');
      }
    }
  }
  function moveTactics(R) {
    const P = R.linePar, human = t => t.isPlayer && !R.opts.autopilot;
    const st = R.teams.filter(t => !t.out).sort((a, b) => (Lp(R, b) - Lp(R, a)) || (Pp(R, b) - Pp(R, a)) || (b.strength - a.strength));
    const n = st.length;
    st.forEach((t, i) => { t.ai.resp = 0.6 * (n > 1 ? 1 - i / (n - 1) : 1) + 0.4 * t.strength; });
    R.stTop = Lp(R, st[0]);
    if (R.opts.posture) {
      // a team's stance comes from where it stands: only a team a clear lap up rides defensively; strong teams and teams with a lap to get back go on the attack; the rest watch
      R.stLeader = n > 1 && Lp(R, st[0]) > Lp(R, st[1]) ? st[0] : null;
      for (const t of st) {
        const down = R.stTop - Lp(R, t), s = t.strength;
        if (t === R.stLeader) { t.ai.posture = 'defend'; t.ai.attMul = 0.2; }
        else if (s >= 0.6 || (down >= 1 && s >= 0.35)) { t.ai.posture = 'attack'; t.ai.attMul = 1 + 1.5 * s + (down >= 1 ? 0.5 : 0); }
        else if (down >= 2) { t.ai.posture = 'points'; t.ai.attMul = 0.3; }      // too far back and not strong enough: live off the sprints
        else { t.ai.posture = 'watch'; t.ai.attMul = 0.6; }
      }
    } else R.stLeader = n > 1 && (Lp(R, st[0]) > Lp(R, st[1]) || Pp(R, st[0]) > Pp(R, st[1])) ? st[0] : null;
    const live = R.teams.filter(t => !t.out && t.active);
    const ord = live.slice().sort((a, b) => b.active.dist - a.active.dist);
    // the move: riders who meant to go, clear of the bunch by a real gap
    let members = [];
    const est = !!R.move;
    {
      // find the front of the bunch by walking forward from the middle of the field until there is a real gap
      let k = Math.floor(ord.length / 2);
      while (k > 0 && ord[k - 1].active.dist - ord[k].active.dist <= (est ? 6 : 8)) k--;
      // a chase rides as hard as the gap needs: if it has ridden off the front of the field, the gap that matters is still the one from the move to the chase
      if (R.opts.untether && est) while (k > 0 && (ord[k - 1].ai.chasing || (ord[k].ai.chasing && ord[k - 1].active.dist - ord[k].active.dist <= 6))) k--;
      R.bunchFront = ord[k].active.dist;
      // A person only has to be ahead of the front of the bunch to count as clear (a computer rider has to mean to go). In a strung-out bunch the gap that marks the front
      // is often in the middle of it, so a person sitting in the front half was called clear, the riders around them began a chase, and that chase was then counted as the
      // front of the bunch, which ended the move a step later: over and over. So a person is not clear while a bunch rider (not going, not riding home a conceded lap) is
      // within 15 m of them along the track, ahead or behind (opts.clearGap: beyond the draft, so a gap that opens and closes sets nothing off); once the move is
      // established, 5 m, which is when they are caught. opts.oldFront: as it was before 17 Dec.
      // Not every computer rider who is not "going" is in the bunch: one that was in a move and has stopped working (out of tank, say) is still up the road, and so is one
      // that has ridden off the front in a sprint. A person beside such a rider, half a lap clear, was being called caught (found by Chris, 17 Dec). So a rider does not
      // count here if it was in a move and is not yet back in the main bunch (offFront), or if it is more than 30 m ahead of the front of the main bunch. opts.noOffFront: off.
      const onBunch = t => !R.opts.oldFront && live.some(x => x !== t && !human(x) && !going(x) && !x.ai.home && !(!R.opts.noOffFront && (x.ai.offFront || (R.mainFront !== undefined && x.active.dist - R.mainFront > 30))) && Math.abs(x.active.dist - t.active.dist) <= (est ? 5 : (R.opts.clearGap || 15)));
      members = ord.slice(0, k).filter(t => !t.ai.home && (human(t) ? !onBunch(t) : going(t)) && t.active.dist - R.bunchFront > (est ? 5 : 8) && (est || t.active.dist - R.median < LAP - 40));
    }
    for (let i = 1; i < members.length; i++) if (members[i - 1].active.dist - members[i].active.dist > (est ? 15 : 12)) { members = members.slice(0, i); break; }   // out of draft range: not in this move until they close the gap
    if (R.move && R.move.gaveUp) members = members.filter(human);
    for (const t of live) if (!human(t)) { if (members.includes(t)) t.ai.offFront = true; else if (t.ai.offFront && R.mainIds && R.mainIds.has(t.num) && t.active.dist - R.median <= 20) t.ai.offFront = false; }
    // riders whose lap was conceded: they ride round to the back of the bunch
    for (const t of live) {
      if (!t.ai.home) continue;
      const got = t.lapGain > t.ai.homeLap0;
      if (got || t.active.dist - R.bunchFront < 3) {
        if (got) { t.ai.homeEntry.laps.push(t.num); t.ai.homeEntry.result = 'lap'; t.ai.homeEntry.dur = R.time - t.ai.homeEntry.t0; }
        t.ai.home = false; if (!human(t)) { t.ai.mode = 'bunch'; t.ai.pl = null; }
      }
    }
    // a conceded lap: nothing new goes until the rider is 60% round; if the gap falls back under 45 m the lap is live again; a later move that reaches the rider takes them along
    let hold = false;
    if (R.opts.sc2) for (const t of live) {
      if (!t.ai.home) continue;
      const ld = t.active.dist - R.bunchFront, e = t.ai.homeEntry;
      if (ld < 0.6 * LAP) hold = true;
      else if (e._cw && !e._opened) { e._opened = true; R.counter = { at: R.time, until: R.time + 10, kind: 'concession', worked: e._cw.worked, inMove: e._cw.inMove }; }
      if (human(t)) continue;
      const again = (m, why) => { t.ai.home = false; t.ai.pl = null; t.ai.mode = 'attack'; t.ai.attackT = 10; t.ai.attackLapGain = t.lapGain; t.ai.bestLead = undefined; t.ai.bestT = 10; e.result = why; R[m]++; };
      if (ld < 45) { again('reopened', 'reopened'); log(R, 'The bunch is closing on team ' + t.num + ' again: the lap is back in play', 'warn'); headline(R, 'chase', 'The bunch is closing on ' + who(R, t) + ' again — the lap is back in play'); }
      else if (ld < 0.85 * LAP && members.some(m => Math.abs(m.active.dist - t.active.dist) < 8)) again('homeJoined', 'joined by a later move');
    }
    R.homeHold = hold;
    if (R.opts.sc3) {
      const hs = live.filter(t => t.ai.home);
      if (!hs.length) R.homeHist = [];
      else {
        const ld = Math.min(...hs.map(t => t.active.dist - R.bunchFront));
        if (!R.homeHist.length || R.time - R.homeHist[R.homeHist.length - 1].t >= 1) R.homeHist.push({ t: R.time, ld });
        const h30 = R.homeHist.length > 30 ? R.homeHist[R.homeHist.length - 31].ld : null;
        if (h30 !== null && ld >= 0.4 * LAP && ld <= 0.6 * LAP && Math.abs(ld - h30) < 10 && !members.length) bridgeOut(R, live);
      }
    }
    for (const t of live) if (t.ai.home && !t.ai.nearSaid && (R.mainTail || 0) + LAP - t.active.dist < 30) { t.ai.nearSaid = true; headline(R, 'lap', who(R, t) + ' ' + have(R, [t]) + ' nearly taken the lap'); }
    R.gHome.all = live.filter(t => t.ai.home && !human(t));
    lineTactics(R.gHome, R.gHome.all.length > 1 ? R.gHome.all : []);
    R.softPedal = live.some(t => t.ai.home);
    R.avgReserve = live.reduce((a, t) => a + t.active.reserve, 0) / live.length;
    { const bo = R.bunchOrder.filter(t => t.active); R.bunchV = bo.length ? bo.reduce((a, t) => a + t.active.v, 0) / bo.length : 0; }   // a rider in this list may have just gone down
    for (const t of live) if (!human(t) && t.ai.mode === 'move' && !members.includes(t)) {
      t.ai.pl = null; t.ai.swing = false;
      if (members.length && t.active.dist > R.bunchFront + 8 && !(R.move && R.move.gaveUp)) { t.ai.mode = 'attack'; t.ai.attackT = 10; t.ai.attackLapGain = t.lapGain; t.ai.bestLead = undefined; t.ai.bestT = 10; }   // somebody else is now the head of affairs: keep riding
      else t.ai.mode = 'bunch';
    }
    R.bunchOrder = live.filter(t => { const d = t.active.dist - R.median; return d <= 20 && d > -40 && !members.includes(t) && !t.ai.home && (human(t) || !going(t)); }).sort((a, b) => b.active.dist - a.active.dist);
    R.bunchTail = R.bunchOrder.length ? R.bunchOrder[R.bunchOrder.length - 1].active.dist : R.median;
    if (!members.length) {
      if (R.move) endMove(R);
      for (const t of live) if (t.ai.chasing) { if (t.ai.pl && t.ai.pl.state === 'drop') t.ai.swing = true; t.ai.chasing = false; t.ai.pl = null; }
      R.gEsc.all = []; R.gEsc.inLine = []; R.gEsc.dropping = false; R.gChase.inLine = []; R.gChase.dropping = false;
      if (R.opts.rota) riddenClear(R);
      R.chaseLevel = 0; R.nChasers = 0; R.frontResp = false; R.escapeTeam = null; R.escapeLead = 0; R.escapeT = 0; R.commit = 0; R.respThr = 0.6; R.fastChase = false;
      return;
    }
    if (!R.move) {
      R.move = { t0: R.time, hist: [], conceded: null, gaveUp: null, lap0: {}, key: '', maxLead: 0, maxChasers: 0, decisions: {}, why: {}, work0: {}, counter: R.pendingCounter || null };
      R.pendingCounter = null; for (const t of R.teams) R.move.work0[t.num] = t.ai.work || 0;
      R.escLineV = undefined; R.lineMargin = undefined; R.escV = 0;
      log(R, 'A move is clear: team' + (members.length > 1 ? 's ' : ' ') + members.map(t => t.num).join(', '), 'info');
      if (members.length > 1) headline(R, 'attack', names(R, members) + ' are clear together and going for a lap');
      else if (human(members[0])) headline(R, 'attack', 'You are clear of the bunch');
    }
    const mv = R.move; R.moveT = R.time - mv.t0;
    for (const t of members) {
      if (mv.lap0[t.num] === undefined) { mv.lap0[t.num] = t.lapGain; if (t.ai.joinWhy && t.ai.mode === 'follow') mv.why[t.num] = t.ai.joinWhy; }
      if (!human(t) && t.ai.mode !== 'move') { t.ai.mode = 'move'; t.ai.pl = null; t.ai.tired = 0; t.ai.chasing = false; t.ai.swing = false; }
    }
    // each rider decides from the standings whether to commit, give tempo turns or sit on; decided again whenever the make-up of the move changes
    const key = members.map(t => t.num).sort().join(',');
    if (key !== mv.key) {
      if (mv.key) { const nw = members.filter(t => !mv.key.split(',').includes(String(t.num)) && !mv.seen[t.num]); if (nw.length) headline(R, 'attack', names(R, nw) + ' ' + have(R, nw) + ' got across to the move'); }
      mv.seen = mv.seen || {}; for (const t of members) mv.seen[t.num] = true;
      mv.key = key;
      for (const t of members) t.ai.stand = standOf(R, t);
      for (const t of members) { t.ai.labCommit = moveCommitment(t.ai.stand, members.filter(x => x !== t).map(x => x.ai.stand)); mv.decisions[t.num] = t.ai.stand + ':' + t.ai.labCommit; }
    }
    const aiM = members.filter(t => !human(t));
    for (const t of aiM) {
      const r = t.active;
      if (r.effort > P.tiredOut || r.reserve < 35) t.ai.tired = 2; else if (r.effort < 0.4) t.ai.tired = 0; else if (r.effort > P.tiredTempo && t.ai.tired === 0) t.ai.tired = 1;
      const was = t.ai.commitNow;
      t.ai.commitNow = t.ai.tired === 2 ? 'passenger' : t.ai.tired === 1 && t.ai.labCommit === 'full' ? 'tempo' : t.ai.labCommit;
      if (t.ai.commitNow === 'passenger' && was && was !== 'passenger' && t.ai.pl && t.ai.pl.state !== 'drop') { t.ai.pl.state = 'drop'; t.ai.pl.t = 0; t.ai.pl.merge = false; }
    }
    R.gEsc.all = aiM;
    if (R.opts.rota) {
      // the player in the rotation: a ridden member who rides in the line is in it, in the order of the road. With one computer rider the two are a pair
      // that swaps turns for as long as the person takes theirs; a person who is sitting on leaves the computer riders exactly as they are today
      const one = aiM.length === 1, wkM = one ? aiM : aiM.filter(t => t.ai.commitNow !== 'passenger'), hm = members.filter(human);
      for (const t of live) if (human(t) && !members.includes(t) && t.ai.pl && t.ai.pl.ridden && !t.ai.rch) t.ai.pl = null;
      for (const t of hm) { t.ai.rch = null; t.ai.rq0 = null; riddenLine(R, t, aiM, wkM, R.escLineV === undefined ? null : R.gEsc.pair ? R.escLineV : wkM.length && R.moveT >= P.escOpen ? R.escLineV : null); }
      const hin = hm.filter(inRota);
      // a computer passenger does not sit in front of a person who is taking turns: it drops to the back, as it does behind the computer riders of the line
      if (!one) for (const t of aiM) if (t.ai.commitNow === 'passenger' && !(t.ai.pl && t.ai.pl.state === 'drop') && hin.some(h => h.ai.pl.on && t.active.dist > h.active.dist && t.active.dist - h.active.dist < BIKE_LEN + 3)) t.ai.pl = { state: 'drop', t: 0, merge: false };
      const grp = aiM.concat(hin);
      R.gEsc.grp = grp; R.gEsc.pair = one && hin.length > 0;
      R.gEsc.hw = hm.filter(t => inRota(t) && t.ai.pl.led !== undefined && R.time - t.ai.pl.led < 60);   // a person who has led in the last minute is one of the riders whose legs set the pace
      lineTactics(R.gEsc, grp.length > 1 ? wkM.concat(hin) : []);
      // a person who pulls out and rides up beside the others is let through: whoever leads eases to threshold until they are past, for 6 s at most (and not again for 10 s)
      { const fr = aiM.length ? aiM.reduce((a, t) => t.active.dist > a.active.dist ? t : a) : null, tl = aiM.length ? Math.min(...aiM.map(t => t.active.dist)) : 0;
        const up = fr && hm.some(h => { const r = h.active; return !h.ai.pl.on && h.ai.pl.near && r.dist > tl - 1 && r.dist < fr.active.dist + BIKE_LEN + 0.6 && r.v > fr.active.v + 0.2; });
        const g = R.gEsc;
        if (!up) { if (g.thru) g.thruEnd = R.time; g.thru = false; g.thru0 = null; }
        else if (g.thru0 == null) { if (g.thruEnd === undefined || R.time - g.thruEnd > 10) { g.thru0 = R.time; g.thru = true; } }
        else if (R.time - g.thru0 > 6) { if (g.thru) g.thruEnd = R.time; g.thru = false; } }
    } else
    lineTactics(R.gEsc, aiM.length > 1 ? aiM.filter(t => t.ai.commitNow !== 'passenger') : []);
    {
      const wk = R.gEsc.inLine.length ? (R.opts.rota ? aiM.filter(t => t.ai.commitNow !== 'passenger').concat(R.gEsc.hw) : aiM.filter(t => t.ai.commitNow !== 'passenger')) : [];
      if (R.escLineV === undefined) R.escLineV = 19;
      if (R.opts.rota && R.gEsc.pair) { const a = aiM[0]; if (R.gEsc.inLine[0] === a) R.escLineV += (a.active.v - R.escLineV) * 0.05; R.gEsc.floorV = R.escLineV - 1.0; }   // a pair: the pace is what the computer rider rides on its own turns
      else if (wk.length && R.gEsc.inLine[0]) {
        const avg = wk.reduce((a, t) => a + t.active.effort, 0) / wk.length;
        const vLine = Math.max(...R.gEsc.inLine.map(t => t.active.v));
        if (R.moveT >= P.escOpen) R.escLineV += 0.5 * (P.escEff - avg) / 40; else R.escLineV = vLine;
        R.escLineV = clamp(R.escLineV, 15.5, Math.min(19.6, vLine + 1.0));
        R.gEsc.floorV = R.escLineV - 1.0;
      }
    }
    const md = members.map(t => t.active.dist), meanE = md.reduce((a, b) => a + b, 0) / md.length;
    const lead = (md.length > 1 ? meanE + (md.length - 1) * 1.15 : md[0]) - R.bunchFront;   // every gap is measured to the front of the bunch
    mv.maxLead = Math.max(mv.maxLead, lead);
    // the chase: only teams the move actually threatens, and of those the ones high enough up to feel it is their job;
    // the longer it stays away and the bigger the gap, the further down the standings that feeling spreads
    const between = live.filter(t => !members.includes(t) && !human(t) && going(t) && t.active.dist > R.bunchFront + 8);
    const danger = members.concat(between);
    if (R.opts.sc3 && !mv.gaveUp) {
      const h30 = mv.hist.length > 30 ? mv.hist[mv.hist.length - 31].lead : null;
      R.stuck = h30 !== null && lead >= 0.4 * LAP && lead <= 0.6 * LAP && Math.abs(lead - h30) < 10;
      if (R.stuck) bridgeOut(R, live);
    }
    const threat = Math.max(...members.map(m => m.ai.resp));
    // how seriously the bunch takes a move depends on who is in it, by the standings as they are now: a team at the top (or level on laps with the top) is chased at once, a team at the bottom is given rope
    const topIn = members.some(m => Lp(R, m) >= R.stTop);
    const commit = clamp(lead / (LAP * 0.5), 0, 1) * 0.5 + clamp(R.moveT / 60, 0, 1) * 0.3 + (R.opts.topTeam ? (threat - 0.5) * 0.8 + (topIn && threat > 0.5 ? 0.1 : 0) : (threat - 0.5) * 0.4);
    R.commit = commit; R.respThr = clamp(0.8 - commit * 0.75, 0.12, 0.9); R.chasePace = 1.06 + 0.14 * clamp(commit, 0, 1);
    const over = mv.conceded || mv.gaveUp;
    for (const t of live) {
      if (human(t) || members.includes(t)) { t.ai.chasing = false; continue; }
      const can = !over && t.ai.mode === 'bunch' && (R.bunchOrder.includes(t) || (R.opts.untether && (t.ai.chasing ? t.active.dist - R.median > 0 : t.active.dist - R.median > 20 && t.active.dist <= R.bunchFront + 1))) && danger.some(m => threatens(m, t, R));
      if (t.active.effort > 0.75) t.ai.chTired = true; else if (t.active.effort < 0.45) t.ai.chTired = false;   // cooked: sit in the wheels until the legs come back
      const now = can && !t.ai.chTired && (t.ai.chasing ? t.active.reserve > 30 : !t.ai.satUp && !t.ai.swing && t.ai.resp >= R.respThr && t.active.reserve > (R.opts.tank ? Math.max(25, 0.6 * need(R)) : 40));
      if (t.ai.chasing && !now) { if (t.ai.pl && t.ai.pl.state === 'drop') t.ai.swing = true; t.ai.pl = null; }
      if (!t.ai.chasing && now) t.ai.pl = null;
      t.ai.chasing = now;
    }
    const chasers = live.filter(t => t.ai.chasing);
    mv.maxChasers = Math.max(mv.maxChasers, chasers.length);
    let chLine = chasers;
    if (R.opts.rota) {
      // a person who goes to the front of an organised chase and rides at its pace for a moment is a chaser in the line, and stays one while they keep taking part
      for (const t of live) {
        if (!human(t) || members.includes(t)) continue;
        if (over || !chasers.length || t.ai.home) { t.ai.pl = null; t.ai.rch = null; t.ai.rq0 = null; continue; }
        riddenLine(R, t, chasers, chasers, R.lineSet === undefined ? null : R.lineSet);
        const pl = t.ai.pl;
        if (!t.ai.rch) {
          // not a chaser yet: their record is renewed every step (above), so the 1.5 s at the head of the chase at its pace is counted here
          if (pl.head && pl.slow0 === null) { if (t.ai.rq0 == null) t.ai.rq0 = R.time; } else t.ai.rq0 = null;
          if (t.ai.rq0 != null && R.time - t.ai.rq0 > 1.5) { t.ai.rch = { t0: R.time, out0: null }; t.ai.rq0 = null; pl.miss = 0; } else { pl.state = 'out'; pl.miss = 0; }
        }
        else if (pl.pass && pl.passSlow) { t.ai.rch = null; pl.state = 'out'; }                                        // soft-pedalling on the front: no longer chasing
        else if (pl.state === 'out' && !pl.pass) { if (t.ai.rch.out0 === null) t.ai.rch.out0 = R.time; else if (R.time - t.ai.rch.out0 > 5) t.ai.rch = null; }
        else t.ai.rch.out0 = null;
      }
      chLine = chasers.concat(live.filter(t => human(t) && t.ai.rch && inRota(t)));
    }
    lineTactics(R.gChase, chLine); R.gChase.fastSlide = !!R.opts.throughOff; R.lineGap = lead; chasePace(R, chasers);
    const ev = members.reduce((a, t) => a + t.active.v, 0) / members.length;
    R.escV = R.escV ? R.escV + (ev - R.escV) * 0.02 : ev;
    R.chaseV = R.escV + R.lineMargin; R.gChase.floorV = R.chaseV - 1.0; R.lineIn = R.gChase.inLine; lineRamp(R);
    const lvl = chasers.length ? (commit > 0.6 ? 2 : 1) : 0;
    if (lvl > 0 && !mv.chaseSaid && (mv.chaseSaid = true)) headline(R, 'chase', (chasers.length > 1 ? 'Teams ' + chasers.map(t => t.num).slice(0, -1).join(', ') + ' and ' + chasers[chasers.length - 1].num + ' are' : 'Team ' + chasers[0].num + ' is') + ' leading the chase');
    if (lvl !== R.chaseLevel && lvl > 0 && R.chaseLevel === 0) log(R, chasers.length + ' team' + (chasers.length > 1 ? 's' : '') + ' chase: ' + chasers.map(t => t.num).join(', '), 'info');
    R.chaseLevel = lvl; R.nChasers = chasers.length; R.frontResp = R.bunchOrder.slice(0, 2).some(t => t.ai.chasing);
    R.fastChase = !over && chasers.some(t => t.active.throttle > 1.0 || t.active.sprint);   // a chase riding over threshold
    R.escapeTeam = members[0]; R.escapeLead = lead; R.escapeT = R.moveT;
    // both sides read the race
    if (!mv.hist.length || R.time - mv.hist[mv.hist.length - 1].t >= 1) mv.hist.push({ t: R.time, lead });
    const past = mv.hist.length > 15 ? mv.hist[mv.hist.length - 16].lead : null;
    if (!over && past !== null) {
      if (lead >= ((R.opts.concedeAt || 0.6) + (R.opts.topTeam ? 0.15 * clamp((threat - 0.5) * 2, 0, 1) : 0)) * LAP) {   // the chase lets it go once the move is 60% of a lap clear of the front of the bunch
        mv.conceded = { t: R.time, lead }; log(R, 'The chase sits up: the move has ' + Math.round(lead) + ' m and is still gaining', 'warn');
        headline(R, 'lap', 'The chase has given up on ' + names(R, members));
        const entry = endMove(R);
        for (const t of members) { t.ai.home = true; t.ai.homeLap0 = t.lapGain; t.ai.homeEntry = entry; if (!human(t)) { t.ai.mode = 'home'; t.ai.pl = null; } }
        for (const t of live) if (t.ai.chasing) { if (t.ai.pl && t.ai.pl.state === 'drop') t.ai.swing = true; t.ai.chasing = false; t.ai.pl = null; }
        if (R.opts.rota) riddenClear(R);
        R.chaseLevel = 0; R.nChasers = 0; R.frontResp = false; R.gChase.inLine = []; R.gChase.dropping = false; R.fastChase = false;
        return;
      }
      else if ((R.opts.oldGave || !members.some(human)) && R.moveT >= 20 && past - lead >= 5 && lead <= (R.gEsc.inLine.length > 1 ? 8 : 30)) {   // computer riders sit up when they are being reeled in; a person decides that for themselves, so their move is chased until it is caught
        mv.gaveUp = { t: R.time, lead };
        for (const t of aiM) { t.ai.mode = R.opts.sc1 ? 'fade' : 'bunch'; t.ai.fadeT = 0; t.ai.fadeAsked = false; t.ai.pl = null; }
        log(R, 'The move sits up: it was being reeled in', 'info');
        headline(R, 'end', names(R, members) + ' ' + have(R, members) + ' given up the lap attempt');
      }
    }
  }
  function moveAI(R, team, dt, act) {
    const r = team.active, ai = team.ai, g = R.gEsc, mv = R.move, group = (g.grp || g.all).length > 1;
    r.sprint = false; r.gapWant = 0.25; r.targetH = LANE.sprint;
    const ls = team.lastSling;
    if (ls && !ls.seen) { ls.seen = true; if (ls.q === 'fumble' && group && ai.pl && g.inLine.length > 1 && ai.commitNow !== 'passenger') { ai.pl.state = 'drop'; ai.pl.t = 0; ai.pl.merge = false; } }
    if (!group) {
      ai.role = 'escape'; r.throttle = mv && mv.conceded ? R.linePar.homeThr : 1.3;
      if (R.solo) { if (r.effort > 0.82) ai.easing = true; else if (r.effort < 0.5) ai.easing = false; if (ai.easing) r.throttle = 1.0; }   // nobody to change with: ride in bursts and recover at threshold
      r.targetH = pickLane(act, r, ai.tgtH);
      if (g.thru) r.throttle = Math.min(r.throttle, 1.0);
      if (r.reserve < 30 && !(mv && mv.conceded)) ai.mode = 'bunch';
    }
    else if (g.pair || ai.commitNow !== 'passenger' || (ai.pl && ai.pl.state === 'drop')) {
      if (!ai.pl) ai.pl = { state: 'line', t: 0 };
      const L = r.nb.lead;
      if (g.inLine[0] === team && ai.pl.state === 'line' && L && r.nb.leadGap < 6 && L.team.ai.mode !== 'move' && !inRota(L.team)) { r.targetH = pickLane(act, r, ai.tgtH); r.throttle = 1.3; ai.role = 'moving up'; }   // a rider in the way who is not part of the move: come round
      else paceLine(R, g, team, r, dt, act);
      if (g.pair && r.reserve < 30 && !(mv && mv.conceded)) ai.mode = 'bunch';
    }
    else {
      ai.role = 'sitting on';
      const ahead = (g.grp || g.all).some(t => t !== team && t.active && t.active.dist > r.dist + 1.5);
      r.throttle = sitOn(R, g, r) ? 1.0 : ahead ? 1.3 : ai.labCommit === 'passenger' ? 0.85 : 1.0;
    }
    ai.tgtH = r.targetH; ai.lastS = r.s;
  }
  function relayPlan(R, team, toSprint) {
    const r = team.active, p = partnerOf(r), ai = team.ai;
    if (p.role === 'rest' && team.relay.state === 'idle') {
      let want = R.time >= ai.changeAt;
      if (toSprint < 4 * LAP && toSprint > 1.3 * LAP && r.type === 'R') want = true;
      if (toSprint < 3.2 * LAP && r.type === 'S') want = false;
      if (toSprint < 250) want = false;
      if (p.reserve < 8 && r.reserve > 20) want = false;
      if (ai.counterOnSling > R.time && toSprint >= 250) want = true;   // bringing the fresh rider in to go with a counter
      team.relay.called = want;
    }
  }

  // ---------- who works in a move ----------
  // Standing in the race decides how hard a rider is willing to work once they are in a move:
  //   the race leader covers it and gives tempo turns (the others have more to gain);
  //   a rider with nobody above them in the move commits fully;
  //   a rider who has someone above them in the move stops working and sits on.
  const STAND_RANK = { leader: 3, lead: 2, down1: 1, down2: 0 };
  function moveCommitment(stand, companions) {
    if (stand === 'leader') return 'tempo';
    const mine = STAND_RANK[stand];
    return companions.some(c => STAND_RANK[c] > mine) ? 'passenger' : 'full';
  }

  // ---------- chase test: an escape (one team or a group), a line of chasers, optional passengers ----------
  function createLab(o) {
    o = Object.assign({ escapers: 1, escStand: null, escCommit: null, joinEffort: 0, chasers: 4, passengers: 0, gap: 40, escThr: 1.08, escTactic: 'steady', escPartner: false, chaserPartners: true, reserveHard: 1, fillMul: 1, sitUpAt: 0, sitUpReserve: 0, readRace: false, concedeGap: 40, concedeAfter: 30, giveUpGap: 30, easeTo: 15.2, escStint: 0, restDrainMul: 1, blownCap: 0.92, margin: 0.6, chaserStats: {}, escStats: {}, seed: 1,
      turn: 14, maxEffort: 0.6, cap: 1.3, slide: 1.0, offset: 0.105, slot: 1.4, gain: 0.9, kick: -1.4, escOpen: 30, escEff: 0.42, groupGiveUpGap: 8, tiredTempo: 0.58, tiredOut: 0.72, escKick: 0, escKickTo: 0.5, escTurnEnd: 0.6, escTurn: 14 }, o || {});
    const nE = o.escapers;
    const R = createRace({ teams: nE + o.chasers + o.passengers, autopilot: true, crashes: false, laps: 999, seed: o.seed, throughOff: o.throughOff !== false });
    R.lab = o; R.linePar = o; R.sprintLaps = [999]; R.nextSprintLap = 999; R.restDrainMul = o.restDrainMul; R.blownCap = o.blownCap; R.reserveHard = o.reserveHard; R.fillMul = o.fillMul; R.labEvents = []; R.conceded = null; R.gaveUp = null; R.gapHist = []; R.labLap = null;
    R.gChase = { pull: chasePull(R) }; R.gEsc = { pull: escapePull(R), smooth: true };
    const stand = o.escStand || Array(nE).fill('lead');
    const base = { top: 58, acc: 55, thr: 82, sprEnd: 90, rec: 70, stam: 82, resil: 75, draft: 62, hand: 66, sling: 70, tt: 70, derny: 60 };
    R.teams.forEach((t, i) => {
      const role = i < nE ? 'escape' : i < nE + o.chasers ? 'chaser' : 'passenger', k = i < nE ? i : i - nE;
      t.isPlayer = false; t.color = role === 'escape' ? '#ffffff' : TEAM_COLORS[i % 12];
      const roller = t.riders.find(x => x.type === 'R'), other = t.riders.find(x => x !== roller);
      roller.stats = Object.assign({}, base, role === 'escape' ? o.escStats : role === 'chaser' ? (Array.isArray(o.chaserStats) ? o.chaserStats[k] : o.chaserStats) : {});
      SPR2 = !!R.opts.jump; roller.par = derive(roller.stats);
      if (role !== 'passenger') { other.stats = Object.assign({}, roller.stats); other.par = derive(other.stats); other.effort = 0; other.reserve = 100; t.ai.changeAt = role === 'escape' && i === 0 ? 6 : 6 + R.rng() * 22; }
      roller.role = 'active'; other.role = 'rest'; other.s = mod(80 + i * 7, LAP); other.h = LANE.relay; other.v = REST_V;
      t.active = roller; t.ai.labRole = role; t.ai.pl = null; t.ai.work = 0; t.ai.tired = 0;
      if (role === 'escape') {
        t.ai.stand = stand[i];
        t.ai.labCommit = o.escCommit ? o.escCommit[i] : moveCommitment(stand[i], stand.filter((_, j) => j !== i));
        t.ai.commitNow = t.ai.labCommit;
      }
      roller.dist = role === 'escape' ? o.gap + (nE - 1 - k) * 2.3 : -(i - nE) * 2.3;   // the gap is from the first chaser to the last rider of the move
      roller.s = mod(roller.dist, LAP); roller.h = LANE.sprint; roller.targetH = LANE.sprint;
      roller.v = 16.6; roller.effort = role === 'escape' && k > 0 ? o.joinEffort : 0; roller.reserve = 100; roller.throttle = 1; t.lastDist = roller.dist;
    });
    R.player = R.teams[0];
    return R;
  }
  function labTactics(R) {
    const L = R.lab, escT = R.teams.filter(t => t.ai.labRole === 'escape'), chasers = R.teams.filter(t => t.ai.labRole === 'chaser');
    // energy comes first: a rider deep in the red will not take a turn they cannot afford
    for (const t of escT) {
      const r = t.active;
      if (r.effort > L.tiredOut || r.reserve < 35) t.ai.tired = 2; else if (r.effort < 0.4) t.ai.tired = 0; else if (r.effort > L.tiredTempo && t.ai.tired === 0) t.ai.tired = 1;
      const was = t.ai.commitNow;
      t.ai.commitNow = t.ai.tired === 2 ? 'passenger' : t.ai.tired === 1 && t.ai.labCommit === 'full' ? 'tempo' : t.ai.labCommit;
      if (t.ai.commitNow === 'passenger' && was !== 'passenger' && t.ai.pl && t.ai.pl.state !== 'drop') { t.ai.pl.state = 'drop'; t.ai.pl.t = 0; t.ai.pl.merge = false; }   // out of the rotation: pull off and go to the back, like any rider ending a turn
    }
    R.gEsc.all = escT;
    lineTactics(R.gEsc, escT.length > 1 ? escT.filter(t => t.ai.commitNow !== 'passenger') : []);
    {
      const wk = R.gEsc.inLine.length ? escT.filter(t => t.ai.commitNow !== 'passenger') : [];
      const front = R.gEsc.inLine[0];
      if (R.escLineV === undefined) R.escLineV = 19;
      if (wk.length && front) {
        const avg = wk.reduce((a, t) => a + t.active.effort, 0) / wk.length;
        const vLine = Math.max(...R.gEsc.inLine.map(t => t.active.v));
        if (R.time >= R.linePar.escOpen) R.escLineV += 0.5 * (R.linePar.escEff - avg) / 40;
        else R.escLineV = vLine;
        R.escLineV = clamp(R.escLineV, 15.5, Math.min(19.6, vLine + 1.0));
        R.gEsc.floorV = R.escLineV - 1.0;
      }
    }
    lineTactics(R.gChase, chasers); R.gChase.fastSlide = !!R.opts.throughOff; chasePace(R, chasers);
    R.lineIn = R.gChase.inLine; R.lineDropping = R.gChase.dropping;
    const ed = escT.map(t => t.active.dist), headE = Math.max(...ed), tailE = Math.min(...ed), meanE = ed.reduce((a, b) => a + b, 0) / ed.length;
    const ev = escT.reduce((a, t) => a + t.active.v, 0) / escT.length;
    R.escV = R.escV ? R.escV + (ev - R.escV) * 0.02 : ev;
    R.chaseV = R.escV + R.lineMargin; R.gChase.floorV = R.chaseV - 1.0; lineRamp(R);
    const teamRes = t => t.riders.reduce((a, r) => a + r.reserve, 0) / t.riders.length;
    R.resEsc = escT.reduce((a, t) => a + teamRes(t), 0) / escT.length; R.resChase = chasers.reduce((a, t) => a + teamRes(t), 0) / chasers.length;
    const cd = chasers.map(t => t.active.dist), headC = Math.max(...cd), meanC = cd.reduce((a, b) => a + b, 0) / cd.length;
    const lead = (ed.length > 1 ? meanE + (ed.length - 1) * 1.15 : headE) - meanC;   // centre of the move to centre of the chase, so handovers do not read as losing ground
    if (!R.conceded && ((L.sitUpAt && lead >= L.sitUpAt * LAP) || (L.sitUpReserve && R.resChase < L.sitUpReserve))) R.conceded = { t: R.time, lead, why: L.sitUpAt && lead >= L.sitUpAt * LAP ? 'distance' : 'reserve' };
    // both sides read the race: a chase still losing ground after a fair effort lets it go,
    // and a move that is being reeled in sits up, so it is settled in about a minute
    if (R.gapHist.length === 0 || R.time - R.gapHist[R.gapHist.length - 1].t >= 1) R.gapHist.push({ t: R.time, lead });
    const past = R.gapHist.length > 15 ? R.gapHist[R.gapHist.length - 16].lead : null;
    if (L.readRace && past !== null && !R.conceded && !R.gaveUp) {
      if (R.time >= L.concedeAfter && lead >= L.concedeGap && lead - past >= 3) R.conceded = { t: R.time, lead, why: 'losing ground' };
      else if (R.time >= 20 && past - lead >= 5 && lead <= (R.gEsc.inLine.length > 1 ? L.groupGiveUpGap : L.giveUpGap)) R.gaveUp = { t: R.time, lead };   // a move sharing the work can hold its pace, so it hangs on until the catch is nearly made
    }
    if (R.conceded) R.chaseV = L.easeTo;                    // let the lap go and save the legs
    R.labHeadGap = (ed.length > 1 ? meanE : tailE) - headC;   // first chaser to the middle of the move (decides the catch): one rider dropping off the back is not the move being caught
    R.labGap = (meanE - (ed.length - 1) * 1.15) - (meanC + (cd.length - 1) * 1.15); R.lineGap = R.labHeadGap;
    const tailField = Math.min(...R.teams.filter(t => t.ai.labRole !== 'escape').map(t => t.active.dist));
    if (!R.labLap && headE - tailField >= LAP - 12) R.labLap = { t: R.time };
  }
  function labAI(R, team, dt, act) {
    const r = team.active, ai = team.ai, L = R.lab; r.sprint = false; r.gapWant = 0.25;
    const slung = () => { const ls = team.lastSling; if (ls && !ls.seen) { ls.seen = true; return ls.q; } return null; };
    const sitBehind = g => {            // hold the last working wheel, a bike length off it so riders coming off a turn can drop in
      const last = g.inLine[g.inLine.length - 1];
      if (g.inLine.length > 1 && g.dropping && last && r.nb.lead === last.active) r.gapWant = BIKE_LEN + L.slot;   // only open the slot while somebody is on their way back
      r.targetH = LANE.sprint;
      return r.nb.lead && r.nb.leadGap < r.gapWant + 0.8;
    };
    if (ai.labRole === 'escape') {
      const g = R.gEsc, group = g.all.length > 1;
      r.targetH = LANE.sprint;
      if (L.escPartner && team.relay.state === 'idle' && R.time >= ai.changeAt) team.relay.called = true;
      const q = slung();
      if (q) { r.labSprinted = false; r.labGo = false; ai.changeAt = R.time + (group ? 20 + R.rng() * 14 : L.escStint); R.labEvents.push({ t: R.time, q });
        if (q === 'fumble' && group && ai.pl && g.inLine.length > 1 && ai.commitNow !== 'passenger') { ai.pl.state = 'drop'; ai.pl.t = 0; ai.pl.merge = false; } }
      if (R.gaveUp) { r.throttle = 0.6; ai.role = 'sat up'; }                 // being reeled in: sit up and wait for the bunch
      else if (!group) {
        ai.role = 'escape';
        if (R.conceded) r.throttle = Math.min(L.escThr, 1.0);                  // lap conceded: ride it in at threshold
        else if (L.escTactic === 'sprintThen') { if (!r.labSprinted && !r.blown) r.sprint = true; else { r.labSprinted = true; r.throttle = L.escThr; } }
        else if (L.escTactic === 'sprintAlways') { if (!r.blown && r.effort < 0.05) r.labGo = true; if (r.blown) r.labGo = false; if (r.labGo) r.sprint = true; r.throttle = L.escThr; }
        else r.throttle = L.escThr;
      }
      else if (ai.commitNow !== 'passenger' || (ai.pl && ai.pl.state === 'drop')) paceLine(R, g, team, r, dt, act);
      else { ai.role = 'sitting on';
        const ahead = g.all.some(t => t !== team && t.active && t.active.dist > r.dist + 1.5);
        r.throttle = sitBehind(g) ? 1.0 : ahead ? 1.3 : ai.labCommit === 'passenger' ? 0.85 : 1.0; }   // on the front with nobody willing to work: a rider who wants the move rides threshold, one who does not soft-pedals   // nobody ahead to follow: soft-pedal, the move dies
    }
    else if (ai.labRole === 'chaser') {
      if (L.chaserPartners && team.relay.state === 'idle' && R.time >= ai.changeAt) team.relay.called = true;
      const q = slung();
      if (q) { team.slingN = (team.slingN || 0) + 1; if (q === 'fumble' && ai.pl && R.gChase.inLine.length > 1) { ai.pl.state = 'drop'; ai.pl.t = 0; ai.pl.merge = false; } }   // a fumbled change: out of the line and round to the back
      paceLine(R, R.gChase, team, r, dt, act);
    }
    else { ai.role = 'passenger'; r.throttle = sitBehind(R.gChase) ? 1.0 : 1.3; }
  }

  // ---------- time trials: run-up, launch, then the clock ----------
  // The rider on the wheel during the wind-up: stays as close in the slipstream as they can and answers every change of pace.
  // A steady lift costs them nothing; a sudden one makes them sprint to hold the wheel, and that goes on the red bar they need for the timed laps.
  function ttFollow(R, r) {
    const L = r.follow, gap = sd(r, L) - BIKE_LEN;                                  // my front wheel to the pacer's back wheel
    r.targetH = L.h; r.gapWant = 0.3;
    const vDes = L.v + clamp(0.9 * (gap - 0.5), -0.5, 2.5);
    const need = powerFor(r, vDes, 1 - r.draftRed) + 0.9 * (vDes - r.v);
    r.throttle = clamp(need, 0.2, 1.3);
    r.sprint = !r.blown && (need > 1.45 || (gap > 2.5 && r.v < L.v + 0.5));
  }
  // The hand-over: when the pacer's front wheel reaches the start line the timed rider is released and takes over
  function ttWind(R, team, dt, input) {
    const T = R.tt, lead = team.ttLead, fol = team.ttRider;
    if (!lead || T.phase !== 'windup' || lead.role !== 'active') return;
    const human = team.isPlayer && !R.opts.autopilot, toLine = -lead.dist, tGo = toLine / Math.max(5, lead.v);
    T.windLap = clamp(T.wind - Math.floor(Math.max(0, toLine) / LAP), 1, T.wind);
    const release = (quality, err) => {
      const reach = sd(fol, lead), near = reach > 0 && reach < 6;                   // a rider who has lost the wheel cannot be thrown
      if (!near && quality !== 'missed') quality = 'fumble';
      team.qte = null; team.lastQte = { quality, err, time: R.time }; if (team === R.player) { R.qte = null; R.lastQte = team.lastQte; }
      team.slings[quality]++; team.lastSling = { q: quality, t: R.time, seen: true };
      const top = Math.max(fol.v, lead.v);
      if (near) fol.v = quality === 'perfect' ? top + T.kick[0] : quality === 'good' ? top + T.kick[1] : Math.max(8, fol.v + T.kick[2]);
      fol.follow = null; fol.sprint = false; fol.throttle = 1.3; fol.charge = 0; fol.wheel = null; fol.targetH = fol.h;
      lead.role = 'rest'; lead.targetH = LANE.relay; lead.targetV = REST_V; lead.sprint = false; lead.v *= 0.9;
      team.active = fol; team.lastDist = fol.dist; T.phase = T.t0 !== null ? 'timed' : 'runin'; T.release = { quality, v: fol.v, gap: reach - BIKE_LEN, red: fol.effort };
      log(R, 'Release ' + quality.toUpperCase() + ': ' + lead.name + ' → ' + fol.name + ' at ' + (fol.v * 3.6).toFixed(1) + ' km/h', quality === 'perfect' || quality === 'good' ? 'good' : 'warn');
    };
    if (human) {
      if (!team.qte && tGo <= 1.5) { const win = lead.par.slingWin; team.qte = { team, t: 0, dur: 2.1, ideal: 1.5, goodHalf: win / 2, perfectHalf: win * lead.par.slingPerfect / 2 }; if (team === R.player) R.qte = team.qte; }
      const q = team.qte; if (!q) return;
      q.t = q.ideal - tGo;                                                              // the marker is the pacer's wheel; the middle of the green is the line
      if (input && (input.slingPress || input.slingPress2)) {
        const tp = input.slingPress ? (input.slingT != null ? input.slingT : q.t) : (input.slingT2 != null ? input.slingT2 : q.t), e = Math.abs(tp - q.ideal);
        release(e <= q.perfectHalf ? 'perfect' : e <= q.goodHalf ? 'good' : 'fumble', tp - q.ideal);
      } else if (q.t >= q.dur + (R.qteGrace || 0)) release('missed', 0);            // no press: the rider comes round on their own
    } else if (toLine <= 0) {
      const roll = R.rng(), sl = lead.stats.sling / 100, pf = 0.2 + 0.5 * sl, ff = 0.03 + 0.10 * (1 - sl);
      release(roll < ff ? 'fumble' : roll < ff + pf ? 'perfect' : 'good', 0);
    }
  }
  function ttAI(R, team, dt, act) {
    const r = team.active, ai = team.ai, T = R.tt; if (!r) return;
    r.sprint = false; r.gapWant = 0.25;
    if (T.phase === 'windup' && r === team.ttLead) {
      // the pacer: lift the speed steadily to what the rider on the wheel can follow without going over threshold, dropping to the black line for the last half lap
      const fol = team.ttRider, toLine = Math.max(0, -r.dist), prog = clamp(1 - toLine / (T.wind * LAP), 0, 1);
      const vHold = fol.par.vThr / Math.cbrt(1 - 0.85 * fol.par.draftMax);
      const vEnd = Math.min(0.985 * r.par.vTop, vHold * 1.02), vDes = 11.5 + (vEnd - 11.5) * Math.pow(prog, 0.8);
      r.targetH = toLine < 0.5 * LAP ? 0.08 : 0.45;
      r.throttle = clamp(powerFor(r, vDes, r.par.ttDrag) + 0.8 * (vDes - r.v), 0.3, 1.3);
      r.sprint = !r.blown && toLine < 130 && r.v < vEnd - 0.3;
      return;
    }
    const toLine = LAP - mod(r.dist, LAP), left = T.t0 === null ? toLine + T.laps * LAP : toLine + (T.laps - 1 - T.n) * LAP;
    const budget = r.par.burstT * 18.5;                                          // how far a full sprint lasts
    r.throttle = 1.3; r.targetH = 0.06;
    if (T.t0 === null) { if (left <= budget + 28) r.sprint = true; }
    else if (left <= budget || r.blown) r.sprint = true;
    if (T.laps === 1) r.sprint = true;                                            // a single lap: everything
  }

  // ---------- coming round a wheel ----------
  // Two reasons a rider in a group leaves the wheel in front without a plan of its own:
  //  - the wheel is going well under what this rider would hold (a rider who has sat up on the racing line, or a person crawling): pull out and go round instead of queueing behind it;
  //  - the rider leading the bunch has had a full turn and is not swinging off, whoever it is: the rider on the wheel comes through and takes it up.
  // "Well under": following it would take less than 30% of this rider's threshold (a wheel below about 48 km/h). "A full turn": 12 s on the front of the bunch.
  // Returns true while the rider is on the way round; the caller sets the lane and the effort. opts.noRoundSlow and opts.noFrontTurn switch each rule off; opts.slowAt and opts.frontTurn set the two numbers.
  function comeRound(R, team, dt, calm, slowOnly) {
    const r = team.active, ai = team.ai, L = r.nb.lead, o = R.opts;
    if (ai.rnd) {
      const w = ai.rnd.w; ai.rnd.t += dt;
      if (w.role !== 'active' || r.blown || ai.rnd.t > 12 || sd(r, w) < -3.5) { ai.rnd = null; return false; }
      return true;
    }
    if (!calm || !L || L.role !== 'active' || r.nb.leadGap > 3 || r.blown) { ai.slowT = 0; return false; }
    const go = why => { ai.rnd = { w: L, t: 0, why }; ai.slowT = 0; if (!R.rounds) R.rounds = { slow: 0, turn: 0 }; R.rounds[why]++; return true; };
    if (!o.noRoundSlow && r.blocked && powerFor(r, L.v, 1 - r.draftRed) < (o.slowAt || 0.3)) { ai.slowT = (ai.slowT || 0) + dt; if (ai.slowT > 2) return go('slow'); } else ai.slowT = 0;
    if (!slowOnly && !o.noFrontTurn && R.ldr && L === R.ldr.active && R.ldrT > (o.frontTurn || 12) && !R.ldr.ai.swing && r.effort < 0.5) return go('turn');
    return false;
  }
  // ---------- eliminations: riders work together against anyone who gets clear, spend only what staying in needs, and fight for the front ----------
  function elimTactics(R) {
    const ord = R.teams.filter(t => !t.out && t.active).sort((a, b) => b.active.dist - a.active.dist);
    R.elimOrd = ord; R.bunchOrder = ord; if (!ord.length) { R.eG = { bunch: [], away: [], dropped: [], n: 0, gap: 0, target: null, coh: 0 }; return; }
    const cl = []; let c = [];
    ord.forEach((t, i) => { if (i && ord[i - 1].active.dist - t.active.dist > 8) { cl.push(c); c = []; } c.push(t); }); cl.push(c);
    let bi = 0; cl.forEach((g, i) => { if (g.length > cl[bi].length) bi = i; });            // the biggest group is the bunch; the leading one if equal
    const bunch = cl[bi], away = [].concat(...cl.slice(0, bi)), dropped = [].concat(...cl.slice(bi + 1));
    const bFront = bunch[0].active.dist, bTail = bunch[bunch.length - 1].active.dist;
    if (!R.elim.final) for (const t of away) if (t.active.dist - LAP >= bTail - 2.5) {       // round to the back of the bunch: no longer ahead of it, last in it
      t.active.dist -= LAP; t.lastDist -= LAP; R.eStats.lapped++;
    }
    const n = ord.length, target = away.length ? away[away.length - 1] : null;
    const G = R.eG = { bunch, away, dropped, n, target, gap: target ? target.active.dist - bFront : 0, coh: n >= 8 ? 1 : n >= 5 ? 0.6 : 0.25 };
    R.bunchFront = bFront;
    const key = n + ':' + away.map(t => t.num).join(',');
    if (key !== R.eKey) { R.eKey = key; for (const t of ord) t.ai.eWill = R.rng() < G.coh * (t.active.type === 'R' ? 1 : 0.5); }
    if (away.length) R.eStats.awayT += 0.025;
    G.all = n >= 5 && G.gap > (n >= 8 ? 12 : 20);                                               // a real gap: while the group is big enough, everyone with legs helps
    G.vWant = target ? target.active.v + (G.gap > 40 ? 1.5 : 1.0) : 0;                           // the chase rides to a closing speed, not to a fixed effort
    if (bunch[0] !== R.eFront) { R.eFront = bunch[0]; R.eFrontT = 0; } else R.eFrontT += 0.025;   // how long the same rider has led the bunch
  }
  function elimAI(R, team, dt, act) {
    const r = team.active, ai = team.ai, nb = r.nb, E = R.elim, G = R.eG;
    r.sprint = false; r.gapWant = 0.25;
    const ord = R.elimOrd, n = ord.length, pos = ord.indexOf(team), fromBack = n - 1 - pos;
    const to = (E.final ? E.finishLap : E.nextLap) * LAP - r.dist;
    const roller = r.type === 'R', fresh = !r.blown && r.effort < 0.35;
    const bpos = G.bunch.indexOf(team), isAway = G.away.includes(team), isDrop = G.dropped.includes(team);
    let thr = 1.0, tgtH = LANE.sprint, pass = false; if (ai.upT > 0 && R.eFront === team) ai.upT = 0;
    const swingOff = () => { ai.swing = true; ai.swingT = 0; ai.pullT = 0; };
    const turn = len => { ai.pullT += dt; if ((r.blown || ai.pullT > len || (r.effort > 0.55 && ai.pullT > 1.5)) && nb.behind >= 1) swingOff(); };
    const attack = why => { ai.eMode = 'attack'; ai.eT = 0; ai.eHold = true; R.eStats[why]++; };
    const rate = n >= 8 ? [0.003, 0.01] : n >= 5 ? [0.02, 0.05] : [0.05, 0.12];           // rollers go more often as the group shrinks: [long move, jump across a gap]
    if (E.final) {
      const L = nb.lead, onWheel = L && nb.leadGap < 6;
      if (to < Math.min(1.1 * LAP, (r.par.jumpT ? r.par.jumpT * (r.jumpLock ? 0 : r.jump === undefined ? 1 : r.jump) + (1 - r.effort) * r.par.burstT * 0.85 : r.par.burstT) * 17 + 20) && !(onWheel && to > 70 && r.par.vTop > L.par.vTop)) { r.sprint = true; pass = true; thr = 1.3; }
      else if (onWheel && (L.sprint || L.v > r.v + 0.3)) { r.sprint = true; thr = 1.3; tgtH = clamp(L.h, 0.05, 0.6); }
      else thr = pos === 0 ? (roller && to > 1.2 * LAP ? 1.15 : 0.85) : 1.0;                 // a roller will not wait for a sprinter's sprint
    } else if (to < 0) thr = 0.8;
    else if (to < 1.4 * LAP) {
      ai.eMode = null; ai.swing = false; ai.eHold = false;
      // the elimination lap. Spend only what staying in needs: every sprint here is one fewer later
      const L = nb.lead, onW = L && nb.leadGap < 3, danger = fromBack <= 1 || (fromBack === 2 && to < 0.8 * LAP);
      const launch = roller ? Math.max(110, (r.par.jumpT ? r.par.jumpT * (r.jumpLock ? 0 : r.jump === undefined ? 1 : r.jump) + (1 - r.effort) * r.par.burstT * 0.85 : r.par.burstT) * 15) : Math.min(0.75 * LAP, (r.par.jumpT ? r.par.jumpT * (r.jumpLock ? 0 : r.jump === undefined ? 1 : r.jump) + (1 - r.effort) * r.par.burstT * 0.85 : r.par.burstT) * 16);   // a sprinter leaves it late; a roller needs the longer run
      if (danger && to < launch && !r.blown) { pass = true; thr = 1.3; r.sprint = true; }
      else if (danger && (fromBack === 0 || roller)) { pass = true; thr = fresh ? 1.2 : 1.05; }               // last, or no sprint to rely on: start moving up now
      else if (danger) thr = onW ? 1.05 : 1.15;
      else if (pos === 0) thr = roller && fresh ? 1.2 : 1.0;                                                 // a roller strings it out; a sprinter does not waste it on the front
      else if (roller && r.effort < 0.45 && !r.blown && pos <= 4 && ord[0].active.v < r.v + 0.6 && to > 0.4 * LAP) { pass = true; thr = 1.3; }   // the leader is not pulling away: a roller comes over the top
      else thr = onW ? 1.05 : fresh ? 1.15 : 1.0;                                                            // safe: hold the wheel
    } else if (ai.swing) {
      tgtH = 0.34; thr = 0.6; ai.swingT += dt; if (slotFree(act, r, LANE.sprint, 3.0, 2.3) || ai.swingT > 8) { ai.swing = false; ai.swingT = 0; }
    } else if (ai.eMode === 'attack') {
      ai.eT += dt; pass = true; if (ai.eT < 3 && !r.blown) r.sprint = true;
      thr = !r.blown && r.effort < 0.7 ? 1.25 : 1.0;
      if (r.blown || ai.eT > 25 || (ai.eT > 4 && isAway && nb.lead && nb.leadGap < 3) || (ai.eT > 8 && bpos > 0)) ai.eMode = null;
    } else if (isAway) {
      // clear of the bunch: hold the gap without emptying the tank; there is nothing to gain by lapping them
      const lead = r.dist - G.bunch[0].active.dist;
      const press = ai.eHold || (roller && n <= 7);                                         // a gap that just happened is not worth defending, unless you are a roller and the group is small
      if (nb.lead && nb.leadGap < 3) thr = 1.0;
      else if (!press || r.blown) thr = 0.85;
      else { thr = lead > 60 ? 0.95 : fresh ? 1.1 : 1.0; turn(6); }
    } else if (isDrop) {
      if (nb.lead && nb.leadGap < 3) thr = 1.0;
      else if (r.blown) { if (nb.behind >= 1 && !ai.noSwing) swingOff(); else thr = 0.85; }   // cooked: off the front, or ease and recover; never grind
      else { thr = fresh ? 1.12 : 1.0; turn(6); }
    } else {
      const L = nb.lead, chase = G.target && G.gap > 8, front = G.bunch[0];
      const canGo = roller && !r.blown && r.effort < 0.3 && r.reserve > 25 && to > 1.8 * LAP;
      // the front is the safe place, so riders with legs keep coming over the top; harder as the line gets near, and rollers far more than sprinters
      const comeOver = () => {
        const near = to < 2.5 * LAP, zone = Math.max(2, Math.ceil(G.bunch.length / 3));
        if (roller) return r.effort < (near ? 0.4 : 0.25) && ((bpos <= 3 && R.eFrontT > (near ? 2.5 : 6)) || (near && bpos >= zone && bpos <= zone + 3));
        return near && r.effort < 0.2 && n > 4 && bpos >= G.bunch.length - 2 && bpos > zone;       // a sprinter only moves off the very back
      };
      let A = null;
      if (bpos <= 2 && !r.blown && r.effort < 0.5) for (const o of act) { if (o === r || !(o.sprint || o.team.ai.eMode === 'attack') || o.v < r.v + 0.8) continue; const d = sd(r, o); if (d > -5 && d < 14 && !(nb.lead === o && nb.leadGap < 1.5)) { A = o; break; } }
      if (A) { r.sprint = true; thr = 1.3; pass = true; ai.pullT = 0; R.eStats.covers += dt; }   // an attack has to be covered at once
      else if (bpos === 0) {
        if (chase) {
          if (canGo && G.gap > 12 && R.rng() < dt * rate[1]) attack('bridges');                // jump across, do not tow the sprinters to the line
          else if (r.blown) { thr = 1.0; if (nb.behind >= 1) swingOff(); }
          else if ((ai.eWill || G.all) && r.effort < 0.45) { thr = clamp(1.05 + 0.3 * (G.vWant - r.v), 1.1, 1.3); turn(n >= 8 ? 6 : 5); }   // short pulls at the speed the chase needs
          else { thr = 1.1; ai.pullT += dt; if (ai.pullT > 2.0 && nb.behind >= 1) swingOff(); }                                      // not my job, or saving it: keep it rolling, then off the front
        } else {
          const wind = roller && fresh && to < 2.5 * LAP;                                      // wind it up into the elimination lap
          thr = wind ? 1.15 : roller && fresh ? 1.05 : 0.97;                                   // nobody gives the front up: the leader keeps it until someone comes over
          if (canGo && to < 3.2 * LAP && R.rng() < dt * rate[0]) attack('longMoves');
        }
      } else {
        ai.pullT = 0;
        if (chase && canGo && bpos <= 4 && G.gap > 12 && R.rng() < dt * rate[1]) attack('bridges');
        else if (chase && (ai.eWill || G.all) && fresh && bpos <= 3 && front.active.v < G.vWant - 0.5 && !(front.ai.eWill || G.all) ) { pass = true; thr = 1.25; }   // the rider on the front is not chasing: come round
        else if (!chase && !r.blown && comeOver()) { pass = true; thr = 1.3; ai.upT = (ai.upT || 0) + dt; if (ai.upT > 1.0 && ai.upT < 2.6 && r.effort < 0.25 && front.active.v > r.v - 0.4) r.sprint = true; R.eStats.overs += dt; }   // fight for the front: over the top of whoever is leading
        else if (!chase && canGo && bpos <= 4 && to < 3.2 * LAP && R.rng() < dt * rate[0] * 0.5) attack('longMoves');
        else if (fromBack <= 1 && n > 4 && fresh && (roller || (fromBack === 0 && to < 2.2 * LAP))) { pass = true; thr = 1.12; }   // rollers keep off the back; a sprinter only when last with the line coming
        else if (roller && fresh && to < 2.5 * LAP && bpos > Math.ceil(G.bunch.length / 3)) { pass = true; thr = 1.12; }                    // rollers want the front third before the lap
        else thr = L && nb.leadGap < 3 ? 1.0 : 1.1;
      }
    }
    if (pass) ai.rnd = null; else if (!E.final && to > 0 && comeRound(R, team, dt, true, true)) { pass = true; thr = Math.max(thr, 1.1); }   // nobody queues behind a wheel that is crawling
    if (pass) tgtH = pickLane(act, r, ai.tgtH);
    ai.tgtH = tgtH; r.targetH = tgtH; r.throttle = thr; ai.lastS = r.s;
    if (!R.solo) relayPlan(R, team, R.toSprint);
  }

  // ---------- AI ----------
  const AI_LANES = [0.10, 0.235, 0.37, 0.505, 0.64];
  function pickLane(act, r, curH) {
    let cur = 0, bd = 9;
    AI_LANES.forEach((h, i) => { const d = Math.abs(h - curH); if (d < bd) { bd = d; cur = i; } });
    for (let i = 0; i < cur; i++) if (slotFree(act, r, AI_LANES[i], 2.6, 9)) return AI_LANES[i];
    if (slotFree(act, r, AI_LANES[cur], 0, 5)) return AI_LANES[cur];
    for (let i = cur + 1; i < AI_LANES.length; i++) if (slotFree(act, r, AI_LANES[i], 2.6, 6)) return AI_LANES[i];
    return AI_LANES[cur];
  }
  function aiTeam(R, team, dt, act) {
    const r = team.active; if (!r) return;
    const ai = team.ai, nb = r.nb, toSprint = R.toSprint;
    r.sprint = false;
    let thr = 1.0, tgtH = LANE.sprint, pass = false;
    const lapsToGo = R.laps - R.lapsDone, MV = R.opts.moves;
    if (MV) r.gapWant = 0.25;
    const busy = () => (MV && R.homeHold) || R.teams.some(t => !t.isPlayer && (MV ? going(t) : t.ai.mode === 'attack'));

    // decide whether to contest the coming sprint
    if (ai.sprintLap !== R.nextSprintLap && toSprint < 1.6 * LAP) {
      ai.sprintLap = R.nextSprintLap;
      const final = !R.timed && R.nextSprintLap === R.laps;
      ai.contest = final || R.rng() < (r.type === 'S' ? 0.8 : 0.3);
      if (R.opts.tank && !final && r.reserve < 0.7 * need(R)) ai.contest = false;   // not enough in the tank to spend on this sprint
      // no point winding up a sprint when the riders up the road will take every place that scores
      if (R.opts.sprintAware && R.move && ai.mode !== 'move' && Object.keys(R.move.lap0).length >= 4 && R.escapeLead > 25) ai.contest = false;
      if (ai.contest && ai.mode !== 'move' && ai.mode !== 'home' && ai.mode !== 'follow' && !(ai.mode === 'attack' && (MV ? r.dist - R.bunchFront > 10 : r.dist - R.median > 20))) { ai.mode = 'sprint'; ai.swing = false; ai.sprintDoneT = 0; }   // an escape that is clear just keeps riding and takes the points on the way
    }
    if (MV && ai.mode === 'move') { moveAI(R, team, dt, act); relayPlan(R, team, toSprint); return; }
    if (MV && ai.mode === 'fade') {
      // sat up and drifting back to the bunch, still on the racing line: a wheel for the next attacker to use, and a choice to make when they come past
      ai.fadeT += dt; r.targetH = LANE.sprint; r.throttle = 0.9;
      const near = R.teams.find(t => t !== team && t.active && (t.ai.mode === 'attack' || t.ai.mode === 'follow') && Math.abs(sd(r, t.active)) < 5);
      if (near && !ai.fadeAsked) { ai.fadeAsked = true; const pf = partnerOf(r), fresh = pf.role === 'rest' && pf.effort < 0.2; R.fadePassed = (R.fadePassed || 0) + 1;
        if ((r.effort < 0.5 || fresh) && r.reserve > 20 && R.rng() < 0.8) { ai.mode = 'follow'; ai.followT = 0; ai.joinWhy = 'back on'; R.fadeFollows++; if (r.effort >= 0.5) ai.changeAt = R.time; } }
      if (ai.mode === 'fade' && (ai.fadeT > 20 || (ai.fadeT > 1 && nb.gapBack < 2.5 && !near))) ai.mode = 'bunch';   // the bunch has arrived
      ai.tgtH = r.targetH; ai.lastS = r.s; relayPlan(R, team, toSprint); return;
    }
    if (ai.ssAt && R.time > ai.ssAt) { if (team.riders.reduce((a, x) => a + x.slingshots, 0) > ai.ss0) R.counterSlings++; ai.ssAt = 0; }
    if (MV && ai.mode === 'home') {
      r.targetH = LANE.sprint;
      if (R.gHome.all.length > 1) { if (!ai.pl) ai.pl = { state: 'line', t: 0 }; paceLine(R, R.gHome, team, r, dt, act); }
      else { r.throttle = R.bunchV > r.v - 1.5 ? 1.3 : R.linePar.homeThr; r.targetH = pickLane(act, r, ai.tgtH); }
      ai.tgtH = r.targetH; ai.lastS = r.s; relayPlan(R, team, toSprint); return;
    }
    if (ai.mode === 'follow') {
      // getting across to a move: a short hard effort to reach the wheels
      ai.followT += dt; pass = true; thr = 1.3;
      if (ai.followT < 5 && r.effort < 0.6) r.sprint = true;
      if ((ai.followT > 10 && r.dist - R.bunchFront < 3) || ai.followT > 30 || !R.teams.some(t => t !== team && (t.ai.mode === 'attack' || t.ai.mode === 'move'))) ai.mode = 'bunch';   // did not make it across, or the move it was chasing is over
    } else if (ai.mode === 'sprint') {
      pass = true; thr = 1.25;
      const leaderDone = ai.sprintLap !== R.nextSprintLap || R.lapsDone >= R.laps;
      const myTo = (leaderDone || toSprint <= LAP) ? LAP - r.s : toSprint;
      const LC = (R.opts.jump && r.type === 'R' ? 1.6 : 1.15) * LAP;      // with the two-part sprint a roller may go from further out
      if (!MV) { if (myTo < Math.min(LC, (r.par.jumpT ? r.par.jumpT * (r.jumpLock ? 0 : r.jump === undefined ? 1 : r.jump) + (1 - r.effort) * r.par.burstT * 0.85 : r.par.burstT) * 17)) r.sprint = true; }
      else if (myTo < Math.min(LC, (r.par.jumpT ? r.par.jumpT * (r.jumpLock ? 0 : r.jump === undefined ? 1 : r.jump) + (1 - r.effort) * r.par.burstT * 0.85 : r.par.burstT) * 17 + 25)) r.sprint = true;             // the jump, with a few metres to wind up
      else if (nb.lead && nb.leadGap < 4) {
        // sheltered on a wheel: save the legs, go with it if it goes early, and only come off it for the jump
        pass = false; tgtH = clamp(nb.lead.h, 0.05, 0.6); thr = r.effort > 0.3 ? 1.0 : 1.1;
        if ((nb.lead.sprint || nb.lead.v > r.v + 0.3) && !r.blown) { if (R.opts.jump && r.type === 'S') thr = 1.3; else r.sprint = true; }      // two-part sprint: a sprinter rides the wheel that goes early and keeps the sprint for the end
      } else thr = R.move && R.escapeLead < 90 && !r.blown ? 1.3 : r.effort > 0.35 ? 1.05 : 1.25;      // no wheel: drive it if someone is up the road, otherwise move up without burning the sprint
      if (leaderDone) {
        ai.sprintDoneT += dt;
        const crossed = ai.lastS !== undefined && r.s < ai.lastS - LAP / 2;
        if (crossed || ai.sprintDoneT > 14) {
          ai.mode = 'bunch';
          // clear of the bunch after the sprint: usually sit up, sometimes commit to a lap
          const lead = r.dist - (MV ? R.bunchFront : R.median);
          if (lead > 20 && lapsToGo > 8 && r.reserve > 50 && R.rng() < 0.15 * ai.aggr && !busy()) {
            ai.mode = 'attack'; ai.attackT = 4; ai.attackLapGain = team.lapGain; ai.bestLead = undefined; ai.bestT = 4;
            log(R, 'ATTACK: team ' + team.num + ' (' + r.name + ') carries on after the sprint and goes for a lap', 'info');
            headline(R, 'attack', who(R, team) + ' carries on after the sprint and is trying to take a lap!');
          }
        }
      }
    } else if (ai.mode === 'attack') {
      if (MV && ai.attackT < 3 && ai.attackT + dt >= 3) recruit(R);   // a second look once the first riders have gone with it
      ai.attackT += dt; pass = true;
      if (ai.attackT < 4) r.sprint = true; else thr = r.effort < 0.8 && !r.blown ? 1.25 : 1.0;
      const lead = r.dist - (MV ? R.bunchFront : R.median);
      if (ai.bestLead === undefined || lead > ai.bestLead + 3) { ai.bestLead = lead; ai.bestT = ai.attackT; }
      const stalled = ai.attackT > 20 && ai.attackT - ai.bestT > 22 + 10 * ai.aggr && lead < LAP * 0.55;
      if (team.lapGain > ai.attackLapGain || stalled || r.reserve < 30 || ai.attackT > 200) {
        ai.mode = 'bunch';
        if (team.lapGain <= ai.attackLapGain) log(R, 'Team ' + team.num + ' sits up — attack over', 'info');
      }
    } else if (MV && ai.chasing) {
      // in the chase: take turns in the line; if the line is stuck behind riders with no interest, come round them
      const g = R.gChase, ls = team.lastSling;
      if (!ai.pl) ai.pl = { state: 'line', t: 0 };
      if (ls && !ls.seen) { ls.seen = true; if (ls.q === 'fumble' && g.inLine.length > 1) { ai.pl.state = 'drop'; ai.pl.t = 0; ai.pl.merge = false; } }
      if (g.inLine[0] === team && ai.pl.state === 'line' && nb.lead && nb.leadGap < 6 && !nb.lead.team.ai.chasing && !inRota(nb.lead.team)) { pass = true; thr = R.opts.throughOff ? 1.3 : 1.2; ai.role = 'moving up'; }
      else { paceLine(R, g, team, r, dt, act); thr = r.throttle; tgtH = r.targetH; }
      ai.pullT = 0; ai.swing = false; ai.satUp = false;
    } else {
      // bunch riding
      // a turn on the front of a group that is chasing back on or closing a gap ends like any other: when blown, after 10 s, or once the red bar passes 60%,
      // as long as somebody is there to come through. The rider swings off and the next one leads under the same rule, so the group rotates.
      const onFront = () => { if ((r.blown || ai.pullT > 10 || (r.effort > 0.6 && ai.pullT > 2)) && nb.behind >= 1) { ai.swing = true; ai.swingT = 0; ai.pullT = 0; if (!R.opts.softSwing) ai.swingHold = 2.5; } };
      ai.rule = '';
      const fastOn = MV && R.opts.holdWheel && R.move && !R.move.conceded && !R.move.gaveUp && R.nChasers > 0;
      const lvl = R.chaseLevel, resp = MV ? false : ai.resp >= R.respThr;
      if (MV && R.gChase.dropping && nb.lead && R.gChase.inLine.length > 1 && nb.lead === R.gChase.inLine[R.gChase.inLine.length - 1].active) r.gapWant = BIKE_LEN + R.linePar.slot;
      const moveUp = lvl > 0 && resp && !R.frontResp && R.bunchOrder.indexOf(team) > 1 && toSprint > 1.6 * LAP;
      const calm = toSprint > 1.6 * LAP && !(MV && R.softPedal && !R.move && !R.teams.some(t => !t.isPlayer && going(t)));   // not into a sprint, and not while the bunch is waiting for a lap to be completed
      if (ai.rnd && !ai.swing && !ai.satUp && comeRound(R, team, dt, calm)) {
        ai.rule = 'round'; pass = true; thr = ai.rnd.why === 'slow' ? 1.1 : 1.2; ai.pullT = 0;   // on the way round a slow wheel, or coming through on a leader who has had a full turn
      } else if ((!moveUp && nb.gapBack > 10 && r.dist - R.median > 8) || (MV && R.move && r.dist > R.bunchFront + 8 && !(R.opts.bunchPace && !R.move.gaveUp))) {
        ai.rule = 'sat up'; thr = 0.45; tgtH = 0.34; ai.pullT = 0; ai.swing = false; ai.satUp = true;   // off the front with no plan: sit up, move off the racing line, wait for the bunch
      } else if (ai.satUp) {
        ai.satUp = false; ai.swing = true; ai.swingT = 0; tgtH = 0.34; thr = 1.0;   // bunch has arrived: drop in like a rider coming off a turn
      } else if (ai.swing) {
        // coming off a turn at the head of a split group, ease for a moment whoever is behind: with only one rider there, they would otherwise sit on and the turn would never change hands
        const hold = ai.swingHold > 0; if (hold) ai.swingHold -= dt;
        ai.rule = 'swing'; tgtH = 0.34; thr = nb.behind >= 2 || hold ? 0.5 : 1.0; ai.swingT += dt;
        if ((!hold && slotFree(act, r, LANE.sprint, 3.0, 2.3)) || ai.swingT > 25) { ai.swing = false; ai.swingT = 0; ai.swingHold = 0; }
      } else if (moveUp) {
        ai.rule = 'move up'; pass = true; thr = 1.12; ai.pullT = 0;   // nobody is chasing: come round and take it up
      } else if (nb.lead && nb.leadGap < 8) {
        ai.rule = 'wheel'; thr = nb.leadGap > 2.5 ? 1.08 : 1.0; ai.pullT = 0;
        if (fastOn) {
          // the bunch is strung out behind a chase: do whatever it takes to stay in the slipstream. Match the wheel's speed, close a gap in proportion to its size, and sprint for a wheel that is really going
          const L = nb.lead, vDes = L.v + clamp(0.6 * (nb.leadGap - 0.4), -0.4, 1.6);
          thr = clamp(powerFor(r, vDes, 1 - r.draftRed) + 0.7 * (vDes - r.v), 0.3, 1.3);
          if (nb.leadGap > 3 && r.v < L.v + 0.3 && !r.blown && r.effort < 0.5) r.sprint = true;
        } else if (comeRound(R, team, dt, calm)) { ai.rule = 'round'; pass = true; thr = ai.rnd.why === 'slow' ? 1.1 : 1.2; }
      } else if (nb.gapAny < 25 && (R.bunchOrder[0] !== team || (fastOn && R.gChase.inLine.length && R.gChase.inLine[R.gChase.inLine.length - 1].active && R.gChase.inLine[R.gChase.inLine.length - 1].active.dist > r.dist))) {
        ai.rule = 'gap'; thr = fastOn ? (r.blown ? 1.0 : r.effort < 0.6 ? 1.3 : 1.1) : 1.05;                               // closing a gap inside the group
        if (fastOn && nb.gapAny > 3 && nb.gapAny < 15 && !r.blown && r.effort < 0.45) r.sprint = true;   // a short sprint to get back on before the wheel is gone
        if (nb.lead === null) tgtH = pickLane(act, r, ai.tgtH);
        if (nb.gapAny > 8 && !R.opts.oldTurns) { ai.pullT += dt; onFront(); }   // leading a split group across a gap is a turn like any other
      } else if (r.dist - R.median < -10) {
        thr = r.effort < 0.5 && !r.blown ? 1.1 : 1.0;   // dropped: chase back on
        if (R.opts.oldTurns) ai.pullT = 0; else { ai.pullT += dt; onFront(); }
        ai.rule = 'dropped';
      } else {
        thr = lvl && resp ? R.chasePace : MV && R.opts.bunchPace && R.move && !R.move.conceded && !R.move.gaveUp ? 1.0 : lapsToGo <= 5 ? 0.95 : lvl ? 0.85 : MV && R.softPedal && !R.move && !R.teams.some(t => !t.isPlayer && going(t)) ? 0.72 : MV ? R.linePar.cruise : 0.8;   // lap conceded: the bunch soft-pedals until they come round
        ai.rule = 'front'; ai.pullT += dt;
        // a turn ends when the red bar says so; teams with no interest in the chase pull through at once
        const dur = lvl ? (resp ? 16 : 1.5) : ai.pullDur * (0.5 + ai.resp);
        if ((ai.pullT > dur || (r.effort > 0.6 && ai.pullT > 3)) && nb.behind >= 2 && toSprint > 1.6 * LAP) { ai.swing = true; ai.pullT = 0; ai.pullDur = 8 + R.rng() * 8; }
      }
      if (MV && R.softPedal && !R.move && !R.teams.some(t => !t.isPlayer && going(t)) && r.dist - R.median > -10 && toSprint > 1.6 * LAP) thr = Math.min(thr, 0.7);   // a lap has been conceded: the whole bunch eases until they come round
      // counter-attack: a fresh rider goes the moment a move is settled, while the ones who worked are still in the red
      const cw = R.counter, lastQ = R.lapsDone >= 0.75 * R.laps, gate = MV && R.opts.counterGate && R.fastChase;   // nobody counters into a chase that is in full flight: they wait for it to ease
      const goCounter = kind => {
        R.counters++; R.pendingCounter = kind; ai.counterOnSling = 0; ai.ss0 = team.riders.reduce((a, x) => a + x.slingshots, 0); ai.ssAt = R.time + 12;
        ai.mode = 'attack'; ai.attackT = 0; ai.attackLapGain = team.lapGain; ai.bestLead = undefined; ai.bestT = 0;
        log(R, 'COUNTER: team ' + team.num + ' (' + r.name + ') goes ' + (kind === 'catch' ? 'as the move is brought back' : 'after a lap of their own'), 'info');
        headline(R, 'counter', it => 'A counter-attack by ' + (it.length < 2 ? it[0] : it.slice(0, -1).join(', ') + ' and ' + it[it.length - 1]) + ' has launched', who(R, team));
        recruit(R);
      };
      // any number of riders may counter; a team that was in the move or the chase can only go if its resting rider is fresh enough to be slung in for it
      if (MV && cw && !gate && R.time < cw.until && R.time > cw.at + 1.5 && !ai.swing && !ai.satUp && !ai.counterOnSling && toSprint > 2 * LAP && lapsToGo > 6) {
        const p = partnerOf(r), worked = cw.worked.includes(team);
        const legs = worked ? p.role === 'rest' && p.effort < 0.2 && p.reserve > (R.opts.tank ? 0.8 * need(R) : 40) : r.effort < 0.3 && r.reserve > (R.opts.tank ? need(R) : lastQ ? 35 : 50);
        const motive = cw.kind === 'catch' ? cw.worked.some(w => w !== team && threatens(team, w, R)) : cw.inMove.some(m => m !== team && threatens(m, team, R));
        const wheel = R.opts.sc1 && R.teams.some(t => t.ai.mode === 'fade');   // a rider drifting back up the road is a ready-made launch pad
        if (legs && motive && R.rng() < 0.05 * ai.aggr * (R.opts.posture ? ai.attMul || 1 : 1) * (lastQ ? 1.5 : 1) * (wheel ? 3 : 1) * dt) { if (worked) { ai.counterOnSling = R.time + 25; ai.counterKind = cw.kind; ai.counterFrom = R.time; } else goCounter(cw.kind); }
      }
      if (MV && ai.counterOnSling) {
        if (R.time > ai.counterOnSling) ai.counterOnSling = 0;
        else if (!gate && team.lastSling && team.lastSling.t > ai.counterFrom && r.effort < 0.3 && !ai.swing) goCounter(ai.counterKind);
      }
      // launch an attack for a lap?
      const PH = MV && R.opts.phases;
      // the race has a shape: everyone has a go early to sort out a pecking order, and in the last quarter the teams with most left go after the tired ones
      let rate = 0.0016 * ai.aggr * (R.opts.posture ? ai.attMul || 1 : 1);
      const SC = R.event === 'scratch';
      if (SC) rate *= lapsToGo <= 6 ? (r.type === 'R' ? 9 : 1.5) : 0.25;
      else if (PH) { if (R.lapsDone < 10) rate *= 3; else if (lastQ) rate *= (2 + 3 * (1 - R.avgReserve / 100)) * clamp(1 + (r.reserve - R.avgReserve) / 15, 0.3, 2.5); }
      if (!ai.swing && toSprint > (SC ? 1.7 : PH ? 2 : 3.5) * LAP && R.lapsDone >= (PH ? 1 : 2) && lapsToGo > (SC ? 1 : MV ? 6 : 7) && r.reserve > (R.opts.tank ? need(R) : PH ? (lastQ ? 35 : 45) : 55) && r.effort < 0.3 && !busy() && !gate) {
        if (R.rng() < rate * dt) {
          ai.mode = 'attack'; ai.attackT = 0; ai.attackLapGain = team.lapGain; ai.bestLead = undefined; ai.bestT = 0; ai.attacks = (ai.attacks || 0) + 1;
          if (MV) recruit(R);
          log(R, 'ATTACK: team ' + team.num + ' (' + r.name + ') goes for a lap', 'info');
          headline(R, 'attack', who(R, team) + ' is trying to take a lap!');
        }
      }
    }
    if (pass) tgtH = pickLane(act, r, ai.tgtH);
    ai.tgtH = tgtH; r.targetH = tgtH; r.throttle = thr; ai.lastS = r.s;

    // relay planning
    const p = partnerOf(r);
    if (p.role === 'rest' && team.relay.state === 'idle') {
      let want = R.time >= ai.changeAt;
      if (toSprint < 4 * LAP && toSprint > 1.3 * LAP && r.type === 'R') want = true;
      if (toSprint < 3.2 * LAP && r.type === 'S') want = false;
      if (toSprint < 250) want = false;
      if (p.reserve < 8 && r.reserve > 20) want = false;
      team.relay.called = want;
    }
  }

  // ---------- physics for the rider in play ----------
  function physicsActive(R, r, dt, act, input) {
    const p = r.par; r.rode = true;
    const cond = 0.72 + 0.28 * Math.sqrt(clamp(r.reserve, 0, 100) / 100);
    const pThr = p.pThr * cond, pHold = p.pHold * cond, pPeak = p.pPeak * cond;
    let red = r.draftRed;
    if (r.slingT > 0) { r.slingT -= dt; red = Math.max(red, r.slingRed * Math.min(1, r.slingT / 2.5)); }
    let dragMul = 1 - red;
    if (red < 0.02) dragMul *= p.ttDrag;
    let thr = clamp(r.throttle, 0, 1.3);
    if (r.blown) thr = Math.min(thr, R.tt ? Math.max(1.0, 1.3 - 0.04 * (R.time - (r.blownAt || R.time))) : (p.jumpT !== undefined && R.opts.jump && r.blownSpr && r.effort > 0.7 ? p.fadeCap : R.blownCap || 0.92));   // in a time trial the legs fade, they do not fall off a cliff
    // two-part sprint: once the jump store has been emptied there is no jump until it is full again; the ordinary sprint is always there.
    // (opts.jumpStrict, a test option: the sprint in hand may carry on, but when it stops there is no sprint at all until the store is full)
    if (r.jumpLock) { if (!r.sprint || r.blown) r.lockLive = false; } else r.lockLive = true;
    const sprinting = r.sprint && !r.blown && !(R.opts.jumpStrict && r.jumpLock && !r.lockLive);
    let Preq;
    if (sprinting) {
      const jumping = !!p.jumpT && (r.jump === undefined ? 1 : r.jump) > 0 && !r.jumpLock;
      const vS = jumping ? p.vSpr : p.vTop, pk = jumping || !p.jumpT ? pPeak : p.pPeak0 * cond, v0 = 0.88 * vS, pS = pHold * (vS / p.vTop) ** 3;
      Preq = r.v < v0 ? pk : r.v < vS ? pk + (pS - pk) * (r.v - v0) / (vS - v0) : pS;
      r.jumpOn = jumping;
    } else Preq = thr * pThr;
    let a = (Preq - KD * dragMul * r.v ** 3) / (MASS * Math.max(r.v, 3));
    if (!sprinting && thr <= 0.02) a -= 1.2;         // back-pedal
    if (r.wobbleT > 0) { a -= 0.8; r.wobbleT -= dt; }
    let vNew = Math.max(2, r.v + a * dt);
    let Pused = Preq;
    r.blocked = false;
    // slingshot: wind up on a wheel with power in hand, then pull out from behind it to keep its draft for 4 s, with a kick.
    // It only fires when the rider moves out themselves, just clear of the wheel (a wheel that peels off gives nothing: that test is on who is moving, not on the distance), and it cannot be wound up again for 4 s after it ends.
    {
      const Lw = r.nb.lead, OLD = R.opts.oldKick;
      if (r.kickCd > 0) r.kickCd -= dt;
      if (Lw && r.nb.leadGap < 3 && r.draftRed > 0.15) {
        r.charge = Preq >= 1.1 * Lw.pUsed && !(r.kickCd > 0) ? Math.min(1, r.charge + dt / 1.5) : Math.max(0, r.charge - dt);
        r.wheel = Lw; r.wheelRed = r.draftRed;
      } else {
        const wl = r.wheel; let keep = false;
        if (wl && wl.role === 'active' && r.charge > 0.15 && Preq >= 1.1 * wl.pUsed) {
          const d = sd(r, wl), side = (r.h - wl.h) * W;
          if (d > -1 && d < 6 && Math.abs(side) >= BIKE_WID) {
            const person = r.team.isPlayer && !R.opts.autopilot && !r.follow;
            const mine = side * r.latV > 0 && Math.abs(r.latV) > (person ? 0.3 : 0.1);   // am I the one moving away from the wheel?
            if (OLD || (mine && Math.abs(side) >= (person ? R.opts.kickOut || KICK_OUT : KICK_OUT_AI))) {     // computer riders change line in steps of 0.8 m, so one full step counts for them
              r.slingT = 4; r.slingRed = r.wheelRed; vNew += (OLD ? 1.2 : KICK_V) * r.charge; r.slingshots++; if (!OLD) { r.kickCd = 8; r.charge = 0; }
              if (r.team.isPlayer && !R.opts.autopilot) log(R, 'Slingshot off ' + wl.name + "'s wheel", 'good');
            } else keep = mine;                                                         // on the way out: the charge holds until the move is made
          }
        }
        if (keep) r.charge = Math.max(0, r.charge - 0.5 * dt); else { r.wheel = null; r.charge = Math.max(0, r.charge - 2 * dt); }
      }
    }
    // sitting on a wheel: ease off rather than run into it
    const L = r.nb.lead;
    if (L && L.role === 'active') {
      const g = r.nb.leadGap;
      const gw = (r.gapWant || 0.25) + roomFor(R, r, L);
      const vAllow = g >= gw ? L.v + Math.sqrt(2 * 2.5 * (g - gw)) : L.v - Math.min(0.35, (gw - g) * 0.5);   // inside the wanted gap: ease back to open it
      if (vNew > vAllow) {
        if (g < 0.25 && r.v - L.v > 1.2) { contact(R, r, L, 'rear', (r.v - L.v) / 3); vNew = Math.min(vNew, L.v - 0.3); }
        else vNew = Math.max(vAllow, r.v - 4 * dt);
        r.blocked = true;
        Pused = Math.min(Preq, KD * dragMul * vNew ** 3);
      }
    }
    if (r.role !== 'active') return;                 // crashed during contact
    // lateral movement
    let latT;
    const human = r.team.isPlayer && !R.opts.autopilot && !r.follow;
    if (human) {
      latT = (input.steer || 0) * 2.4;
      if (!input.steer) {
        let best = null, bd = 9;
        for (const k in LANE) { const d = LANE[k] - r.h; if (Math.abs(d) < bd) { bd = Math.abs(d); best = d; } }
        latT = bd < 0.06 ? clamp(best * W * 3, -0.5, 0.5) : 0;
      }
    } else latT = clamp((r.targetH - r.h) * W * 3, -0.95, 0.95);
    r.latV += clamp(latT - r.latV, -8 * dt, 8 * dt);
    let newH = clamp(r.h + r.latV * dt / W, 0.02, 0.98);
    if (newH !== r.h) {
      for (const o of act) {
        if (o === r || o.role !== 'active') continue;
        if (Math.abs(R.opts.sideFix ? sd0(r, o) : sd(r, o)) < BIKE_LEN) {
          const cur = (o.h - r.h) * W, nw = (o.h - newH) * W;
          if (Math.abs(nw) < BIKE_WID && Math.abs(nw) < Math.abs(cur)) {
            const side = cur >= 0 ? 1 : -1;
            newH = Math.abs(cur) >= BIKE_WID ? o.h - side * BIKE_WID / W : r.h;
            const rel = Math.abs(r.latV - o.latV);
            if (rel > 1.0) contact(R, r, o, 'side', rel / 2.4);
            r.latV = 0; r.blocked = true;
            if (r.role !== 'active') return;
          }
        }
      }
      newH = clamp(newH, 0.02, 0.98);
      const dh = newH - r.h;
      if (dh < 0) {
        const bend = isBend(r.s), v0 = vNew;
        vNew = Math.sqrt(vNew * vNew + 2 * G * -dh * (bend ? BANK_BEND : BANK_STRAIGHT) * p.dive);
        if (r.diveT <= 0) r.diveBoost = 0;
        r.diveBoost += vNew - v0; r.diveT = 1.2; r.diveBend = bend;
      } else vNew = Math.sqrt(Math.max(vNew * vNew - 2 * G * dh * BANK_CLIMB, 9));
    }
    if (r.diveT > 0) r.diveT -= dt;
    r.h = newH; r.v = vNew;
    r.dist += r.v * pathFactor(r.s, r.h) * dt;
    r.s = mod(r.dist, LAP);
    // energy
    const x = Pused / pThr;
    r.pUsed = Pused; r.intensity = x; r.cond = cond;
    if (x > 1.001) {
      const xMax = sprinting ? Math.max(Preq / pThr, 1.01) : 1.3;
      const full = sprinting ? 1 : 0.5 * (R.fillMul || 1);
      r.effort += dt / (sprinting && p.sprT ? p.sprT : p.burstT) * full * clamp((x - 1) / (xMax - 1), 0, 1) * (sprinting && r.jumpOn ? 0 : 1);      // the jump costs no red bar
    } else {
      r.effort -= dt / p.drainT * (0.15 + 0.85 * (1 - clamp(x, 0, 1)));
    }
    if (p.jumpT) {
      if (r.jump === undefined) r.jump = 1;
      if (sprinting && !r.jumpLock) { r.jump = Math.max(0, r.jump - dt / p.jumpT); if (r.jump <= 0) r.jumpLock = true; }
      else if (!sprinting) { r.jump = Math.min(1, r.jump + dt / p.jumpRec); if (r.jump >= 1) r.jumpLock = false; }
    }
    r.leading = r.draftRed < 0.05 && r.nb.behind >= 2 && x >= 0.7;
    // being on the front is simply being in the wind: no extra red bar for it (the old front-of-the-group charge survives only as a test option)
    if (r.leading && R.opts.leadTax) r.effort += dt / 45 + (x <= 1.001 ? dt / p.drainT * (0.15 + 0.85 * (1 - clamp(x, 0, 1))) : 0);
    r.effort = clamp(r.effort, 0, 1);
    if (r.effort >= 1) { if (!r.blown) { r.blownAt = R.time; r.blownSpr = !!r.sprint; } r.blown = true; }
    else if (r.blown && r.effort < 0.5) r.blown = false;
    const xr = Math.min(x, 2.5);
    r.reserve = Math.max(0, r.reserve - dt * 100 / p.reserveT * (xr <= 1 ? R.baseDrain * xr * xr : R.baseDrain + (R.reserveHard || 1) * (xr * xr - 1)));   // the part above threshold can be made dearer
    if (r.contactCd > 0) r.contactCd -= dt;
  }
  function resolveOverlaps(act) {
    for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
      const a = act[i], b = act[j];
      if (a.role !== 'active' || b.role !== 'active') continue;
      if (Math.abs(a.h - b.h) * W >= BIKE_WID * 0.9) continue;
      const d = sd(a, b);                 // b ahead of a => +
      if (Math.abs(d) >= BIKE_LEN) continue;
      const rear = d >= 0 ? a : b, front = d >= 0 ? b : a;
      const push = BIKE_LEN - Math.abs(d) + 0.02;
      rear.dist -= push; rear.s = mod(rear.dist, LAP); rear.v = Math.min(rear.v, front.v);
      rear.team.lastDist = Math.min(rear.team.lastDist, rear.dist);
    }
  }

  // ---------- one tick ----------
  function step(R, dt, input) {
    if (R.finished) return;
    input = input || {};
    R.time += dt;
    const act = R.riders.filter(r => r.role === 'active');
    computeNeighbours(R, act);
    const neutral = R.time < 0;      // countdown: everyone rolls round in line at 80%, nothing can be done yet
    if (neutral) { for (const team of R.teams) if (team.active) { const r = team.active; r.throttle = 0.8; r.sprint = false; r.targetH = LANE.sprint; } input = {}; }
    else if (R.lab) labTactics(R); else if (R.tt || R.practice) {} else if (R.elim) elimTactics(R); else if (R.opts.moves) moveTactics(R); else updateTactics(R);
    if (!neutral) { const f = (R.bunchOrder && R.bunchOrder[0]) || null; if (f !== R.ldr) { R.ldr = f; R.ldrT = 0; } else R.ldrT = (R.ldrT || 0) + dt; }   // how long the same rider has led the bunch
    const tin = t => (input.byTeam && input.byTeam[t.num]) || input;   // head to head: each human team has its own controls
    for (const team of R.teams) {
      if (neutral) break;
      if (team.out || !team.active) continue;
      if (team.isPlayer && !R.opts.autopilot) {
        const r = team.active, inp = tin(team);
        r.throttle = clamp(r.throttle + (inp.throttleDelta || 0), 0, 1.3);
        r.sprint = !!inp.sprint;
        if (inp.callToggle) { team.relay.called = !team.relay.called; log(R, team.relay.called ? 'Change called — partner will drop in on the next pass' : 'Change cancelled', 'info'); }
      } else if (R.lab) labAI(R, team, dt, act); else if (R.tt) ttAI(R, team, dt, act); else if (R.elim) elimAI(R, team, dt, act); else aiTeam(R, team, dt, act);
    }
    if (R.tt) for (const team of R.teams) { if (team.out) continue; const f = team.ttRider; if (f && f.follow && f.role === 'active') ttFollow(R, f); ttWind(R, team, dt, tin(team)); }
    if (!neutral) for (const team of R.teams) if (!team.out) relayUpdate(R, team, dt, tin(team));
    const act2 = R.riders.filter(r => r.role === 'active');
    if (R.opts.sideFix) for (const r of act2) r.s0 = r.s;
    for (const r of act2) if (r.role === 'active') physicsActive(R, r, dt, act2, tin(r.team));
    resolveOverlaps(act2);
    for (const r of R.riders) {
      if (r.role === 'rest') restKinematics(r, dt, R, tin(r.team));
      else if (r.role === 'down') {
        r.downT -= dt;
        if (r.downT <= 0) {
          const team = r.team;
          r.v = 8; r.h = 0.9; r.targetH = LANE.relay; r.targetV = REST_V; r.effort = 0; r.blown = false;
          if (!team.active && !team.out) { r.role = 'active'; r.dist = team.waitDist; r.s = mod(r.dist, LAP); r.targetH = LANE.sprint; team.active = r; team.lastDist = r.dist; }
          else r.role = 'rest';
          if (team.isPlayer) log(R, r.name + ' is back on the track', 'info');
        }
      }
    }
    if (R.finished) return;

    // ----- race state: laps, sprints, lap gains -----
    let live = R.teams.filter(t => !t.out && t.active);
    if (!live.length) return;
    const dists = live.map(t => t.active.dist).sort((a, b) => a - b);
    const median = dists.length % 2 ? dists[(dists.length - 1) / 2] : (dists[dists.length / 2 - 1] + dists[dists.length / 2]) / 2;
    R.median = median;
    const frontNorm = dists[dists.length - 1];
    R.frontNorm = frontNorm;
    const newLaps = Math.max(R.lapsDone, Math.floor(frontNorm / LAP));
    if (R.timed && R.time >= R.clock) {
      // time is up: the lap in progress is completed, then the closing laps, with a sprint every 10 and the last one double
      R.timed = false;
      const from = R.lapsDone + 1, keep = R.toSprint < 3 * LAP ? [R.nextSprintLap] : [], sl = keep.slice();
      for (let k = 10; k <= R.endLaps; k += 10) if (!sl.includes(from + k)) sl.push(from + k);
      R.laps = from + R.endLaps; R.sprintLaps = sl; R.nextSprintLap = sl[0];
      log(R, 'Time is up: ' + R.endLaps + ' laps to go', 'warn'); headline(R, 'sprint', 'Time is up — ' + R.endLaps + ' laps to go');
    }
    if (newLaps > R.lapsDone) {
      R.lapsDone = newLaps;
      if (R.timed && R.time > 20) R.laps = Math.round(newLaps + (R.clock - R.time) / (R.time / newLaps)) + R.endLaps;   // keep the estimate of the finish honest
      if (R.sprintLaps.includes(newLaps)) {
        const final = !R.timed && newLaps === R.laps;
        R.sprint = { lap: newLaps, order: [], t: 0, final };
        const idx = R.sprintLaps.indexOf(newLaps);
        R.nextSprintLap = R.sprintLaps[Math.min(idx + 1, R.sprintLaps.length - 1)];
      }
    }
    R.toSprint = Math.max(0, R.nextSprintLap * LAP - frontNorm);
    if (R.tt && R.time > 150 && !R.finished) { R.finished = true; R.over = 'finish'; }
    if (R.tt && !R.finished) {
      // the stopwatch runs on the timed rider's own wheel: it starts when that wheel reaches the start line, whether or not they have been released yet
      const T = R.tt, tm = R.teams.find(t => t.num === T.team), f = tm && tm.ttRider;
      if (f && f.role === 'active') {
        if (T.t0 === null && f.dist >= 0) { T.t0 = R.time - f.dist / Math.max(1, f.v); headline(R, 'sprint', 'The clock is running'); }
        if (T.t0 !== null) {
          T.n = Math.min(T.laps, Math.floor(f.dist / LAP)); if (T.phase === 'runin') T.phase = 'timed';
          if (f.dist >= T.laps * LAP) { T.time = R.time - (f.dist - T.laps * LAP) / Math.max(1, f.v) - T.t0; T.phase = 'done'; R.finished = true; R.over = 'finish'; }
        }
      }
    }
    // ----- the elimination judge -----
    if (R.elim && !R.finished) {
      const E = R.elim, inRace = R.teams.filter(t => !E.order.includes(t.num) && !t.out);
      if (!E.final) {
        const line = E.nextLap * LAP, notYet = inRace.filter(t => !(t.active && t.active.dist >= line));
        if (inRace.length > 2 && notYet.length <= 1 && inRace.some(t => t.active && t.active.dist >= line)) {
          const goes = notYet[0] || inRace.filter(t => t.active).sort((a, b) => a.active.dist - b.active.dist)[0];
          E.order.push(goes.num); goes.elimOut = true;
          log(R, 'ELIMINATED: team ' + goes.num + ' (' + goes.name + ') — ' + (inRace.length - 1) + ' left', goes.isPlayer ? 'warn' : 'info');
          headline(R, isYou(R, goes) ? 'crash' : 'end', who(R, goes) + (isYou(R, goes) ? ' are' : ' is') + ' eliminated — ' + (inRace.length - 1) + ' left');
          if (goes.active) goes.active.role = 'off'; for (const x of goes.riders) if (x.role === 'rest') x.role = 'off';
          goes.active = null; goes.out = true; goes.relay.state = 'idle'; goes.relay.called = false; goes.qte = null; if (R.qte && R.qte.team === goes) R.qte = null;
          if (inRace.length - 1 <= 2) { E.final = true; E.finishLap = E.nextLap + 2; R.nextSprintLap = E.finishLap; headline(R, 'sprint', 'Two left: they sprint for it in two laps'); }
          else { E.nextLap += E.every; R.nextSprintLap = E.nextLap; }
        } else if (inRace.length <= 2 && !E.final) { E.final = true; E.finishLap = E.nextLap; R.nextSprintLap = E.finishLap; }
      } else {
        const over = inRace.filter(t => t.active && t.active.dist >= E.finishLap * LAP).sort((a, b) => b.active.dist - a.active.dist);
        if (over.length || !inRace.some(t => t.active)) {
          const rest = inRace.filter(t => !over.includes(t)).sort((a, b) => (b.active ? b.active.dist : -1e9) - (a.active ? a.active.dist : -1e9));
          E.result = over.concat(rest).map(t => t.num);
          if (over[0]) headline(R, 'lap', who(R, over[0]) + ' ' + (isYou(R, over[0]) ? 'win' : 'wins') + ' the ' + (R.solo ? 'elimination' : 'team elimination'));
          R.finished = true; R.over = 'finish';
        }
      }
    }
    live = live.filter(t => !t.out && t.active); if (!live.length) return;
    // line crossings
    const crossers = [];
    for (const t of live) {
      const d = t.active.dist;
      if (Math.floor(d / LAP) > Math.floor(t.lastDist / LAP)) {
        crossers.push([t, mod(d, LAP)]);
      }
      t.lastDist = d;
    }
    if (R.sprint) {
      crossers.sort((a, b) => b[1] - a[1]);
      for (const [t] of crossers) {
        if (R.sprint.order.length < 4 && !R.sprint.order.includes(t)) {
          const pts = R.sprintPts[R.sprint.order.length] * (R.sprint.final ? 2 : 1);
          t.points += pts; R.sprint.order.push(t);
          if (t.isPlayer) log(R, 'Sprint lap ' + R.sprint.lap + ': you take ' + ordinal(R.sprint.order.length) + ' (+' + pts + ')', 'good');
        }
      }
      R.sprint.t += dt;
      if (R.sprint.order.length >= 4 || R.sprint.t > 12) {
        log(R, 'Sprint lap ' + R.sprint.lap + ': ' + R.sprint.order.map((t, i) => (i + 1) + '. team ' + t.num).join(', '), 'info');
        if (R.sprint.order.length) headline(R, 'sprint', (R.sprint.final ? 'Final sprint: ' : 'Sprint, lap ' + R.sprint.lap + ': ') + R.sprint.order.slice(0, 3).map((t, i) => ['1st ', '2nd ', '3rd '][i] + who(R, t)).join(', '));
        R.sprintResults.push({ lap: R.sprint.lap, order: R.sprint.order.map(t => t.num) });
        if (R.sprint.final) { R.finished = true; R.over = 'finish'; R.finishDist = {}; for (const t of R.teams) R.finishDist[t.num] = t.active ? t.active.dist : -1e9; R.finishOrder = R.sprint.order.map(t => t.num); }
        R.sprint = null;
      }
    }
    // lap gains / losses against the main field
    let away = false;
    // the benchmark for laps is the largest bunch on the track (the leading one if two are the same size):
    // a lap is gained on reaching its last rider, and lost on being caught from behind by its first rider
    let bTail = 0, bFront = 0;
    if (R.opts.moves) {
      const od = live.slice().sort((a, b) => b.active.dist - a.active.dist);
      const cl = []; let cur = [od[0]];
      for (let i = 1; i <= od.length; i++) {
        if (i < od.length && od[i - 1].active.dist - od[i].active.dist <= 15) cur.push(od[i]);
        else { cl.push(cur); cur = i < od.length ? [od[i]] : []; }
      }
      let biggest = cl[0]; for (const c of cl) if (c.length > biggest.length) biggest = c;        // leading group wins a tie
      // stay with the bunch being tracked until another group is clearly larger for a few seconds
      let best = biggest;
      if (R.mainIds) {
        let keep = null, ov = 0;
        for (const c of cl) { const n = c.filter(t => R.mainIds.has(t.num)).length; if (n > ov) { ov = n; keep = c; } }
        if (keep && keep !== biggest) {
          if (biggest.length >= keep.length + 2) R.mainSwitchT = (R.mainSwitchT || 0) + dt; else R.mainSwitchT = 0;
          if (R.mainSwitchT < 5) best = keep; else R.mainSwitchT = 0;
        } else R.mainSwitchT = 0;
      }
      R.mainIds = new Set(best.map(t => t.num));
      bFront = best[0].active.dist; bTail = best[best.length - 1].active.dist;
      R.mainBunch = best; R.mainFront = bFront; R.mainTail = bTail;
    }
    for (const t of live) {
      if (R.lab || R.elim || R.tt || R.practice) break;
      const diff = t.active.dist - median;
      if (R.opts.moves ? t.active.dist - LAP >= bTail - 2.5 : diff > LAP - 12) {   // on the back wheel of the main bunch: that is the lap
        t.lapGain++; t.points += (R.lapPts !== undefined ? R.lapPts : LAP_PTS); t.active.dist -= LAP; t.lastDist -= LAP;
        log(R, 'LAP GAINED: team ' + t.num + ' (' + t.name + ') +' + LAP_PTS + ' pts', t.isPlayer ? 'good' : 'info');
        headline(R, 'lap', who(R, t) + ' ' + have(R, [t]) + ' taken a lap!');
      } else if (R.opts.moves ? bFront - LAP >= t.active.dist - 2.5 : diff < -(LAP - 12)) {
        t.lapGain--; t.active.dist += LAP; t.lastDist += LAP;
        log(R, 'Lap lost: team ' + t.num + ' (' + t.name + ')', t.isPlayer ? 'warn' : 'info');
        headline(R, 'crash', who(R, t) + ' ' + have(R, [t]) + ' lost a lap');
      } else if (diff > 20 && diff < LAP - 40) away = true;
    }
    R.anyAway = away;
  }
  const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n > 3 ? 0 : n]);

  function standings(R) {
    return R.teams.slice().sort((a, b) => (a.out - b.out) || (b.lapGain - a.lapGain) || (b.points - a.points) || (a.num - b.num));
  }
  // order on the road among teams (by normalised distance)
  function roadOrder(R) {
    return R.teams.filter(t => !t.out && t.active).sort((a, b) => b.active.dist - a.active.dist);
  }
  function fatigueGain(r) {
    const used = Math.max(0, r.startReserve - r.reserve);
    return used * (0.25 - 0.15 * r.stats.resil / 100) + (r.crashFat || 0);
  }

  // ---------- the door for layers on top (the Six-Day Manager) ----------
  // A layer may set plugins.create to wrap race creation: plugins.create(opts, create) returns a race made by create(opts),
  // which it may then dress (names, stats, field). With no plugin set, nothing changes. Bump API when anything a layer
  // relies on changes shape: createRace, step, eventResult, derive, R.teams[].ai (aggr, attMul, contest), R.sprintResults, R.moveLog.
  const API = 1, plugins = { create: null };
  const createRaceFront = o => plugins.create ? plugins.create(o, createRace) : createRace(o);
  return { RELAY_DEF, EVENTS, eventResult, sixNew, sixProgramme, sixCurrent, sixOpts, sixApply, sixRanking, createLab, moveCommitment, isBend, LAP, W, R_BEND, STRAIGHT, LANE, BIKE_LEN, BIKE_WID, STAT_KEYS, STAT_NAMES, PLAYER_TEAM, derive, API, plugins, createRace: createRaceFront, step, standings, roadOrder, posXY, pathFactor, partnerOf, fatigueGain, mod, sd };
})();
if (typeof module !== 'undefined') module.exports = SIM;


;(typeof window !== "undefined" ? window : globalThis).SIM = SIM;
