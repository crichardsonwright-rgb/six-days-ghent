  // ---------- changeover practice: controls, read-out and tuning panel ----------
  let sling2 = false, pracTick = 0;
  const SANDBOX = /*__SANDBOX__*/true;   // the sandbox page has the settings panel; in the game the settings are fixed
  const PRAC = { par: Object.assign({}, SIM.RELAY_DEF, { autoPace: 16.1 }) };   // autopilot partner at bunch pace, 58 km/h
  PRAC.def = Object.assign({}, PRAC.par);
  if (SANDBOX) try { const sv = JSON.parse(localStorage.getItem('sixdays-relay3') || '{}'); for (const k in PRAC.def) if (typeof sv[k] === 'number' && isFinite(sv[k])) PRAC.par[k] = sv[k]; } catch (e) {}
  if (isTouch()) $('oPrac').value = 'rester';
  const pracRole = () => { const v = $('oPrac').value; return v === 'both' && MOB ? 'rester' : v; };
  const c1 = x => Math.max(-1, Math.min(1, x));
  // the partner on autopilot holds a steady pace on the racing line
  function autoRacer() {
    const me = R.player.active, vt = PRAC.par.autoPace;
    if (!me) return { steer: 0, thr: 0, sprint: false };
    const want = 0.15 * vt * vt * vt / (me.par.pThr * (me.cond || 1)) + 0.15 * (vt - me.v);
    return { steer: 0, thr: c1((want - me.throttle) * 4), sprint: false };
  }
  function pracInput(first, loc) {
    const rm = NET.remote, remote = { steer: rm.st, thr: rm.thr, sprint: !!rm.sp }, role = pracRole();
    let rc, rs;                                    // who rides the racing rider, who rides the resting rider
    if (NET.mode === 'host') { if (iRace()) { rc = loc; rs = remote; } else { rc = remote; rs = loc; } }
    else if (role === 'both') {
      rc = { steer: c1((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touch.steer), thr: c1((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + touch.thr), sprint: loc.sprint };
      rs = { steer: (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), thr: (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0) };
    } else if (role === 'racer') { rc = loc; rs = null; }
    else { rs = loc; rc = autoRacer(); }
    const input = { steer: rc.steer, throttleDelta: rc.thr * 0.5 * DT, sprint: rc.sprint, rest: rs ? { steer: rs.steer, thr: rs.thr } : null, restAuto: !rs };
    if (first) {
      if (NET.mode === 'host') {
        const ps = NET.pendSling;                 // racer's press in slot 1, the incoming rider's in slot 2
        if (iRace()) { if (slingPress) input.slingPress = true; if (ps !== null) { input.slingPress2 = true; if (ps >= 0) input.slingT2 = ps; } }
        else { if (ps !== null) { input.slingPress = true; if (ps >= 0) input.slingT = ps; } if (slingPress) input.slingPress2 = true; }
        NET.pendSling = null; NET.pendCall = false;
      } else {
        if (slingPress) input.slingPress = true; if (sling2) input.slingPress2 = true;
        if (callToggle && role === 'racer') input.callToggle = true;
        sling2 = false;
      }
    }
    return input;
  }
  const kmh = v => (v * 3.6).toFixed(0);
  // the strip on the resting rider's gauges: what to do to make the change
  function restCue() {
    if (!R.relayPar || R.solo) return 'RESTING · recovering';
    const rl = R.player.relay, P = R.relayPar, lat = rl.lat || 0;
    if (R.qte) return 'LOCKED IN · time the sling';
    if ((rl.cd || 0) > 0) return 'RESTING · recovering';
    return rl.inLine ? 'LINED UP ✓ sling starts as your partner arrives' : lat > P.boxWid ? 'RESTING · come down ' + (lat - P.boxWid).toFixed(1) + ' m to change' : 'TOO CLOSE · move up the track a little';
  }
  function pracRender() {
    const on = !!R && !!R.practice && !R.opts.autopilot && screen === 'race';
    document.body.classList.toggle('prac', on);
    $('prac').hidden = !on; if (!on) { $('tune').hidden = true; return; }
    if (++pracTick % 4) return;
    const me = R.player.active, p = me ? SIM.partnerOf(me) : null, rl = R.player.relay, P = R.relayPar, vr = viewRider();
    if (!me || !p || p.role !== 'rest') { $('pState').textContent = ''; return; }
    $('pRole').textContent = !mpOn() && pracRole() === 'both' ? 'WASD + X racing · arrows + Enter resting' : vr && vr.role === 'rest' ? 'you: RESTING rider' : 'you: RACING rider';
    const g = rl.gap || 0, lat = rl.lat || 0, cl = rl.closing || 0, dist = g >= -0.5 ? Math.max(0, g) : SIM.LAP + g;
    $('pGap').textContent = g >= -0.5 ? 'resting rider ' + dist.toFixed(0) + ' m ahead' : 'next pass in ' + dist.toFixed(0) + ' m' + (cl > 0.3 ? ' · ' + (dist / cl).toFixed(0) + ' s' : '');
    $('pLat').textContent = lat.toFixed(1) + ' m ' + (rl.inLine ? '✓' : lat > P.boxWid ? '· too wide (max ' + P.boxWid.toFixed(1) + ')' : '· too close');
    $('pLat').style.color = rl.inLine ? '#4ade80' : '#fbbf24';
    $('pClose').textContent = (cl >= 0 ? '+' : '') + (cl * 3.6).toFixed(0) + ' km/h · ' + ((rl.passT || 0) >= P.tMax - 0.01 ? 'long' : (rl.passT || 0) <= P.tMin + 0.01 ? 'quick' : 'medium') + ' pass, ' + (rl.passT || 0).toFixed(1) + ' s';
    $('pClose').style.color = '#e6e9ee';
    $('pSpd').textContent = kmh(me.v) + ' / ' + kmh(p.v) + ' km/h' + (p.diveT > 0 && p.diveBoost > 0.15 ? ' · dive +' + (p.diveBoost * 3.6).toFixed(0) : '');
    const st = $('pState');
    if (R.qte) { st.textContent = 'LOCKED IN — speeds held · time the sling'; st.style.color = '#60a5fa'; }
    else if ((rl.cd || 0) > 0) { st.textContent = 'Next sling possible in ' + Math.ceil(rl.cd) + ' s'; st.style.color = '#8b95a5'; }
    else if (!rl.inLine) { st.textContent = lat > P.boxWid ? 'Resting rider: come down ' + (lat - P.boxWid).toFixed(1) + ' m to line up' : 'Resting rider: move up the track a little'; st.style.color = '#fbbf24'; }
    else if (g >= -1) { st.textContent = 'LINED UP ✓ sling starts in ' + Math.max(0, g - P.passDist).toFixed(0) + ' m'; st.style.color = '#4ade80'; }
    else { st.textContent = 'Lined up ✓ waiting for the pass'; st.style.color = '#4ade80'; }
    const lq = R.lastQte, ls = $('pLast');
    if (lq && lq.quality === 'missed') ls.textContent = 'Last: MISSED (nobody pressed)';
    else if (lq && lq.vOut !== undefined) ls.textContent = 'Last: ' + lq.quality.toUpperCase() + (lq.a ? ' (' + lq.a + ' + ' + lq.b + ')' : '') + ' · ' + (lq.passT || 0).toFixed(1) + ' s pass · racing ' + kmh(lq.vRacer) + ', resting ' + kmh(lq.vRest) + ' → out at ' + kmh(lq.vOut) + ' km/h (jump ' + (lq.vOut >= lq.vRest ? '+' : '') + ((lq.vOut - lq.vRest) * 3.6).toFixed(0) + ')';
    else ls.textContent = 'No sling yet';
    $('pTuneB').hidden = !SANDBOX || NET.mode === 'guest'; $('pFill').hidden = NET.mode === 'guest';
  }
  // the sling zone on the radar: where the racing rider has to be for the sling to start
  function pracRadar(c, me, lx, yOf) {
    const a = R.player.active, p = a ? SIM.partnerOf(a) : null, rl = R.player.relay, P = R.relayPar;
    if (!p || p.role !== 'rest' || !P) return;
    const dp = p === me ? 0 : SIM.sd(me, p), x0 = lx(p.h - P.boxWid / W), x1 = lx(p.h - P.boxMin / W), y0 = yOf(dp), y1 = yOf(dp - P.passDist);
    c.fillStyle = R.qte ? 'rgba(96,165,250,.5)' : rl.inLine ? 'rgba(74,222,128,.4)' : 'rgba(251,191,36,.35)';
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.strokeStyle = R.qte ? '#2563eb' : rl.inLine ? '#15803d' : '#b45309'; c.lineWidth = 2; c.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }
  // phone buttons in practice: both riders are ridden, so nothing is greyed out except the sprint while resting
  function pracMob() {
    const vr = viewRider(), rest = !!vr && vr.role === 'rest';
    $('mPad').classList.remove('dim'); $('mSprint').classList.toggle('dim', rest); $('mSlingB').hidden = false;
    const call = !mpOn() && pracRole() === 'racer', shout = mpOn() && !R.practice && !rest;   // in a race the racing rider can still shout for a change
    $('mChange').hidden = !(call || shout); if (call && $('mChange').dataset.l !== 'CALL') { $('mChange').dataset.l = 'CALL'; $('mChange').textContent = 'CALL'; }
  }
  // the tuning panel
  {
    const M = [
      ['The sling zone and the pass'],
      ['boxWid', 'Side gap allowed', 0.5, 4, 0.1, 'm'], ['passDist', 'Zone length (the sling starts this far behind)', 2, 15, 0.5, 'm'],
      ['tMin', 'Shortest pass (big speed difference)', 0.3, 1.5, 0.1, 's'], ['tMax', 'Longest pass (matched speeds)', 1, 5, 0.25, 's'], ['winMul', 'Timing window size', 0.5, 3, 0.1, '×'], ['cooldown', 'Wait before another sling', 0, 10, 0.5, 's'],
      ['The throw (speed it can add to the fresh rider)'],
      ['throwPerfect', 'Perfect sling', 0, 30, 1, 'kmh'], ['throwGood', 'Good sling', 0, 30, 1, 'kmh'], ['throwFumble', 'Fumble', 0, 10, 0.5, 'kmh'],
      ['fadeFrom', 'Throw weakens above this racing speed', 30, 65, 1, 'kmh'], ['fadeTo', '…down to its weakest at', 45, 75, 1, 'kmh'], ['fadeMin', 'Weakest throw (share of full)', 0, 1, 0.05, '×'],
      ['overPerfect', 'Perfect: may pass the racing speed by', 0, 10, 0.5, 'kmh'], ['overGood', 'Good: may pass the racing speed by', 0, 10, 0.5, 'kmh'], ['fumbleLoss', 'Speed lost on a fumble', 0, 15, 0.5, 'kmh'],
      ['outKeep', 'Speed the outgoing rider keeps', 0.5, 1, 0.05, '×'],
      ['Riding the resting rider (top speed is threshold pace)'],
      ['vMin', 'Slowest speed', 15, 35, 1, 'kmh'], ['vRate', 'How fast the speed control moves', 2, 20, 1, 'kmh'], ['acc', 'Acceleration', 0.5, 5, 0.25, 'm/s²'], ['dec', 'Braking', 0.5, 5, 0.25, 'm/s²'],
      ['latRate', 'Speed up and down the track', 0.5, 4, 0.1, 'm/s'], ['diveMul', 'Speed gained diving down the banking', 0, 3, 0.1, '×'], ['climbMul', 'Speed lost climbing it', 0, 3, 0.1, '×'], ['diveHold', 'Dive speed held for', 0.5, 5, 0.25, 's'], ['coast', 'How fast it then fades', 0.1, 3, 0.1, 'm/s²'],
      ['Autopilot partner (one-player practice)'],
      ['autoPace', 'Racing rider pace', 40, 62, 1, 'kmh'], ['autoV', 'Resting rider drop-in speed', 25, 55, 1, 'kmh'], ['autoOff', 'Resting rider side gap', 0.3, 3, 0.05, 'm']
    ];
    const box = $('tuneList'), els = {};
    const shown = (k, u) => u === 'kmh' ? PRAC.par[k] * 3.6 : PRAC.par[k];
    const label = (m) => { const v = shown(m[0], m[5]); return (m[4] >= 1 ? v.toFixed(0) : m[4] >= 0.1 ? v.toFixed(1) : v.toFixed(2)) + ' ' + (m[5] === 'kmh' ? 'km/h' : m[5]); };
    const save = () => { try { localStorage.setItem('sixdays-relay3', JSON.stringify(PRAC.par)); } catch (e) {} if (R && R.practice && R.relayPar && NET.mode !== 'guest') Object.assign(R.relayPar, PRAC.par); };
    for (const m of M) {
      if (m.length === 1) { const h = document.createElement('h4'); h.textContent = m[0]; box.appendChild(h); continue; }
      const row = document.createElement('label'), nm = document.createElement('span'), val = document.createElement('b'), inp = document.createElement('input');
      nm.textContent = m[1]; inp.type = 'range'; inp.min = m[2]; inp.max = m[3]; inp.step = m[4]; inp.value = shown(m[0], m[5]); val.textContent = label(m);
      inp.addEventListener('input', () => { PRAC.par[m[0]] = m[5] === 'kmh' ? +inp.value / 3.6 : +inp.value; val.textContent = label(m); save(); });
      row.appendChild(nm); row.appendChild(val); row.appendChild(inp); box.appendChild(row); els[m[0]] = { inp, val, m };
    }
    const changed = () => M.filter(m => m.length > 1 && Math.abs(PRAC.par[m[0]] - PRAC.def[m[0]]) > 1e-6).map(m => m[1] + ': ' + label(m)).join('; ') || 'All settings at their defaults';
    $('pTuneB').addEventListener('click', () => { $('tune').hidden = !$('tune').hidden; $('tuneOut').textContent = ''; });
    $('tuneX').addEventListener('click', () => { $('tune').hidden = true; });
    $('tuneReset').addEventListener('click', () => { Object.assign(PRAC.par, PRAC.def); for (const k in els) { els[k].inp.value = shown(k, els[k].m[5]); els[k].val.textContent = label(els[k].m); } save(); $('tuneOut').textContent = 'Back to the defaults.'; });
    $('tuneCopy').addEventListener('click', () => { const t = changed(); $('tuneOut').textContent = t; try { navigator.clipboard.writeText(t).catch(() => {}); } catch (e) {} });
    $('pFill').addEventListener('click', () => { if (R && R.practice && NET.mode !== 'guest') for (const r of R.player.riders) { r.effort = 0; r.blown = false; r.reserve = r.maxReserve; } });
  }
