/* ============================================================
   SIX-DAY MANAGER — riding a race yourself. The racing game underneath is driven through its own menus:
   its Start button is pressed for it, the race it creates is given the manager's field, and the result is read back when it finishes.
   Nothing in the game or its engine is changed.
   ============================================================ */
(() => {
  if (typeof document === 'undefined') return;
  const TAP = typeof MGTAP !== 'undefined' ? MGTAP : null, $ = id => document.getElementById(id);
  const need = ['bStart', 'bSingle', 'oMode', 'oStart', 'home'];
  let cur = null, timer = 0;
  MG.ride = {
    cur: () => cur,
    ok: () => !!TAP && need.every(id => $(id)) && [...$('oMode').options].some(o => o.value === 'madison'),
    start(spec, onDone, onAbort) {
      const isTT = !!(SIM.EVENTS[spec.event] || {}).tt; cur = null;
      TAP.hook = (o, real) => {
        if (!o || o.autopilot || o._sub || o.only) return real(o);          // the game's own background races are left alone
        const R = MG.dress(real(Object.assign({}, o, MG.raceOpts(spec, isTT ? { _sub: true } : {}), { autopilot: false })), spec);
        cur = R; return R;
      };
      $('mg').hidden = true;
      $('bSingle').click();                                                  // single player, as its own menu would set it
      $('oMode').value = spec.event; $('oStart').value = spec.startRider; if ($('oCrash')) $('oCrash').checked = !!spec.crashes;
      $('bStart').click();
      clearInterval(timer);
      const t0 = Date.now();
      timer = setInterval(() => {
        if (cur && cur.finished) { clearInterval(timer); TAP.hook = null; const R = cur; cur = null; setTimeout(() => onDone(MG.harvest(R)), 1200); return; }
        if ((!$('home').hidden && Date.now() - t0 > 1500) || (!cur && Date.now() - t0 > 4000)) { clearInterval(timer); TAP.hook = null; cur = null; onAbort(); }
      }, 300);
    }
  };
})();
