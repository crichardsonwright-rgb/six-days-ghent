  // ---------- tilt steering (test): tip the phone like a steering wheel to move down / up the track ----------
  const TILT = { mode: 'on', sens: 20, ok: false, raw: 0, centre: 0, at: 0, asked: false, listening: false, msg: '', emode: 'on', pit: 0, pitC: 0, pd: 0 };
  try { TILT.mode = localStorage.getItem('sixdays-tilt') || 'on'; TILT.sens = +localStorage.getItem('sixdays-tilt-s') || 20; TILT.emode = localStorage.getItem('sixdays-tilt-e') || 'on'; } catch (e) {}
  $('oTilt').value = TILT.mode; $('oTiltS').value = String(TILT.sens); $('oTiltE').value = TILT.emode;
  // how far the long side of the phone is tipped from level, in degrees; positive = right-hand side down as you hold it
  function tiltAngle(e) {
    const o = window.screen && screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (window.orientation || 0);
    const a = Math.asin(Math.max(-1, Math.min(1, Math.sin((e.beta || 0) * Math.PI / 180)))) * 180 / Math.PI;
    return o === 270 || o === -90 ? -a : a;
  }
  // how far the phone is tipped away from you (top edge of the screen going away), in degrees, worked out from the direction of gravity so it reads the same held upright or flatter
  function tiltPitch(e) {
    const o = window.screen && screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (window.orientation || 0);
    const b = (e.beta || 0) * Math.PI / 180, g = (e.gamma || 0) * Math.PI / 180;
    const p = Math.atan2(Math.cos(b) * Math.sin(g), Math.cos(b) * Math.cos(g)) * 180 / Math.PI;
    return o === 270 || o === -90 ? -p : p;
  }
  const wrap180 = d => ((d + 180) % 360 + 360) % 360 - 180;
  function tiltOn(e) {
    if (e.beta === null || e.beta === undefined) return;
    const a = tiltAngle(e), pt = tiltPitch(e);
    if (!TILT.ok) { TILT.ok = true; TILT.raw = a; TILT.centre = a; TILT.pit = pt; TILT.pitC = pt; TILT.pd = 0; TILT.msg = ''; }
    else { TILT.raw += (a - TILT.raw) * 0.5; TILT.pit = pt; TILT.pd += (wrap180(pt - TILT.pitC) - TILT.pd) * 0.5; }
    TILT.at = performance.now();
  }
  function tiltListen() { if (TILT.listening) return; TILT.listening = true; addEventListener('deviceorientation', tiltOn); }
  function tiltAsk() {                       // has to run from a tap: an iPhone only shows its motion prompt then
    if ((TILT.mode === 'off' && TILT.emode === 'off') || TILT.asked) return; TILT.asked = true;
    const D = window.DeviceOrientationEvent;
    if (!D) { TILT.msg = 'This device does not report tilt, so steering stays on the thumb pad.'; return; }
    if (typeof D.requestPermission === 'function') D.requestPermission().then(s => { if (s === 'granted') tiltListen(); else TILT.msg = 'Motion access was refused, so steering stays on the thumb pad. To try again, close the page, reopen it and allow motion access.'; }).catch(() => { TILT.asked = false; TILT.msg = 'Could not ask for motion access. Tap Start again.'; });
    else tiltListen();
  }
  function tiltCentre() { if (TILT.ok) { TILT.centre = TILT.raw; TILT.pitC = TILT.pit; TILT.pd = 0; } }
  // effort: tip the phone away from you to raise it, hold it level to keep it, tip it back to ease off
  function tiltThr() {
    if (TILT.emode === 'off' || !TILT.ok || performance.now() - TILT.at > 1000) return 0;
    const d = TILT.emode === 'rev' ? -TILT.pd : TILT.pd, dz = 6, m = Math.abs(d); if (m <= dz) return 0;
    return Math.sign(d) * Math.min(1, (m - dz) / 19);
  }
  function tiltSteer() {
    if (TILT.mode === 'off' || !TILT.ok || performance.now() - TILT.at > 1000) return 0;
    let d = TILT.raw - TILT.centre; if (TILT.mode === 'rev') d = -d;
    const dz = 2.5, m = Math.abs(d); if (m <= dz) return 0;
    return Math.sign(d) * Math.min(1, (m - dz) / Math.max(1, TILT.sens - dz));
  }
  function tiltShow() {
    const on = TILT.mode !== 'off' || TILT.emode !== 'off', live = on && TILT.ok && performance.now() - TILT.at < 1000;
    $('mTiltB').hidden = !live;
    document.body.classList.toggle('tiltui', live && TILT.mode !== 'off' && TILT.emode !== 'off');   // both on tilt and readings arriving: no thumb pad, the gauges take its corner
    if (live && !$('mPad').classList.contains('on')) $('mKnob').style.transform = 'translate(' + (tiltSteer() * 40).toFixed(1) + 'px,' + (-tiltThr() * 40).toFixed(1) + 'px)';
    if (!$('menu').hidden) {
      const t = !on ? '' : TILT.msg ? TILT.msg : live ? 'Tilt steering is working: now ' + Math.abs(Math.round(TILT.raw - TILT.centre)) + '° ' + (TILT.raw - TILT.centre >= 0 ? 'right' : 'left') + ' of centre, ' + Math.abs(Math.round(TILT.pd)) + '° ' + (TILT.pd >= 0 ? 'forward' : 'back') + '. It re-centres when the race starts; tap CENTRE during the race to re-centre.' : TILT.asked ? 'Tilt steering: no tilt readings from this device yet.' : 'Tilt controls: tap Start to switch them on (an iPhone will ask for motion access).';
      if ($('tiltNote').textContent !== t) $('tiltNote').textContent = t;
    }
  }
  $('oTilt').addEventListener('change', () => { TILT.mode = $('oTilt').value; try { localStorage.setItem('sixdays-tilt', TILT.mode); } catch (e) {} });
  $('oTiltS').addEventListener('change', () => { TILT.sens = +$('oTiltS').value; try { localStorage.setItem('sixdays-tilt-s', String(TILT.sens)); } catch (e) {} });
  $('oTiltE').addEventListener('change', () => { TILT.emode = $('oTiltE').value; try { localStorage.setItem('sixdays-tilt-e', TILT.emode); } catch (e) {} });
  document.addEventListener('click', () => tiltAsk());
  $('mTiltB').addEventListener('pointerdown', e => { e.preventDefault(); tiltCentre(); });
