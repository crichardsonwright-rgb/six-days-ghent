  // ---------- cues: the pass point, the slingshot glow, and combo call-outs (display only) ----------
  const CUE = { race: null, items: [], lastT: -1e9, seenT: 0, prev: {}, broken: false };
  const CUE_COL = { off: [251, 191, 36], on: [74, 222, 128], lock: [96, 165, 250] };
  // where the hand sling starts: a box behind the resting rider that the racing rider rides into
  function cueZone() {
    if (!R || R.opts.autopilot || screen !== 'race' || R.solo || R.time < 0) return null;
    const t = R.player, a = t.active, p = a ? SIM.partnerOf(a) : null, rl = t.relay, q = R.qte;
    if (!a || !p || p.role !== 'rest') return null;
    if (R.relayPar) { const P = R.relayPar; return { s0: p.s - P.passDist, s1: p.s + 1, h0: p.h - P.boxWid / W, h1: p.h - P.boxMin / W, col: CUE_COL[q ? 'lock' : rl.inLine ? 'on' : 'off'] }; }
    if (!rl.called && !q) return null;
    const len = Math.max(1.5, a.v * SIM.pathFactor(a.s, a.h) - p.v * SIM.pathFactor(p.s, p.h));
    return { s0: p.s - Math.min(len, 9), s1: p.s, h0: Math.max(0.02, a.h - 0.06), h1: Math.min(0.98, a.h + 0.06), col: CUE_COL[q ? 'lock' : rl.state === 'approach' ? 'on' : 'off'] };
  }
  const cueReady = r => !!r && !!R && !R.opts.autopilot && R.time >= 0 && r.role === 'active' && !(r.slingT > 0) && r.charge > 0.3;
  // watch the team for slipstreams, slings and dives; events close together join into one line
  function cueTrack() {
    if (!R || R.opts.autopilot) { CUE.items = []; CUE.race = null; return; }
    const t = R.player, a = t.active, now = R.time, lq = R.lastQte;
    if (CUE.race !== R || now < CUE.seenT - 0.5) { CUE.race = R; CUE.items = []; CUE.lastT = -1e9; CUE.broken = false; CUE.prev = { q: lq ? lq.time : null }; }
    CUE.seenT = now;
    const pv = CUE.prev;
    if (CUE.items.length && now - CUE.lastT > 6) { CUE.items = []; CUE.broken = false; }
    const add = (k, v, col, id) => { if (CUE.broken) { CUE.items = []; CUE.broken = false; } const it = { k, v, col, id, at: performance.now(), live: !!id }; CUE.items.push(it); if (CUE.items.length > 5) CUE.items.shift(); CUE.lastT = now; return it; };
    if (a && pv.id === a.id && a.slingT > (pv.slingT || 0) + 1) add('SLIPSTREAM', 1.2 * Math.max(pv.charge || 0, a.charge || 0) * 3.6, '#60a5fa');
    if (lq && lq.time !== pv.q) {
      pv.q = lq.time;
      if (lq.quality === 'missed') { CUE.items = []; }
      else {
        const prac = lq.vOut !== undefined && lq.vRest !== undefined;
        const v = prac ? (lq.vOut - lq.vRest) * 3.6 : R.tt ? R.tt.kick[lq.quality === 'perfect' ? 0 : lq.quality === 'good' ? 1 : 2] * 3.6 : lq.quality === 'perfect' ? 1.2 * 3.6 : lq.quality === 'good' ? null : -3.5 * 3.6, word = R.tt ? ' RELEASE' : ' SLING';   // a time trial's release has its own kicks
        if (lq.quality === 'fumble') { CUE.items = []; add('FUMBLED' + word, v, '#f87171'); CUE.broken = true; }
        else add(lq.quality.toUpperCase() + word, v, lq.quality === 'perfect' ? '#4ade80' : '#a3e635');
      }
    }
    const divers = a ? [a] : []; if (a && R.relayPar) { const p = SIM.partnerOf(a); if (p && p.role === 'rest') divers.push(p); }
    for (const it of CUE.items) if (it.live && !divers.some(r => 'd' + r.id === it.id && r.diveT > 0)) it.live = false;
    for (const r of divers) {
      const kmh = r.diveT > 0 ? r.diveBoost * 3.6 : 0; if (kmh < 2) continue;
      const it = CUE.items.find(x => x.live && x.id === 'd' + r.id);
      if (it) { if (kmh > it.v + 0.5) { it.v = kmh; CUE.lastT = now; } } else if (!CUE.broken || true) add('DROP IN', kmh, '#fbbf24', 'd' + r.id);
    }
    pv.id = a ? a.id : -1; pv.slingT = a ? a.slingT : 0; pv.charge = a ? a.charge : 0;
  }
  function cueDraw() {
    if (!R || R.opts.autopilot || screen !== 'race') return;
    const c = octx, now = performance.now();
    // slingshot wound up on a wheel: the edge of your vision glows blue, stronger the more it is charged
    const gr = viewRider();
    if (gr && gr.role === 'active' && !(gr.slingT > 0) && gr.charge >= 0.15 && R.time >= 0) {
      const al = (0.25 + 0.5 * Math.min(1, gr.charge)) * (0.72 + 0.28 * Math.sin(now / 150));
      const g = c.createRadialGradient(450, 260, 190, 450, 260, 520); g.addColorStop(0, 'rgba(59,130,246,0)'); g.addColorStop(0.55, 'rgba(59,130,246,' + (al * 0.35).toFixed(3) + ')'); g.addColorStop(1, 'rgba(96,165,250,' + al.toFixed(3) + ')');
      c.fillStyle = g; c.fillRect(0, 0, 900, 520);
    }
    const its = CUE.items; if (!its.length || R.time - CUE.lastT > 3.2 || R.time < CUE.lastT) return;
    const txt = it => it.k + (it.v === null || it.v === undefined ? '' : ' ' + (it.v >= 0 ? '+' : '−') + Math.abs(Math.round(it.v)));
    const parts = its.map(txt), newest = its.reduce((m, it) => Math.max(m, it.at), 0), pop = 1 + 0.35 * Math.max(0, 1 - (now - newest) / 220);
    const fade = Math.min(1, (3.2 - (R.time - CUE.lastT)) / 0.5);
    let fs = 24; const font = () => 'italic 800 ' + fs + 'px system-ui, "Segoe UI", Arial, sans-serif';
    const width = () => { c.font = font(); return parts.reduce((w, p, i) => w + c.measureText(p).width + (i ? c.measureText('  +  ').width : 0), 0); };
    let wd = width(); while (wd > 640 && fs > 13) { fs -= 1; wd = width(); }
    const total = its.reduce((s, it) => s + (typeof it.v === 'number' ? it.v : 0), 0), combo = its.length > 1 && !CUE.broken;
    const cx = 450, cy = 236, bh = combo ? fs + 44 : fs + 20;
    c.save(); c.globalAlpha = Math.max(0, fade); c.translate(cx, cy); c.scale(pop, pop);
    c.fillStyle = 'rgba(8,10,16,.74)'; c.beginPath(); c.roundRect(-wd / 2 - 18, -fs - 6, wd + 36, bh, 10); c.fill();
    c.textAlign = 'left'; c.font = font(); let x = -wd / 2;
    parts.forEach((p, i) => {
      if (i) { c.fillStyle = '#e6e9ee'; c.shadowBlur = 0; c.fillText('  +  ', x, 0); x += c.measureText('  +  ').width; }
      c.fillStyle = its[i].col; c.shadowColor = its[i].col; c.shadowBlur = its[i].at === newest ? 16 : 5; c.fillText(p, x, 0); x += c.measureText(p).width;
    });
    c.shadowBlur = 0;
    if (combo) { c.textAlign = 'center'; c.font = 'italic 800 15px system-ui, "Segoe UI", Arial, sans-serif'; c.fillStyle = '#fde047'; c.fillText('COMBO ×' + its.length + '  ·  ' + (total >= 0 ? '+' : '−') + Math.abs(Math.round(total)) + ' km/h', 0, 24); }
    c.restore();
  }
