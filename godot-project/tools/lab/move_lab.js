// Working in a move with the player: the test bench (stage 0 baseline and the later stages).
// A scripted player joins a move of one, two or three computer riders and then rides one of four plans. Nothing in the engine is changed.
//   node tools/lab/move_lab.js one '{"event":"points","stand":"level","n":2,"plan":"worker","seed":3,"verbose":true}'
//   node tools/lab/move_lab.js run OUT.jsonl [races a cell = 40] [shard i] [of k] ['{"opts":{...engine options...}}']
//   node tools/lab/move_report.js OUT.jsonl [more.jsonl]      the tables
// How a race is set up (the harness's choices, not the engine's):
//   - the Godot version's rules (bridge.js RULES, two-part sprint on), crashes off; Madison of 20 minutes + 50 laps, points race of 50 laps;
//   - standings: 'lead' the player a lap up on everyone, 'level' all level, 'down' the player a lap down on everyone;
//   - the player sits in the bunch. From lap 2, with at least four and a half laps to the next sprint and nobody up the road, the move is
//     STAGED: the n computer riders nearest the player (with enough in the tank by the engine's own test for an attack) and the player are set
//     down 25 m clear of the bunch in single file, the player on the last wheel, every red bar at 40% as after a jump. Letting a move of four
//     form by itself from the middle of the bunch was tried first: it came off too seldom to fill a cell;
//   - no other computer team may attack or get across, before the move or while it lives (they are put back in the bunch at once), so the
//     move goes from a quiet bunch and a cell keeps its size;
//   - the record stops when the player's move is settled (lap, caught, dropped ...).
// Plans: worker (8 s turns at move pace, swing off, drop to the back), sitter (never leads), half (one turn in two), puller (leads until blown),
//        auto (the player's team is ridden by the computer: the all-computer reference for a move of n + 1).
// On a wheel the scripted player lets a computer rider who is dropping back into the line ahead of them, as a person would. '{"rigid":true}' as
// the last argument of 'run' (or in the case for 'one') makes the player hold the wheel regardless, which blocks the computer riders' rotation.
// '{"patient":true}' makes a player who works wait 18 s a companion (a whole round of turns) before going over the top, in place of 10 s: a rider who
// trusts the rotation to bring them to the front (for the stage 1 option 'rota'). '{"member":true}' is both of those from a rider's first turn on the
// front until they next refuse one, and neither before or after: with 'rota' a rider who is taking turns is in the rotation, so they hold the wheel
// and the riders coming off a turn drop in behind them; a rider who is not lets the others in ahead, as today.
const path = require('path'), fs = require('fs');
const SIM = require(process.env.SIM_JS || path.join(__dirname, '..', '..', 'web', 'sim.js'));      // SIM_JS: another copy of the engine to try
const RULES = { rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
const DT = 0.025, LANE = SIM.LANE.sprint, W = SIM.W, BL = SIM.BIKE_LEN, KEY = 0.0125;
const PLANS = ['worker', 'half', 'puller', 'sitter', 'auto'], EVENTS = ['madison', 'points'], STANDS = ['lead', 'level', 'down'], SIZES = [1, 2, 3];
const TURN = 8, GIVE_UP = 420;

function runOne(c) {
  const auto = c.plan === 'auto';
  const o = Object.assign({ crashes: false, startRider: 'R', seed: c.seed, jump: true, event: c.event, autopilot: auto }, RULES, c.event === 'madison' ? { minutes: 20 } : {}, c.opts || {});
  const lapsOf = c.stand === 'lead' ? 1 : c.stand === 'down' ? -1 : 0;
  if (c.event === 'madison') o.standings = Array.from({ length: 12 }, (_, i) => ({ laps: i === 6 ? lapsOf : 0, points: 0 }));
  const R = SIM.createRace(o), P = R.player;
  if (c.event !== 'madison') { P.lapGain += lapsOf; P.points += 20 * lapsOf; }       // one-rider events count the race's own table: a lap already won or lost in this race
  const S = { phase: 'bunch', sub: 'wheel', subT: 0, sinceTurn: 0, turns: 0, nextChange: 25 + (c.seed % 7), vRef: null, refT: 0 };
  const M = { frontT: 0, mateFrontT: 0, noFrontT: 0, round: 0, pinT: 0, pinN: 0, heldT: 0, heldN: 0, boxT: 0, boxN: 0, through: 0, throughFail: 0, aloneT: 0, dist: 0, stallT: 0, yieldT: 0, roundT: 0, roundN: 0, noTaker: 0, turns: 0, turnT: 0, rejoin: [], changes: 0, maxLead: 0, pinWheelT: 0, pinWheelN: 0, pinSideT: 0, pinSideN: 0, cp: [], lineT: 0, sitT: 0, missN: 0 };
  let pinWRun = 0, pinSRun = 0, head0 = 0, chosen = [], trigT = null, mv0 = null, d0 = 0, lap0 = null, outcome = null, entry = null, pinRun = 0, heldRun = 0, boxRun = 0, tryRun = 0, offAt = null, lostT = 0, wasAhead = {}, logN = 0, log0 = 0, tries = 0, trigLap = null, home = false, mateLap = null, endSnap = null;
  const going = t => t.ai.mode === 'attack' || t.ai.mode === 'follow' || t.ai.mode === 'move';
  const say = (...a) => { if (c.verbose) console.log(R.time.toFixed(1).padStart(6), ...a); };
  const snap = () => { const a = P.active, ms = chosen.filter(t => t.active);
    const tank = t => t.riders.filter(r => r.role === 'active' || r.role === 'rest').reduce((s, r, _, arr) => s + r.reserve / arr.length, 0);
    return { red: a ? a.effort : null, tank: tank(P), mRed: ms.length ? ms.reduce((s, t) => s + t.active.effort, 0) / ms.length : null, mTank: ms.length ? ms.reduce((s, t) => s + tank(t), 0) / ms.length : null }; };

  function input() {
    const a = P.active, inp = { steer: 0, throttleDelta: 0, sprint: false };
    const thr = to => { inp.throttleDelta = a.throttle < to - 0.006 ? KEY : a.throttle > to + 0.006 ? -KEY : 0; };
    const lane = to => { inp.steer = a.h < to - 0.012 ? 1 : a.h > to + 0.012 ? -1 : 0; };
    // the Madison's changes: called about as often as a computer team calls them, timed for a "good" sling
    if (!R.solo) {
      const q = P.qte;
      if (q) { if (q.t >= q.ideal - (q.perfectHalf + q.goodHalf) / 2) { inp.slingPress = true; M.changes += S.phase === 'move' ? 1 : 0; S.nextChange = R.time + 27; } }
      else if (P.relay.state === 'idle' && !P.relay.called && R.time >= S.nextChange && SIM.partnerOf(a).role === 'rest' && !(S.sub === 'through' || S.sub === 'off' || S.sub === 'down')) inp.callToggle = true;
    }
    const L = a.nb.lead, gap = a.nb.leadGap;
    const mem = c.member && S.inRota, rigid = c.rigid || mem, patient = c.patient || mem;      // 'member': a rider who is taking turns holds the wheel and trusts the rotation; one who is not lets the others in
    const follow = () => { lane(LANE); thr(!L || gap > 3 ? 1.3 : gap > 1 ? 1.2 : 1.05); if (L && gap > 5 && a.v < L.v + 0.3 && !a.blown && a.effort < 0.7) inp.sprint = true;
      // good manners: a computer rider coming back down the outside after its turn is let into the line ahead of the player ('rigid' switches this off)
      if (!rigid && S.phase === 'move') { const d = chosen.find(t => t.active && t.ai.pl && t.ai.pl.state === 'drop' && t.active.h > LANE + 0.04 && t.active.dist - a.dist > -BL - 0.5 && t.active.dist - a.dist < 4);
        if (d && d.active.dist - a.dist < BL + 0.4) { thr(0.85); inp.sprint = false; M.yieldT += DT; } } };
    if (S.phase === 'bunch') { lane(LANE); thr(!L || gap > 8 ? 0.9 : gap > 2.5 ? 1.1 : 1.0); return inp; }       // in the wheels; on the front, ease until somebody comes by
    const mates = chosen.filter(t => t.active && (going(t) || t.ai.mode === "home") && Math.abs(t.active.dist - a.dist) < 25).map(t => t.active);
    if (S.phase === 'go') {
      // get on the last of the riders who are going and stay there until the move is clear
      const ahead = mates.filter(m => m.dist > a.dist - 0.5), tail = ahead.length ? ahead.reduce((x, m) => m.dist < x.dist ? m : x) : null;
      if (!tail) { lane(LANE); thr(1.05); return inp; }
      const g = tail.dist - a.dist - BL;
      inp.steer = Math.abs(a.h - tail.h) < 0.012 ? 0 : a.h < tail.h ? 1 : -1; thr(g > 1 ? 1.3 : 1.15); if (g > 2.2 && !a.blown && a.effort < 0.75) inp.sprint = true;
      return inp;
    }
    // ----- in the move (or riding a conceded lap home) -----
    if (!mates.length) { lane(LANE); thr(c.plan === 'sitter' ? 0.85 : a.blown || a.effort > 0.85 ? 1.0 : 1.15); S.sub = 'wheel'; S.subT = 0; return inp; }       // nobody left with the player
    const front = Math.max(...mates.map(m => m.dist)), tailD = Math.min(...mates.map(m => m.dist));
    const leading = a.dist > front + 0.3, onLine = Math.abs(a.h - LANE) < 0.1 / 1;
    const mateLead = !leading ? mates.find(m => m.dist === front) : null;
    if (mateLead && Math.abs(mateLead.h - LANE) < 0.1) { S.refT += DT; S.vRef = S.vRef === null ? mateLead.v : S.vRef + (mateLead.v - S.vRef) * DT / 5; }
    S.subT += DT; if (S.sub !== 'turn') S.sinceTurn += DT;
    const go = s => { say('  player:', S.sub, '->', s, '| red', Math.round(a.effort * 100), 'v', (a.v * 3.6).toFixed(1), 'h', a.h.toFixed(2), 'lead', leading); S.sub = s; S.subT = 0; };
    const works = c.plan !== 'sitter';
    if (S.sub === 'wheel') {
      follow();
      if (leading && onLine) {
        // put on the front: lead, or refuse
        S.turns++; S.noT = false;
        const lead = works && !(c.plan === 'half' && S.turns % 2 === 0) && !a.blown && a.effort < 0.85;
        if (lead) { M.turns++; S.inRota = true; go('turn'); } else { offAt = R.time; S.inRota = false; go('off'); }
      } else if (works && !a.blown && a.effort < 0.5 && S.sinceTurn >= (patient ? 18 : 10) * mates.length && S.subT > 3 && !(c.plan === 'half' && (S.turns + 1) % 2 === 0)) { M.through++; go('through'); }
    } else if (S.sub === 'through') {
      // nobody has let the player through for a while: over the top of the riders ahead and down onto the front. Given up after 8 s, or if it is costing too much
      const clear = a.dist > front + BL + 0.6;
      lane(clear ? LANE : Math.max(LANE + 0.16, 0.26)); thr(1.3); if (S.subT > 1 && !clear && !a.blown && a.effort < 0.75) inp.sprint = true;
      if (leading && onLine) { S.turns++; M.turns++; S.noT = false; S.inRota = true; go('turn'); }
      else if (!clear && (S.subT > 8 || a.blown || a.effort > 0.8)) { M.throughFail++; S.sinceTurn = 0; go(a.dist < tailD - BL - 0.4 ? 'down' : 'wheel'); }
    } else if (S.sub === 'turn') {
      lane(LANE); M.turnT += DT;
      const open = R.moveT !== undefined && R.moveT < 30, vT = R.gEsc.inLine.length > 1 && R.escLineV ? R.escLineV : S.refT > 3 ? S.vRef : null;
      thr(home ? 1.1 : open ? 1.3 : vT === null ? 1.2 : Math.max(0.9, Math.min(1.3, a.throttle + (a.v < vT - 0.1 ? 0.02 : a.v > vT + 0.1 ? -0.02 : 0))));
      if (!leading) { M.round++; S.sinceTurn = 0; say('  COME ROUND: a computer rider went past the player', S.subT.toFixed(1), 's into the turn'); go('wheel'); }
      else if (a.blown || (c.plan !== 'puller' && (S.subT >= TURN || a.effort >= 0.9))) { offAt = R.time; S.sinceTurn = 0; go('off'); }
    } else if (S.sub === 'off') {
      // swing up the track and ease until the last rider is past
      lane(Math.max(LANE + 0.16, 0.26)); thr(0.75);
      if (a.dist < tailD - BL - 0.4) go('down');
      else if (S.subT > 5 && a.dist > front - 0.3) { if (!S.noT) { M.noTaker++; S.noT = true; } offAt = null; go('stall'); }       // nobody has come through
    } else if (S.sub === 'stall') {
      // nobody will lead: back on the line, soft-pedalling and looking round, until somebody comes past or (for a rider who works) the legs are back
      lane(LANE); thr(0.85); M.stallT += DT;
      if (!leading) go('wheel');
      else if (works && !a.blown && a.effort < 0.5 && onLine && !(c.plan === 'half' && S.turns % 2 === 0 && S.subT < 10)) { M.turns++; go('turn'); }
    } else if (S.sub === 'down') {
      lane(LANE); thr(a.dist < tailD - BL - 1.5 ? 1.25 : 1.05); if (a.dist < tailD - BL - 5 && !a.blown && a.effort < 0.7) inp.sprint = true;
      if (onLine && Math.abs(a.h - LANE) < 0.03) { if (offAt !== null) { M.rejoin.push(R.time - offAt); offAt = null; } go('wheel'); }
    }
    return inp;
  }

  for (let n = 0; n < 40 * 1400 && !R.finished && !outcome; n++) {
    const a = P.active; if (!a) { outcome = 'down'; break; }
    // ----- the harness's own moves -----
    if (S.phase === 'bunch' && R.time > 0 && R.lapsDone >= 2 && R.laps - R.lapsDone > 12 && R.toSprint > 4.5 * SIM.LAP && !R.sprint && !R.move && R.frontNorm - R.bunchFront < 0.5 && R.bunchOrder.includes(P)
      && !R.teams.some(t => t !== P && (going(t) || t.ai.home || t.ai.mode === 'sprint')) && (R.solo || P.relay.state === 'idle')) {
      const need = 15 + 40 * Math.max(0, Math.min(1, (R.laps - R.lapsDone) / Math.max(1, R.laps)));
      const ok = R.teams.filter(t => t !== P && t.active && !t.out && t.ai.mode === 'bunch' && t.active.reserve > need && (R.solo || (t.relay.state === 'idle' && !t.relay.called)))
        .sort((x, y) => Math.abs(x.active.dist - a.dist) - Math.abs(y.active.dist - a.dist));
      if (ok.length >= c.n) {
        // the staged start: the move is set down 25 m clear of the bunch in single file, the player on the last wheel, everyone's red bar at 40% as after the jump
        chosen = ok.slice(0, c.n).sort((x, y) => y.active.dist - x.active.dist);
        const v = Math.max(R.bunchV + 1.5, 17.5), head = R.frontNorm + 25 + c.n * (BL + 0.3);
        chosen.concat([P]).forEach((t, i) => { const r = t.active, ai = t.ai;
          r.dist = head - i * (BL + 0.3); r.s = SIM.mod(r.dist, SIM.LAP); t.lastDist = r.dist; r.h = LANE; r.targetH = LANE; r.latV = 0; r.v = v; r.effort = 0.4; r.blown = false; r.sprint = false; r.charge = 0; r.wheel = null;
          if (t !== P || auto) { ai.chasing = false; ai.pl = null; ai.swing = false; ai.satUp = false; ai.mode = 'attack'; ai.attackT = 4; ai.attackLapGain = t.lapGain; ai.bestLead = undefined; ai.bestT = 4; ai.tgtH = LANE; r.throttle = 1.25; } else r.throttle = 1.05; });
        S.phase = 'move'; trigT = mv0 = R.time; trigLap = R.lapsDone; log0 = R.moveLog.length; lap0 = P.lapGain; S.sinceTurn = 0;
        say('GO: computer teams', chosen.map(t => t.num + t.active.type).join(', '), '| player', a.type, 'tank', Math.round(a.reserve), '| bunch', (R.bunchV * 3.6).toFixed(1), 'km/h');
      }
    }
    for (const t of R.teams) if (t !== P && !chosen.includes(t) && (t.ai.mode === 'attack' || t.ai.mode === 'follow')) t.ai.mode = 'bunch';     // nobody else goes: a quiet bunch before, a cell of a fixed size after
    if (c.trace && trigT !== null && n % 40 === 0) say('    t', chosen.map(t => t.num + ':' + t.ai.mode + (t.ai.commitNow ? '/' + t.ai.commitNow : '') + (t.ai.pl ? '/' + t.ai.pl.state : '') + ' ' + (t.active.dist - R.bunchFront).toFixed(0) + 'm thr' + t.active.throttle.toFixed(2) + ' red' + Math.round(t.active.effort * 100)).join(' | '), '| P', S.phase, S.sub, P.ai.pl && P.ai.pl.ridden ? '[' + P.ai.pl.state + (P.ai.pl.sit ? ' sit' : '') + (P.ai.pl.pass ? ' pass' : '') + ']' : '', (a.dist - R.bunchFront).toFixed(0) + 'm h' + a.h.toFixed(2), 'thr' + a.throttle.toFixed(2), 'red' + Math.round(a.effort * 100), 'v' + (a.v * 3.6).toFixed(0), a.sprint ? 'SPR' : '', '| chasers', R.nChasers || 0, 'esc', R.escLineV ? (R.escLineV * 3.6).toFixed(0) : '-');
    const h0 = a.h, before = S.phase === 'move' ? chosen.filter(t => t.active).map(t => [t, t.active.dist > a.dist]) : null;
    const inp = auto ? {} : input();
    SIM.step(R, DT, inp);
    if (c.verbose) for (; logN < R.log.length; logN++) say('   ·', R.log[logN].msg || R.log[logN].text || JSON.stringify(R.log[logN]));
    if (S.phase !== 'move') continue;
    const b = P.active; if (!b) { outcome = 'down'; break; }
    // ----- measures -----
    const ms = chosen.filter(t => t.active && Math.abs(t.active.dist - b.dist) < 25).map(t => t.active);
    if (ms.length) {
      const fr = Math.max(...ms.map(m => m.dist));
      if (b.dist > fr + 0.3 && Math.abs(b.h - LANE) < 0.1) M.frontT += DT; else if (b.dist <= fr + 0.3 && Math.abs(ms.find(m => m.dist === fr).h - LANE) < 0.1) M.mateFrontT += DT; else M.noFrontT += DT;
    }
    if (!auto && b === a) {
      const stuck = inp.steer > 0 ? b.h <= h0 + 1e-6 && b.h < 0.9 : inp.steer < 0 ? b.h >= h0 - 1e-6 && b.h > 0.03 : false;
      if (stuck && inp.steer > 0 && S.sub === 'off') { M.pinT += DT; pinRun += DT; if (pinRun >= 0.5 && pinRun - DT < 0.5) { M.pinN++; say('  PINNED on the front: cannot swing up'); }
        // what is in the way: a rider really beside the player (bikes overlapping lengthwise), or only a wheel close behind or ahead that the engine's test counts as beside
        const side = R.riders.some(o => o !== b && o.role === 'active' && o.h > b.h && (o.h - b.h) * W < 0.65 && Math.abs(o.dist - b.dist) < BL - 0.02);
        if (side) { M.pinSideT += DT; pinSRun += DT; pinWRun = 0; if (pinSRun >= 0.5 && pinSRun - DT < 0.5) M.pinSideN++; }
        else { M.pinWheelT += DT; pinWRun += DT; pinSRun = 0; if (pinWRun >= 0.5 && pinWRun - DT < 0.5) M.pinWheelN++; }
      } else { pinRun = 0; pinWRun = 0; pinSRun = 0; }
      if (stuck && inp.steer > 0 && S.sub === 'through') { M.boxT += DT; boxRun += DT; if (boxRun >= 0.5 && boxRun - DT < 0.5) { M.boxN++; say('  BOXED IN: cannot pull out of the line to come through'); } } else boxRun = 0;
      if (stuck && inp.steer < 0 && (S.sub === 'down' || S.sub === 'through')) { M.heldT += DT; heldRun += DT; if (heldRun >= 0.5 && heldRun - DT < 0.5) { M.heldN++; say('  HELD UP coming down to the line'); } } else heldRun = 0;
    }
    if (!auto && S.sub === 'turn') {      // the engine's "rider in the way" rule at work on the player: a computer member out to come round while the player leads at pace
      const at = chosen.some(t => t.active && t.ai.mode === 'move' && b.dist - t.active.dist > 0 && b.dist - t.active.dist < 8 && (t.ai.role === 'moving up' || t.ai.role === 'escape'));
      if (at) { M.roundT += DT; tryRun += DT; if (tryRun >= 1 && tryRun - DT < 1) M.roundN++; } else tryRun = 0;
    } else tryRun = 0;
    M.dist += b.v * DT; if (R.move) M.maxLead = Math.max(M.maxLead, R.move.maxLead);
    { const pl = P.ai.pl; if (pl && pl.ridden) { if (pl.sit) { M.sitT += DT; if (!S.wasSit) M.missN++; } else if (pl.state !== 'out') M.lineT += DT; S.wasSit = !!pl.sit; } }       // with 'rota': how the engine counts the player
    { const hd = Math.max(b.dist, ...chosen.filter(t => t.active).map(t => t.active.dist)); if (!head0) head0 = hd - 1e-9;
      for (const k of [30, 60, 90]) if (M.cp.length < k / 30 && M.cp.length === k / 30 - 1 && R.time - mv0 >= k && R.move && !R.move.conceded && !R.move.gaveUp) M.cp.push([Math.round((hd - head0) * 10) / 10, Math.round(R.escapeLead * 10) / 10]); }
    // ----- how it ends -----
    if (P.lapGain > lap0) { outcome = 'lap'; break; }
    if (!entry) { const e = R.moveLog.slice(log0).find(e => e.teams.includes(P.num)); if (e) { entry = e; if (e.result === 'conceded' || P.ai.home) { home = true; say('CONCEDED: riding the lap home'); } else { outcome = e.result; break; } } }
    else if (home && !P.ai.home) { outcome = 'caught'; break; }                 // the conceded lap came back into play and was lost
    if (!home && R.move) {
      const all = chosen.filter(t => t.active && (going(t) || t.ai.home)).map(t => t.active);
      const lost = b.dist - R.bunchFront < 3 || (all.length > 0 && all.every(m => m.dist - b.dist > 15));
      if (!ms.length) M.aloneT += DT;
      lostT = lost ? lostT + DT : 0;
      if (lostT > 6) { outcome = 'dropped'; break; }
    }
    if (R.time - mv0 > GIVE_UP) { outcome = 'timeout'; break; }
  }
  if (!outcome) outcome = trigT === null ? 'no window' : R.finished ? 'race over' : 'timeout';
  endSnap = snap();
  const formed = mv0 !== null, dur = formed ? R.time - mv0 : 0, a = P.active;
  // a move that dropped the player: ride on (the player in the bunch) to see whether the computer riders took the lap
  if (outcome === 'dropped') { const l0 = chosen.map(t => t.lapGain); S.phase = 'bunch'; for (let n = 0; n < 40 * 400 && !R.finished && R.move; n++) SIM.step(R, DT, input()); mateLap = chosen.some((t, i) => t.lapGain > l0[i]) || chosen.some(t => t.ai.home); }
  return { event: c.event, stand: c.stand, n: c.n, plan: c.plan, seed: c.seed, outcome, formed, trigT, trigLap, dur, mateLap,
    conceded: !!(entry && entry.result !== 'caught' && home), decisions: entry ? entry.decisions : R.move ? R.move.decisions : null,
    kmh: formed && dur > 1 ? M.dist / dur * 3.6 : null, maxLead: M.maxLead,
    chasers: entry ? entry.maxChasers : R.move ? R.move.maxChasers : null, frontT: M.frontT, mateFrontT: M.mateFrontT, noFrontT: M.noFrontT, turns: M.turns, turnT: M.turnT, round: M.round, pinN: M.pinN, pinT: M.pinT, heldN: M.heldN, heldT: M.heldT, boxN: M.boxN, boxT: M.boxT,
    through: M.through, throughFail: M.throughFail, noTaker: M.noTaker, aloneT: M.aloneT, stallT: M.stallT, yieldT: M.yieldT, roundT: M.roundT, roundN: M.roundN, rejoin: M.rejoin.length ? M.rejoin.reduce((x, y) => x + y, 0) / M.rejoin.length : null, changes: M.changes,
    red: endSnap.red, tank: endSnap.tank, mRed: endSnap.mRed, mTank: endSnap.mTank,
    pinWheelN: M.pinWheelN, pinWheelT: M.pinWheelT, pinSideN: M.pinSideN, pinSideT: M.pinSideT, cp: M.cp, lineT: M.lineT, sitT: M.sitT, missN: M.missN };
}
module.exports = { runOne, PLANS, EVENTS, STANDS, SIZES };

if (require.main === module) {
  const [cmd, a1, a2, a3, a4, a5] = process.argv.slice(2);
  if (cmd === 'one') console.log(JSON.stringify(runOne(JSON.parse(a1)), null, 1));
  else if (cmd === 'run') {
    const per = +(a2 || 40), shard = +(a3 || 0), of = +(a4 || 1), extra = JSON.parse(a5 || '{}'), plans = extra.plans || PLANS;
    const out = fs.openSync(a1, 'w'); let k = 0, done = 0; const t0 = Date.now();
    for (const event of extra.events || EVENTS) for (const stand of STANDS) for (const n of SIZES) for (let s = 0; s < per; s++) {
      if (k++ % of !== shard) continue;
      for (const plan of plans) { fs.writeSync(out, JSON.stringify(runOne({ event, stand, n, plan, seed: 101 + s * 7, opts: extra.opts, rigid: extra.rigid, patient: extra.patient, member: extra.member })) + '\n'); done++; }      // the same seeds for every plan: the races are the same up to the moment the move goes
      if (done % 50 < plans.length) console.error(done, 'races', Math.round((Date.now() - t0) / 1000), 's');
    }
    fs.closeSync(out);
  }
}
