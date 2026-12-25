// Phone side of the Godot version: is this a phone, tilt steering (the app's ui_tilt.js), safe edges, full screen, and the touch wording of the lessons.
// Nothing here runs a race. scripts/phone_hud.gd and phone_menu.gd do the drawing; a laptop never uses any of it.
(function (root) {
  if (root.PH) return;
  const q = new URLSearchParams(location.search).get('phone');
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const on = q === '1' || (q !== '0' && !!(root.matchMedia && matchMedia('(pointer: coarse)').matches));
  // tilt: the same settings, and the same places they are kept, as the app
  const T = { mode: get('sixdays-tilt', 'off'), sens: +get('sixdays-tilt-s', '20') || 20, ok: false, raw: 0, centre: 0, at: 0, asked: false, msg: '' };
  function angle(e) {      // how far the long side of the phone is tipped from level, in degrees; positive = right-hand side down
    const o = root.screen && screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (root.orientation || 0);
    const a = Math.asin(Math.max(-1, Math.min(1, Math.sin((e.beta || 0) * Math.PI / 180)))) * 180 / Math.PI;
    return o === 270 || o === -90 ? -a : a;
  }
  function read(e) {
    if (e.beta === null || e.beta === undefined) return;
    const a = angle(e);
    if (!T.ok) { T.ok = true; T.raw = a; T.centre = a; T.msg = ''; } else T.raw += (a - T.raw) * 0.5;
    T.at = performance.now();
  }
  function ask() {      // has to run from a tap: an iPhone only shows its motion prompt then
    if (!on || T.mode === 'off' || T.asked) return;
    T.asked = true;
    const D = root.DeviceOrientationEvent, listen = () => root.addEventListener('deviceorientation', read);
    if (!D) { T.msg = 'This device does not report tilt, so steering stays on the thumb pad.'; return; }
    if (typeof D.requestPermission === 'function') D.requestPermission().then(s => { if (s === 'granted') listen(); else T.msg = 'Motion access was refused, so steering stays on the thumb pad. To try again, close the page, open it again and allow motion access.'; }).catch(() => { T.asked = false; });
    else listen();
  }
  const live = () => on && T.mode !== 'off' && T.ok && performance.now() - T.at < 1000;
  // -1 (down the track) to 1 (up the track); 99 = no tilt just now, so the pad steers
  function steer() {
    if (!live()) return 99;
    let d = T.raw - T.centre; if (T.mode === 'rev') d = -d;
    const dz = 2.5, m = Math.abs(d); if (m <= dz) return 0;
    return Math.sign(d) * Math.min(1, (m - dz) / Math.max(1, T.sens - dz));
  }
  let probe = null;
  function info() {
    if (!probe && document.body) { probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(probe); }
    const c = probe ? getComputedStyle(probe) : {}, n = x => parseFloat(x) || 0;
    return JSON.stringify({ on, tilt: T.mode, sens: T.sens, msg: T.mode === 'off' ? '' : T.msg, live: live(), l: n(c.paddingLeft), r: n(c.paddingRight), b: n(c.paddingBottom), w: innerWidth });
  }
  let lock = null;
  function go() {      // a race is starting: the whole screen, held sideways, and the screen kept awake. A refusal is fine
    try { const d = document.documentElement; if (d.requestFullscreen && !document.fullscreenElement) d.requestFullscreen().then(() => { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); }).catch(() => {}); } catch (e) {}
    try { if (navigator.wakeLock && (!lock || lock.released)) navigator.wakeLock.request('screen').then(l => { lock = l; }).catch(() => {}); } catch (e) {}
    T.centre = T.raw;
  }
  // the lessons and the time trials talk of keys: say the buttons instead
  const W = [
    [/W raises your effort and S lowers it\./g, 'Your left thumb sets your effort: push up to raise it, down to lower it.'], [/A and D steer\. D takes you up the banking\./g, 'The pad steers too: right takes you up the banking. With tilt on, tip the phone instead.'],
    [/A takes you back down\./g, 'Left takes you back down.'], [/Space \(or Shift\) is the sprint/g, 'The Sprint button is the sprint'], [/you set with W and S/g, 'you set with your left thumb'],
    [/The figure above it is the percentage, and the big number underneath is your speed\./g, 'The figure beside it is the percentage, and the big number underneath is your speed.'], [/Next to it are the red bar and the green tank\./g, 'Under it are the red bar and the green tank.'],
    [/two small MATE bars beside your tank/g, 'thin lines under your red and tank bars'],
    [/The green chip shows/g, 'The green Draft figure, beside your speed, shows'], [/the chip changes to IN THE WIND/g, 'it changes to In the wind'], [/watch the DRAFT chip/g, 'watch the Draft figure'],
    [/and a chip here fills/g, 'and a message fills up here'], [/the chip reads SLINGSHOT READY/g, 'the message reads Slingshot ready'],
    [/Hold W until/g, 'Push effort up until'], [/Hold S to ease/g, 'Pull effort down to ease'], [/Hold D to ride/g, 'Steer right to ride'], [/Hold A to drop/g, 'Steer left to drop'],
    [/Hold Space down and keep it down/g, 'Hold Sprint down and keep it down'], [/\bhold Space\b/g, 'hold Sprint'], [/\bHold Space\b/g, 'Hold Sprint'],
    [/W \/ S effort/g, 'left thumb: effort'], [/A \/ D down \/ up the track/g, 'steer left / right: down / up the track'], [/A \/ D steer/g, 'steer left / right'], [/Space sprint/g, 'Sprint button'], [/ · C camera/g, ''],
    [/R call a change/g, 'Change button'], [/X hand sling/g, 'Sling button'], [/D pull out of the draft/g, 'steer right to pull out'], [/D pull out/g, 'steer right to pull out'], [/D swing up/g, 'steer right to swing up'], [/D up the track/g, 'steer right to go up'], [/A drop back down|A back down|A down/g, 'left to come down'],
    [/Press R\b/g, 'Tap Change'], [/press R\b/g, 'tap Change'], [/Press X\b/g, 'Tap Sling'], [/press X\b/g, 'tap Sling'], [/PRESS X ON THE LINE/g, 'TAP RELEASE ON THE LINE'], [/R to call, X on the gold/g, 'Change to call, Sling on the gold'],
    [/\(D\)/g, '(steer right)'], [/\(A\)/g, '(steer left)'], [/\(W\)/g, '(thumb up)'], [/(%|[Ee]ase off) \(S\)/g, '$1 (thumb down)'], [/\(Space\)/g, '(Sprint button)'],
    [/Every team, listed in order on the road/g, 'Tap the map panel at any time to open the rider table. It has every team, listed in order on the road'],
    [/laptops/g, 'devices'], [/laptop/g, 'device'], [/\bclicks\b/g, 'taps'], [/\bclick\b/g, 'tap'], [/\bClick\b/g, 'Tap'], [/Press P to carry on/g, 'Tap Carry on']
  ];
  const w = s => { s = String(s); for (const r of W) s = s.replace(r[0], r[1]); return s; };
  if (on) for (const ev of ['touchend', 'click']) root.addEventListener(ev, ask, true);
  root.PH = { on, info, steer, go, w, live, T,
    set(k, v) { if (k === 'tilt') { T.mode = v; put('sixdays-tilt', v); } else if (k === 'sens') { T.sens = +v; put('sixdays-tilt-s', String(v)); } },
    centre() { T.centre = T.raw; }, buzz() { try { navigator.vibrate && navigator.vibrate(25); } catch (e) {} }, code() { return (root.prompt('Type the four-letter code from the host') || '').trim(); } };
})(window);
