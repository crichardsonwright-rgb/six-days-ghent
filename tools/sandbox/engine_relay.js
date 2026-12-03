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
