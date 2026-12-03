  // ---------- changeover practice: controls, read-out and tuning panel ----------
  let sling2 = false, pracTick = 0;
  const PRAC = { par: Object.assign({}, SIM.RELAY_DEF, { autoPace: 13.9 }) };
  PRAC.def = Object.assign({}, PRAC.par);
  try { const sv = JSON.parse(localStorage.getItem('sixdays-relay') || '{}'); for (const k in PRAC.def) if (typeof sv[k] === 'number' && isFinite(sv[k])) PRAC.par[k] = sv[k]; } catch (e) {}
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
    $('pClose').textContent = (cl >= 0 ? '+' : '') + (cl * 3.6).toFixed(0) + ' km/h' + (cl > P.maxClose ? ' · too fast' : cl < P.minClose ? ' · not closing' : ' ✓');
    $('pClose').style.color = cl > P.maxClose || cl < P.minClose ? '#fbbf24' : '#4ade80';
    $('pSpd').textContent = kmh(me.v) + ' / ' + kmh(p.v) + ' km/h' + (p.diveT > 0 && p.diveBoost > 0.15 ? ' · dive +' + (p.diveBoost * 3.6).toFixed(0) : '');
    const st = $('pState');
    if (R.qte) { st.textContent = 'LOCKED IN — time the sling'; st.style.color = '#60a5fa'; }
    else if ((rl.cd || 0) > 0) { st.textContent = 'Next sling possible in ' + Math.ceil(rl.cd) + ' s'; st.style.color = '#8b95a5'; }
    else if (!rl.inLine) { st.textContent = lat > P.boxWid ? 'Resting rider: come down ' + (lat - P.boxWid).toFixed(1) + ' m to line up' : 'Resting rider: move up the track a little'; st.style.color = '#fbbf24'; }
    else if (cl < P.minClose) { st.textContent = 'Lined up, but the racing rider is not catching'; st.style.color = '#fbbf24'; }
    else if (g >= -0.5) { st.textContent = 'LINED UP ✓ sling starts in ' + Math.max(0, g - (rl.reach || 0)).toFixed(0) + ' m' + (cl > P.maxClose ? ' — arriving too fast, costs a grade' : ''); st.style.color = cl > P.maxClose ? '#fbbf24' : '#4ade80'; }
    else { st.textContent = 'Lined up ✓ waiting for the pass'; st.style.color = '#4ade80'; }
    const lq = R.lastQte, ls = $('pLast');
    if (lq && lq.quality === 'missed') ls.textContent = 'Last: MISSED (nobody pressed)';
    else if (lq && lq.vOut !== undefined) ls.textContent = 'Last: ' + lq.quality.toUpperCase() + (lq.a ? ' (' + lq.a + ' + ' + lq.b + ')' : '') + (lq.tooFast ? ' · arrived too fast' : '') + ' · racing in at ' + kmh(lq.vRacer) + ', resting at ' + kmh(lq.vRest) + (lq.dive > 0.15 ? ' + dive ' + (lq.dive * 3.6).toFixed(0) : '') + ' → out at ' + kmh(lq.vOut) + ' km/h';
    else ls.textContent = 'No sling yet';
    $('pTuneB').hidden = NET.mode === 'guest'; $('pFill').hidden = NET.mode === 'guest';
  }
  // the sling zone on the radar: where the racing rider has to be for the sling to start
  function pracRadar(c, me, lx, yOf) {
    const a = R.player.active, p = a ? SIM.partnerOf(a) : null, rl = R.player.relay, P = R.relayPar;
    if (!p || p.role !== 'rest' || !P) return;
    const dp = p === me ? 0 : SIM.sd(me, p), x0 = lx(p.h - P.boxWid / W), x1 = lx(p.h - P.boxMin / W), y0 = yOf(dp), y1 = yOf(dp - Math.max(rl.reach || P.boxLen, P.boxLen));
    c.fillStyle = R.qte ? 'rgba(96,165,250,.5)' : rl.inLine ? 'rgba(74,222,128,.4)' : 'rgba(251,191,36,.35)';
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.strokeStyle = R.qte ? '#2563eb' : rl.inLine ? '#15803d' : '#b45309'; c.lineWidth = 2; c.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }
  // phone buttons in practice: both riders are ridden, so nothing is greyed out except the sprint while resting
  function pracMob() {
    const vr = viewRider(), rest = !!vr && vr.role === 'rest';
    $('mPad').classList.remove('dim'); $('mSprint').classList.toggle('dim', rest); $('mSlingB').hidden = false;
    const call = !mpOn() && pracRole() === 'racer';
    $('mChange').hidden = !call; if (call && $('mChange').dataset.l !== 'CALL') { $('mChange').dataset.l = 'CALL'; $('mChange').textContent = 'CALL'; }
  }
  // the tuning panel
  {
    const M = [
      ['The sling zone'],
      ['boxWid', 'Side gap allowed', 0.5, 4, 0.1, 'm'], ['boxLen', 'Starts when this close behind', 0.5, 8, 0.5, 'm'], ['lead', '…or this long before drawing level', 0.4, 2, 0.1, 's'],
      ['minClose', 'Slowest closing speed', 0, 10, 1, 'kmh'], ['maxClose', 'Fastest clean closing speed', 5, 60, 1, 'kmh'], ['winMul', 'Timing window size', 0.5, 3, 0.1, '×'], ['cooldown', 'Wait before another sling', 0, 10, 0.5, 's'],
      ['The launch (share of the speed difference passed on)'],
      ['trPerfect', 'Perfect sling', 0, 1.2, 0.05, '×'], ['trGood', 'Good sling', 0, 1.2, 0.05, '×'], ['trFumble', 'Fumble', 0, 1.2, 0.05, '×'],
      ['bonusPerfect', 'Perfect: extra speed', -10, 10, 0.5, 'kmh'], ['bonusGood', 'Good: extra speed', -10, 10, 0.5, 'kmh'], ['bonusFumble', 'Fumble: extra speed', -15, 5, 0.5, 'kmh'],
      ['outKeep', 'Speed the outgoing rider keeps', 0.5, 1, 0.05, '×'],
      ['Riding the resting rider'],
      ['vMin', 'Slowest speed', 15, 35, 1, 'kmh'], ['vMax', 'Fastest speed', 40, 65, 1, 'kmh'], ['vRate', 'How fast the speed control moves', 2, 20, 1, 'kmh'], ['acc', 'Acceleration', 0.5, 5, 0.25, 'm/s²'], ['dec', 'Braking', 0.5, 5, 0.25, 'm/s²'],
      ['latRate', 'Speed up and down the track', 0.5, 4, 0.1, 'm/s'], ['diveMul', 'Speed gained diving down the banking', 0, 3, 0.1, '×'], ['climbMul', 'Speed lost climbing it', 0, 3, 0.1, '×'], ['diveHold', 'Dive speed held for', 0.5, 5, 0.25, 's'], ['diveCarry', 'Dive bonus added to the launch', 0, 2, 0.1, '×'], ['coast', 'How fast dive speed fades', 0.1, 3, 0.1, 'm/s²'], ['vDiveMax', 'Top speed from a dive', 45, 75, 1, 'kmh'], ['vFree', 'Speed at which recovery stops', 36, 60, 1, 'kmh'],
      ['Autopilot partner (one-player practice)'],
      ['autoPace', 'Racing rider pace', 40, 62, 1, 'kmh'], ['autoV', 'Resting rider drop-in speed', 25, 55, 1, 'kmh'], ['autoOff', 'Resting rider side gap', 0.3, 3, 0.05, 'm']
    ];
    const box = $('tuneList'), els = {};
    const shown = (k, u) => u === 'kmh' ? PRAC.par[k] * 3.6 : PRAC.par[k];
    const label = (m) => { const v = shown(m[0], m[5]); return (m[4] >= 1 ? v.toFixed(0) : m[4] >= 0.1 ? v.toFixed(1) : v.toFixed(2)) + ' ' + (m[5] === 'kmh' ? 'km/h' : m[5]); };
    const save = () => { try { localStorage.setItem('sixdays-relay', JSON.stringify(PRAC.par)); } catch (e) {} if (R && R.practice && R.relayPar && NET.mode !== 'guest') Object.assign(R.relayPar, PRAC.par); };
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
