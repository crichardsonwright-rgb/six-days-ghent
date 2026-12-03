  // ---------- the changeover, ridden by both riders ----------
  // The resting rider is ridden like any other: speed and position on the track. There is no "call": the sling
  // starts when the two riders are lined up and close enough (the sling zone), and once started it is locked in.
  // How fast the fresh rider leaves depends on how fast they were going, how fast the racing rider arrived, and the timing.
  const RELAY_DEF = {
    // the sling zone
    boxWid: 1.5,      // m: the resting rider must be no more than this far up the track from the racing rider
    boxMin: 0.3,      // m: and at least this far (not on top of each other)
    boxLen: 2.0,      // m: the sling starts when the racing rider is this close behind...
    lead: 1.0,        // s: ...or this long from drawing level, whichever is further
    after: 0.6,       // s: how long the timing bar runs on past the ideal moment
    minClose: 0.5,    // m/s: the racing rider must be closing at least this fast
    maxClose: 7.0,    // m/s: closing faster than this costs one grade (perfect -> good -> fumble)
    winMul: 1.0,      // timing window, as a multiple of the rider's Hand Sling stat window
    cooldown: 3.0,    // s: after a sling or a miss before another can start
    // the launch: out = resting speed + share x (racing speed - resting speed) + bonus
    trPerfect: 0.9, trGood: 0.6, trFumble: 0.2,
    bonusPerfect: 0.8, bonusGood: 0, bonusFumble: -1.0,   // m/s
    vOutMin: 6.0,     // m/s
    outKeep: 0.85,    // share of speed the outgoing rider keeps
    // riding the resting rider
    vMin: 6.0, vMax: 15.5,   // m/s
    vRate: 2.0,       // m/s of target speed per second of full push on the control
    acc: 2.0, dec: 2.5,      // m/s2
    latRate: 1.6,     // m/s up and down the track
    hMin: 0.14,       // lowest line the resting rider may take (share of track width)
    diveMul: 1.0,     // speed gained by dropping down the banking, as a multiple of what the racing rider gets
    climbMul: 1.0,    // speed lost by climbing it
    diveHold: 2.0,    // s: after a dive the speed is held this long, and a sling inside it gets the dive bonus
    diveCarry: 1.0,   // share of the dive's speed gain added on top of the launch (not on a fumble)
    coast: 0.6,       // m/s2: how quickly speed above the chosen pace bleeds away (easing the control brakes harder)
    vDiveMax: 17.5,   // m/s: the most a dive can take the resting rider to
    vFree: 12.5,      // m/s: at this speed the resting rider stops recovering; above it the red bar fills
    // autopilot (one-player practice)
    autoOff: 0.85,    // m above the racing rider's line
    autoV: 10.5       // m/s when dropping in
  };
  function slingSpeed(P, quality, vRacer, vRest, dive) {
    const tr = quality === 'perfect' ? P.trPerfect : quality === 'good' ? P.trGood : P.trFumble;
    const bn = quality === 'perfect' ? P.bonusPerfect : quality === 'good' ? P.bonusGood : P.bonusFumble;
    return Math.max(P.vOutMin, vRest + tr * Math.max(0, vRacer - vRest) + bn + (quality === 'fumble' ? 0 : P.diveCarry * (dive || 0)));
  }
  function manualRelay(R, team, dt, input) {
    const a = team.active, p = partnerOf(a), rl = team.relay, P = R.relayPar;
    let g = mod(p.s - a.s, LAP); if (g > LAP / 2) g -= LAP;               // the resting rider is g metres ahead of the racing rider
    const lat = (p.h - a.h) * W, closing = a.v * pathFactor(a.s, a.h) - p.v * pathFactor(p.s, p.h);
    const reach = Math.max(closing * P.lead, P.boxLen);
    rl.gap = g; rl.lat = lat; rl.closing = closing; rl.reach = reach; rl.inLine = lat >= P.boxMin && lat <= P.boxWid;
    if (rl.state !== 'qte') {
      rl.state = 'idle'; rl.cd = Math.max(0, (rl.cd || 0) - dt);
      if (rl.cd <= 0 && rl.inLine && closing >= P.minClose && g >= -0.5 && g <= reach) {
        const ideal = clamp(g / Math.max(closing, 0.1), 0.3, P.lead), win = a.par.slingWin * P.winMul;
        rl.state = 'qte';                                                  // locked in: drifting apart now does not cancel it
        team.qte = { team, t: 0, dur: ideal + P.after, ideal, goodHalf: win / 2, perfectHalf: win * a.par.slingPerfect / 2, manual: true };
        R.qte = team.qte;
      }
      return;
    }
    const q = team.qte; if (!q) { rl.state = 'idle'; return; } q.t += dt;
    const grade = tp => { const e = Math.abs(tp - q.ideal); return e <= q.perfectHalf ? 'perfect' : e <= q.goodHalf ? 'good' : 'fumble'; };
    const finish = (timing, err, extra) => {
      let quality = timing;
      if (quality !== 'fumble' && closing > P.maxClose) quality = quality === 'perfect' ? 'good' : 'fumble';   // arriving too fast to catch cleanly
      const info = Object.assign({ quality, timing, err, time: R.time, vRacer: a.v, vRest: p.v, closing, lat, tooFast: quality !== timing, dive: p.diveT > 0 ? p.diveBoost : 0 }, extra);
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
    const P = R.relayPar, rl = r.team.relay, a = r.team.active, ri = input.rest;
    if (ri && !input.restAuto) {                                           // ridden by a player
      r.targetV = clamp((r.manV ? r.targetV : r.v) + (ri.thr || 0) * P.vRate * dt, P.vMin, P.vMax); r.manV = 1;
      var h1 = clamp(r.h + (ri.steer || 0) * P.latRate * dt / W, P.hMin, 0.97), braking = (ri.thr || 0) < 0;
    } else {                                                               // autopilot: waits in the relay lane, drops in when a change is called
      const drop = rl.called && a;
      r.targetH = drop ? clamp(a.h + P.autoOff / W, P.hMin, 0.95) : LANE.relay; r.targetV = drop ? P.autoV : REST_V; r.manV = undefined;
      var h1 = r.h + clamp(r.targetH - r.h, -P.latRate * dt / W, P.latRate * dt / W), braking = false;
    }
    // the banking: dropping down it gives speed (most in the bends), climbing it costs speed
    const dh = h1 - r.h; r.h = h1;
    if (dh < 0) { const v0 = r.v; r.v = Math.min(Math.max(r.v, P.vDiveMax), Math.sqrt(r.v * r.v + 2 * G * -dh * (isBend(r.s) ? BANK_BEND : BANK_STRAIGHT) * r.par.dive * P.diveMul)); if (r.diveT <= 0) r.diveBoost = 0; r.diveBoost += r.v - v0; r.diveT = P.diveHold; }
    else if (dh > 0) r.v = Math.sqrt(Math.max(r.v * r.v - 2 * G * dh * BANK_CLIMB * P.climbMul, P.vMin * P.vMin));
    if (r.diveT > 0) r.diveT -= dt;
    r.v += clamp(r.targetV - r.v, -(braking ? P.dec : r.diveT > 0 ? 0 : P.coast) * dt, P.acc * dt);   // speed from a dive is kept for a while, not braked away
    r.s = mod(r.s + r.v * pathFactor(r.s, r.h) * dt, LAP);
    const rec = clamp(1 - (r.v - REST_V) / Math.max(0.5, P.vFree - REST_V), -1, 1);   // 1 at relay-lane pace, 0 at vFree, negative above
    r.effort = clamp(r.effort - dt / (r.par.drainT * (R.restDrainMul || 1)) * rec, 0, 1);
    if (r.blown && r.effort < 0.5) r.blown = false;
    r.reserve = clamp(r.reserve + dt * 100 / 2400 * rec, 0, r.maxReserve);
    r.draftRed = 0; r.intensity = 0.3; r.pUsed = 0;
  }
