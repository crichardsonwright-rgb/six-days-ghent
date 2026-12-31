/* ============================================================
   SIX-DAY MANAGER — screens: a meeting night by night, the race viewer, and the buttons.
   ============================================================ */
(() => {
  if (typeof document === 'undefined') return;
  const D = MG.D, CFG = MG.CFG, UI = MG.UI, { clamp, ov, rname, staffLvl, squad, deals, spOf, eur, ord } = MG, { $, esc, dot, meter, btn, seg, jersey, satWord } = MG.ui;
  const RUN = MG.RUN = { R: null, spec: null, mode: 'watch', speed: 8, chain: false, last: 0, acc: 0, evN: 0, feed: [], sideAt: 0, token: 0 };
  const short = id => esc(MG.teamInfo(UI.G, id).short), tdot = id => dot(MG.teamInfo(UI.G, id).col);

  // ---------- pieces shared by the meeting screens ----------
  const { ic, info, tipAttr, pips } = MG.ui;
  const STAND_TIP = 'Laps first, then points. Every 100 points is worth a lap.';
  const TANK_TIP = 'What a rider has left to burn. Racing empties it; sleep gives most of it back, less as the week goes on. Attack orders cost more of it, saving legs less.';
  function standings(G, n) {
    const rk = MG.ranking(G); let h = '<div class="mg-scroll"><table class="stag"><tr><th>#</th><th>Team</th><th class="n">Laps</th><th class="n">Pts</th></tr>';
    rk.forEach((x, i) => { if (n && i >= n && x.id !== 'P') return; h += '<tr class="' + (x.id === 'P' ? 'me' : '') + '"><td>' + (i + 1) + '</td><td class="t">' + tdot(x.id) + short(x.id) + '</td><td class="n">' + (x.laps > 0 ? '+' : '') + x.laps + '</td><td class="n">' + x.pts + '</td></tr>'; });
    return h + '</table></div>';
  }
  function pairPanel(G) {
    const L = MG.ridersOf(G, 'P'); let h = '';
    for (const t of ['S', 'R']) { const r = L[t], tank = MG.tankOf(G, r), own = G.riders[G.team[t]];
      h += '<div style="margin-bottom:10px"><div class="mg-row between"><span><span class="rc-type ' + t + '" style="display:inline-grid;width:22px;height:22px;font-size:14px;border-radius:6px;vertical-align:-4px;margin-right:6px">' + t + '</span><b>' + esc(rname(r)) + '</b></span><span class="small dim">' + (!own ? 'local amateur' : r.id !== own.id ? 'in for ' + esc(own.last) + ' (hurt ' + own.inj + ')' : MG.ui.formWord(r.form || 0) + ' form') + '</span></div><div class="mg-tank"><div class="pc ' + (tank < 45 ? 'neg' : '') + '">' + tank + '<small>%</small></div>' + meter(tank, tank < 45 ? 'bad' : tank < 65 ? 'warn' : '') + '</div></div>'; }
    return h;
  }
  function wishes(G) {
    const ds = deals(G); if (!ds.length) return '<p class="dim">No sponsors, no wishes.</p>';
    return '<table>' + ds.map(d => { const ok = MG.goalMet(G, d.goal), fin = MG.goalFinal(d.goal), sp = spOf(d.sid); return '<tr><td class="t"' + tipAttr(sp.blurb, sp.name) + '>' + dot(sp.col[0]) + '<b>' + esc(sp.short) + '</b><div class="small dim">' + esc(MG.goalText(d.goal)) + '</div></td><td class="n">' + '<span class="mg-tag ' + (ok ? 'green' : '') + '">' + (ok ? (fin ? 'on course' : 'done') : 'not yet') + '</span>' + (MG.mktWeight(sp, D.CITIES[G.mt.ci].nat) > 1 ? '<span class="mg-tag gold"' + tipAttr('One of their markets: the bonus and their mood count extra here.', 'Home market') + '>+' + Math.round((MG.mktWeight(sp, D.CITIES[G.mt.ci].nat) - 1) * 100) + '%</span>' : '') + '<div class="small dim">' + eur(d.bonus) + '</div></td></tr>'; }).join('') + '</table>';
  }
  function gearPanel(G) {
    if (!staffLvl(G, 'mechanic')) return '';
    return '<div class="mg-p"><h3>Gearing tonight</h3>' + seg('gear', [['std', 'Standard', 'Standard|No change to either rider.'], ['big', 'Big gear', 'Big gear|Top speed +1.5, acceleration −1.5. For long sprints and time trials.'], ['small', 'Small gear', 'Small gear|Acceleration +1.5, top speed −1.2. For eliminations and short, sharp sprints.']], G.mt.gear) + '</div>';
  }
  const primeText = p => eur(p.amount) + ' from ' + esc(p.donor) + (p.kind === 'sprint' ? ' for the sprint on lap ' + p.lap : ' for the winner');
  const primeChip = p => '<span class="mg-tag gold"' + tipAttr('Put up by ' + p.donor + (p.kind === 'sprint' ? ', for the sprint on lap ' + p.lap + '.' : ', for the winner of this race.'), 'Prime') + '>Prime ' + eur(p.amount) + (p.kind === 'sprint' ? ' · lap ' + p.lap : '') + '</span>';
  const nightDots = mt => '<div class="mg-steps">' + [1, 2, 3, 4, 5, 6].map(n => '<span class="' + (n === mt.night ? 'on' : n < mt.night ? 'done' : '') + '">' + n + '</span>').join('') + '</div>';

  // ---------- arriving ----------
  function scrArrive(G) {
    const mt = G.mt, city = D.CITIES[mt.ci];
    let h = '<div class="mg-wrap"><div class="mg-hero"><div class="eyebrow">Winter ' + G.season + ' · meeting ' + (G.mi + 1) + ' of 6 · ' + esc(city.hall) + '</div><h2>' + esc(city.race) + '</h2><div class="quote">' + esc(city.colour) + '</div><div><span class="mg-tag green">Start money +' + eur(mt.startMoney) + '</span><span class="mg-tag red">Travel −' + eur(mt.travel) + '</span>' + (mt.trainLog.length ? '<span class="mg-tag blue"' + tipAttr(mt.trainLog.join('. ') + '.', 'From training') + '>Training done</span>' : '') + '</div>' + btn('toTrack', 'To the track ▸', { cls: 'go' }) + '</div>';
    h += goalPanel(G);
    h += '<div class="mg-cols even"><div class="mg-stack"><div class="mg-p"><h3>Sponsors\' wishes at this meeting</h3>' + wishes(G) + '</div><div class="mg-p"><h3>The favourites</h3>' + favourites(G) + '</div></div>';
    h += '<div class="mg-stack"><div class="mg-p"><h3>Your pair' + info(TANK_TIP, 'The tank') + '</h3>' + pairPanel(G) + '</div>' + gearPanel(G) + '</div></div></div>';
    return h;
  }
  const EVLAB = { madison: 'the Madisons', points: 'the points races', elim: 'the eliminations', teamelim: 'the team eliminations', scratch: 'the scratch', flying: 'the flying laps', tt500: 'the 500 m' };
  function goalPanel(G) {
    const mt = G.mt, wishIds = deals(G).map(d => ({ id: d.goal.id, sp: spOf(d.sid).short })), L = MG.ridersOf(G, 'P');
    let h = '<div class="mg-p"><h3>Goals for this meeting' + info('Each rider rides the whole meeting to his goal. You can still change one race on the night: All in here, or Save legs. The goals change how often he attacks, which sprints he rides, how tired he gets and how much the crowd sees of the jersey.', 'Rider goals') + '</h3><div class="mg-stack">';
    for (const t of ['S', 'R']) {
      const own = G.riders[G.team[t]] || L[t], o = MG.goalOf(G, own.id);
      h += '<div><div class="mg-row" style="margin-bottom:6px"><span class="rc-type ' + t + '" style="display:inline-grid;width:24px;height:24px;font-size:15px;border-radius:6px">' + t + '</span><b class="mg-mid">' + esc(rname(own)) + '</b><span class="small dim">tank ' + MG.tankOf(G, L[t]) + '%</span></div><div class="mg-grid goals">';
      for (const k in MG.RGOALS) {
        const g = MG.RGOALS[k], suits = wishIds.filter(w => MG.GOAL_WISH[k].includes(w.id)).map(w => w.sp);
        h += '<button class="gl-card' + (o.g === k ? ' on' : '') + '" data-a="setGoal" data-id="' + own.id + '" data-v="' + k + '" data-tip="' + esc(g.name + '|' + g.d) + '"><span class="gi">' + ic(g.icon, 20) + '</span><b>' + g.name + '</b>' + (suits.length ? '<span class="suits">' + ic('target', 11) + ' ' + esc(suits.join(', ')) + '</span>' : '') + '</button>';
      }
      h += '</div>';
      if (o.g === 'allin') h += '<div class="mg-row" style="margin-top:6px"><span class="small dim">All in for</span><select data-c="goalEv" data-id="' + own.id + '" aria-label="Race to go all in for">' + MG.ALLIN_EVENTS.map(e => '<option value="' + e + '"' + ((o.ev || 'madison') === e ? ' selected' : '') + '>' + EVLAB[e] + '</option>').join('') + '</select></div>';
      h += '</div>';
    }
    return h + '</div></div>';
  }
  function favourites(G) {
    const rate = id => { const rs = MG.ridersOf(G, id); return (ov(rs.S) + ov(rs.R)) / 2; }, all = MG.SLOT_IDS.map(id => ({ id, v: rate(id) })).sort((a, b) => b.v - a.v), mine = all.findIndex(x => x.id === 'P') + 1;
    let h = '<table>' + all.filter(x => x.id !== 'P').slice(0, 3).map((x, i) => { const t = MG.teamInfo(G, x.id), rs = MG.ridersOf(G, x.id); return '<tr><td>' + (i + 1) + '</td><td class="t"' + tipAttr(t.line + ' Manager: ' + t.boss + '.', t.name) + '>' + dot(t.col) + '<b>' + esc(t.short) + '</b><div class="small dim">' + esc(rs.S.last) + ' / ' + esc(rs.R.last) + '</div></td><td class="n"><b style="font:700 22px/1 var(--disp)">' + Math.round(x.v) + '</b></td></tr>'; }).join('');
    return h + '<tr class="me"><td>' + mine + '</td><td class="t">' + esc(MG.teamName(G)) + '</td><td class="n"><b style="font:700 22px/1 var(--disp)">' + Math.round(all[mine - 1].v) + '</b></td></tr></table>';
  }
  // ---------- a night: the programme ----------
  function planOpts(G, ev, o) {
    const L = MG.ridersOf(G, 'P'), who = MG.SOLO[ev.event] ? [L[o.rider || MG.SOLO[ev.event]]] : [L.S, L.R];
    const lab = who.map(r => { const own = G.riders[G.team[r.type]] || r, g = MG.goalFor(G, own.id, ev.event); return g.on ? 'All in' : MG.RGOALS[g.g].short; });
    const planLab = lab[0] === (lab[1] || lab[0]) ? lab[0] : lab.join(' / ');
    return [['plan', 'Plan: ' + planLab, 'The meeting plan|Each rider rides to the goal you set on arrival.'], ['allin', 'All in here', 'All in here|Empty the tank in this race: attack, sprint for everything. He will carry more tiredness out of it.'], ['save', 'Save legs', 'Save legs|Sit in the wheels, ride no sprints, keep the tank for later. Carries less tiredness out of it.']];
  }
  function scrNight(G) {
    const mt = G.mt, prog = MG.nightProgramme(mt.night), L = MG.ridersOf(G, 'P'), city = D.CITIES[mt.ci], canRide = MG.ride && MG.ride.ok();
    const nres = mt.results.filter(r => r.night === mt.night), next = prog[mt.ei];
    let h = '<div class="mg-wrap"><div class="mg-cols"><div class="mg-stack"><div class="mg-p"><div class="mg-row between"><h2 style="margin:0">' + esc(city.name) + ' · night ' + mt.night + '</h2>' + nightDots(mt) + '</div>';
    h += '<div class="mg-row" style="margin:12px 0 10px">' + btn('run', ic('play') + ' Watch the ' + MG.EVNAME[next.event].toLowerCase(), { cls: 'go', d: { v: 'watch' } }) + btn('run', ic('flash') + ' Result', { d: { v: 'quick' }, tip: 'Run this race and go straight to the result.' }) + (canRide ? btn('run', ic('bike') + ' Ride it', { d: { v: 'ride' }, tip: 'Ride this race yourself in the racing game.' }) : '') + btn('runNight', 'Whole night ▸▸', { cls: 'quiet', tip: 'Results for every race left tonight.' }) + '</div>';
    prog.forEach((ev, i) => {
      const done = nres.find(r => r.ei === i), o = mt.orders[i] || {}, solo = MG.SOLO[ev.event], tt = ev.event === 'flying' || ev.event === 'tt500', pr = mt.primes.filter(p => p.ei === i), lab = ev.label.split(' (');
      h += '<div class="mg-ev' + (done ? ' done' : i === mt.ei ? ' next' : '') + '"><div class="n">' + (done ? '✓' : i + 1) + '</div><div class="t">' + esc(lab[0]) + (lab[1] ? ' <span class="small dim" style="text-transform:none;letter-spacing:0;font-family:var(--body);font-weight:500">' + esc(lab[1].replace(')', '')) + '</span>' : '') + '</div><div>' + (done ? '<b style="font:700 22px/1 var(--disp);color:var(--boards)">' + ord(done.pos) + '</b>' : pr.map(primeChip).join('')) + '</div>';
      if (done) h += '<div class="ctl">' + done.top.map((id, k) => (k + 1) + '. ' + short(id)).join(' &nbsp; ') + '</div>';
      else {
        h += '<div class="ctl">';
        const names = [['S', esc(L.S.last) + ' ' + MG.tankOf(G, L.S) + '%'], ['R', esc(L.R.last) + ' ' + MG.tankOf(G, L.R) + '%']];
        h += '<span>' + (tt ? 'Timed' : solo ? 'Rides' : 'Starts') + ' ' + seg('evRider', names, o.rider, { i }) + '</span>';
        if (G.flags.combine === mt.night && ev.closing) h += '<span class="mg-tag red">As agreed: tempo only</span>'; else if (!tt) h += '<span>' + seg('evPlan', planOpts(G, ev, o), o.plan || 'plan', { i }) + '</span>';
        h += '</div>';
      }
      h += '</div>';
    });
    h += '</div></div><div class="mg-stack"><div class="mg-p"><h3>Standings' + info(STAND_TIP, 'Standings') + '</h3>' + standings(G) + '</div><div class="mg-p"><h3>Your pair' + info(TANK_TIP, 'The tank') + '</h3>' + pairPanel(G) + '</div>' + gearPanel(G) + '<div class="mg-p"><h3>Sponsors\' wishes</h3>' + wishes(G) + '</div></div></div></div>';
    return h;
  }

  // ---------- the race viewer ----------
  function scrEvent(G) {
    const sp = RUN.spec, o = G.mt.orders[G.mt.ei] || {}, tt = sp.event === 'flying' || sp.event === 'tt500';
    let h = '<div class="mg-wrap"><div class="mg-view"><div class="mg-stack"><canvas id="mgCv" width="900" height="520"></canvas><div class="mg-bar"><i id="mgProg" style="width:0%"></i></div>';
    h += '<div class="mg-p dark"><div class="mg-row between"><div class="mg-row">' + seg('speed', [['4', '4×'], ['8', '8×'], ['20', '20×'], ['60', '60×']], String(RUN.speed)) + btn('skip', ic('flash') + ' Result', { cls: 'sm' }) + '</div>' + (tt ? '' : '<div class="mg-row">' + seg('order', planOpts(G, MG.nightProgramme(G.mt.night)[G.mt.ei], o), o.plan || 'plan') + '</div>') + '</div></div></div>';
    h += '<div class="mg-stack"><div class="mg-p dark"><h3 id="mgHead">' + esc(sp.label.split(' (')[0]) + '</h3><div id="mgSide"></div></div><div class="mg-p dark"><h3>The speaker</h3><div class="mg-feed" id="mgFeed"></div></div></div></div></div>';
    return h;
  }
  function fmtT(t) { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
  function raceStatus(R) {
    if (R.tt) return R.tt.phase === 'windup' ? 'winding up' : R.tt.time ? R.tt.time.toFixed(3) + ' s' : 'on the clock';
    if (R.elim) return R.teams.filter(t => !t.out).length + ' left';
    if (R.timed && R.time < R.clock) return fmtT(R.clock - R.time) + ' then ' + R.endLaps + ' laps';
    return 'lap ' + Math.min(R.laps, (R.lapsDone || 0) + 1) + ' of ' + R.laps;
  }
  function drawRace() {
    const cv = $('mgCv'), R = RUN.R; if (!cv || !R) return;
    const c = cv.getContext('2d'), Wd = cv.width, Hd = cv.height, half = SIM.STRAIGHT / 2 + SIM.R_BEND + SIM.W, halfY = SIM.R_BEND + SIM.W, k = Math.min((Wd - 30) / (2 * half), (Hd - 30) / (2 * halfY));
    const P = (s, h) => { const p = SIM.posXY(s, h); return [Wd / 2 + p[0] * k, Hd / 2 + p[1] * k]; };
    const ring = h => { c.beginPath(); for (let s = 0; s <= SIM.LAP; s += 1.5) { const p = P(s % SIM.LAP, h); if (s === 0) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); } c.closePath(); };
    c.clearRect(0, 0, Wd, Hd); c.fillStyle = '#050c10'; c.fillRect(0, 0, Wd, Hd);
    // the boards, lighter towards the top of the banking, with the blue band at the foot
    ring(1.08); c.fillStyle = '#10212a'; c.fill();
    const g = c.createRadialGradient(Wd / 2, Hd / 2, halfY * k * 0.55, Wd / 2, Hd / 2, half * k); g.addColorStop(0, '#b98c55'); g.addColorStop(1, '#e2b576');
    ring(1); c.fillStyle = g; c.fill(); ring(0); c.fillStyle = '#2aa6dd'; c.fill(); ring(-0.14); c.fillStyle = '#0d2530'; c.fill();
    c.lineWidth = 1.5; ring(SIM.LANE.sprint + 0.07); c.strokeStyle = 'rgba(200,40,40,.9)'; c.stroke(); ring(SIM.LANE.relay - 0.12); c.strokeStyle = 'rgba(30,70,150,.75)'; c.stroke();
    { const a = P(0, 0), b = P(0, 1); c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
    // the track centre: your sponsors' boards, then the race and where it stands
    const G = UI.G, ds = deals(G).slice(0, 3), bw = 150, bh = 26;
    ds.forEach((d, i) => { const sp = spOf(d.sid), x = Wd / 2 + (i - (ds.length - 1) / 2) * (bw + 10) - bw / 2, y = Hd / 2 + 48; c.fillStyle = sp.col[0]; c.fillRect(x, y, bw, bh); c.fillStyle = sp.col[1]; c.fillRect(x + bw - 16, y, 16, bh); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.5; c.strokeRect(x, y, bw, bh);
      const n = parseInt(sp.col[0].slice(1), 16), lt = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150; c.fillStyle = lt ? '#101c22' : '#fff'; c.font = '700 15px Barlow Condensed, Arial Narrow, sans-serif'; c.textAlign = 'center'; c.fillText(sp.short.toUpperCase().slice(0, 18), x + bw / 2 - 8, y + 18, bw - 26); });
    c.textAlign = 'center'; c.fillStyle = '#eaf3f2'; c.font = '700 34px Barlow Condensed, Arial Narrow, sans-serif'; c.fillText(RUN.spec.label.split(' (')[0].toUpperCase(), Wd / 2, Hd / 2 - 22);
    c.font = '700 26px Barlow Condensed, Arial Narrow, sans-serif'; c.fillStyle = '#d9a865'; c.fillText(raceStatus(R).toUpperCase(), Wd / 2, Hd / 2 + 12);
    if (R.time < 0) { c.font = '500 14px Barlow, sans-serif'; c.fillStyle = '#8ea7ad'; c.fillText('rolling to the start', Wd / 2, Hd / 2 + 34); }
    for (const pass of [0, 1]) for (const r of R.riders) {
      const me = r.team === R.player; if ((pass === 1) !== me) continue;
      if (r.role !== 'active' && r.role !== 'rest' && r.role !== 'down') continue;
      const p = P(r.s, r.h);
      if (r.role === 'rest') { c.beginPath(); c.arc(p[0], p[1], me ? 5 : 3.5, 0, 7); c.strokeStyle = r.team.color; c.lineWidth = 2; c.stroke(); continue; }
      if (me) { c.beginPath(); c.arc(p[0], p[1], 14 + 3 * Math.sin(performance.now() / 180), 0, 7); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; c.stroke(); }
      c.beginPath(); c.arc(p[0], p[1], me ? 8.5 : 6.5, 0, 7); c.fillStyle = r.role === 'down' ? '#f04a4a' : r.team.color; c.fill(); c.lineWidth = me ? 3 : 1.5; c.strokeStyle = me ? '#fff' : '#050c10'; c.stroke();
      if (me) { c.font = '700 15px Barlow Condensed, Arial Narrow, sans-serif'; const w = c.measureText(r.name.toUpperCase()).width + 10; c.fillStyle = 'rgba(5,12,16,.8)'; c.fillRect(p[0] + 13, p[1] - 10, w, 20); c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(r.name.toUpperCase(), p[0] + 18, p[1] + 5); c.textAlign = 'center'; }
    }
  }
  function sideHtml() {
    const R = RUN.R, G = UI.G, rows = SIM.eventResult(R), tt = !!R.tt;
    let h = '<div class="small dim" style="margin-bottom:4px">' + raceStatus(R) + (R.elim || tt || R.event === 'scratch' ? '' : ' · next sprint lap ' + R.nextSprintLap) + '</div><table><tr><th>#</th><th>Team</th>' + (tt ? '<th class="n">Time</th>' : R.elim ? '<th></th>' : '<th class="n">Laps</th><th class="n">Pts</th>') + '</tr>';
    for (const x of rows) { const id = MG.SLOT_IDS[x.num - 1], t = R.teams[x.num - 1];
      h += '<tr class="' + (id === 'P' ? 'me' : '') + '"><td>' + x.pos + '</td><td class="t">' + tdot(id) + short(id) + '</td>' + (tt ? '<td class="n">' + (x.time >= 99 ? '—' : x.time.toFixed(3)) + '</td>' : R.elim ? '<td class="n small">' + (t.elimOut ? 'out' : t.out ? 'crashed' : '') + '</td>' : '<td class="n">' + (x.laps > 0 ? '+' : '') + x.laps + '</td><td class="n">' + x.pts + '</td>') + '</tr>'; }
    return h + '</table>';
  }
  function feedPush(k, t) { RUN.feed.unshift({ k, t }); if (RUN.feed.length > 40) RUN.feed.length = 40; }
  function updateSide(force) {
    const R = RUN.R, now = performance.now();
    while (RUN.evN < R.events.length) { const e = R.events[RUN.evN++]; feedPush(e.kind, e.text.replace(/\((\d+)\)/g, (m, n) => '(' + MG.teamInfo(UI.G, MG.SLOT_IDS[+n - 1]).short + ')').replace(/^You /, MG.teamName(UI.G) + ' ')); }
    if (!force && now - RUN.sideAt < 250) return; RUN.sideAt = now;
    const s = $('mgSide'), f = $('mgFeed'), p = $('mgProg'); if (!s) return;
    s.innerHTML = sideHtml(); f.innerHTML = RUN.feed.slice(0, 12).map(x => '<div class="' + x.k + '">' + esc(x.t) + '</div>').join(''); p.style.width = Math.round(MG.progress(R) * 100) + '%';
  }
  function tick(token) {
    if (token !== RUN.token || UI.view !== 'event') return;
    const R = RUN.R, now = performance.now();
    if (RUN.mode === 'quick') { const t0 = performance.now(); while (!R.finished && performance.now() - t0 < 30) for (let i = 0; i < 60 && !R.finished; i++) MG.stepRace(R, 0.025); }
    else { const dt = RUN.last ? Math.min(0.1, (now - RUN.last) / 1000) : 0.016; RUN.acc += dt * RUN.speed; const t0 = performance.now(); while (RUN.acc >= 0.025 && !R.finished && performance.now() - t0 < 22) { MG.stepRace(R, 0.025); RUN.acc -= 0.025; } if (RUN.acc > 2) RUN.acc = 0; }
    RUN.last = now;
    drawRace(); updateSide(R.finished);
    if (R.finished) { if (RUN.fin) return; RUN.fin = true; setTimeout(() => finishEvent(MG.harvest(R)), RUN.mode === 'quick' ? 0 : 600); return; }      // once only, however the end was reached
    if (RUN.mode === 'quick') setTimeout(() => tick(token), 0); else requestAnimationFrame(() => tick(token));
  }
  function startEvent(mode, chain) {
    const G = UI.G; RUN.spec = MG.eventSpec(G); RUN.mode = mode; RUN.chain = !!chain; RUN.token++;
    if (mode === 'ride') {
      MG.ride.start(RUN.spec, H => { $('mg').hidden = false; finishEvent(H); }, () => { $('mg').hidden = false; G.mt.retry = (G.mt.retry || 0) + 1; UI.view = null; MG.toast('Ride abandoned. The race has not been run.'); MG.render(); });
      return;
    }
    RUN.R = MG.makeRace(RUN.spec, true); RUN.fin = false; RUN.evN = 0; RUN.acc = 0; RUN.last = 0; RUN.sideAt = 0; RUN.feed = [];
    for (const p of G.mt.primes.filter(p => p.ei === G.mt.ei).reverse()) feedPush('prime', 'The speaker: "A prime of ' + primeText(p).replace('€', '€ ').replace('€ ', '€') + '!"');
    UI.view = 'event'; MG.render(); const tk = RUN.token; requestAnimationFrame(() => tick(tk));
  }
  function finishEvent(H) {
    const G = UI.G; if (!G || !G.mt || G.mt.phase !== 'night') return;      // the career was closed while the race ran
    const out = MG.applyResult(G, RUN.spec, H); MG.save();
    if (RUN.chain && G.mt.phase === 'night') { startEvent('quick', true); return; }
    if (out.row.pos === 1) setTimeout(MG.confetti, 250);
    UI.view = { t: 'result', out, tt: !!(SIM.EVENTS[RUN.spec.event] || {}).tt, label: RUN.spec.label, event: RUN.spec.event, over: H.over }; MG.render();
  }
  // ---------- an event's result ----------
  function scrResult(G, v) {
    const out = v.out, row = out.row, mt = G.mt, p = out.res.slice(0, 3);
    let h = '<div class="mg-wrap"><div class="mg-cols"><div class="mg-p"><div class="mg-row between"><h2 style="margin:0">' + esc(v.label.split(' (')[0]) + '</h2><div><span class="mg-big" style="color:var(--boards)">' + ord(row.pos) + '</span></div></div>';
    h += '<div style="margin:8px 0">' + (row.placing ? '<span class="mg-tag green">+' + row.placing + ' points</span>' : '<span class="mg-tag">no points</span>') + (row.lapsTo ? '<span class="mg-tag ' + (row.lapsTo > 0 ? 'green' : 'red') + '">' + (row.lapsTo > 0 ? '+' : '') + row.lapsTo + ' lap' + (Math.abs(row.lapsTo) > 1 ? 's' : '') + '</span>' : '') + (out.prize ? '<span class="mg-tag gold">Prize ' + eur(out.prize) + '</span>' : '') + (row.sprints ? '<span class="mg-tag blue">' + row.sprints + ' sprint' + (row.sprints > 1 ? 's' : '') + ' won</span>' : '') + (row.laps ? '<span class="mg-tag blue">' + row.laps + ' lap' + (row.laps > 1 ? 's' : '') + ' taken</span>' : '') + (v.over === 'crash' ? '<span class="mg-tag red">A heavy fall ended your race</span>' : '') + '</div>';
    h += '<div class="mg-podium">' + p.map((x, i) => '<div class="p' + (i + 1) + (x.id === 'P' ? ' me' : '') + '"><b>' + (i + 1) + '</b><span>' + short(x.id) + '</span></div>').join('') + '</div>';
    h += '<div class="mg-scroll"><table class="stag"><tr><th>#</th><th>Team</th>' + (v.tt ? '<th class="n">Time</th>' : '<th class="n">Laps</th><th class="n">Race pts</th>') + '<th class="n">Standings</th></tr>';
    for (const x of out.res) h += '<tr class="' + (x.id === 'P' ? 'me' : '') + '"><td>' + x.pos + '</td><td class="t">' + tdot(x.id) + short(x.id) + '</td>' + (v.tt ? '<td class="n">' + (x.time >= 99 ? 'no time' : x.time.toFixed(3) + ' s') + '</td>' : '<td class="n">' + (x.laps > 0 ? '+' : '') + x.laps + '</td><td class="n">' + x.pts + '</td>') + '<td class="n">' + (x.placing ? '+' + x.placing : '–') + (x.lapsToOverall ? ' · ' + (x.lapsToOverall > 0 ? '+' : '') + x.lapsToOverall + ' lap' : '') + '</td></tr>';
    h += '</table></div></div><div class="mg-stack">';
    const seen = row.x >= 6 ? ['The jersey was everywhere', 100] : row.x >= 2.5 ? ['A good showing', 62] : row.x > 0 ? ['A glimpse of the jersey', 28] : ['Nobody saw you', 4];
    h += '<div class="mg-p"><h3>What the sponsors saw' + info('Wins, podiums, sprints, laps taken and primes all put the jersey in front of the crowd. That is what moves a sponsor\'s mood each night.', 'Being seen') + '</h3><div class="mg-mid" style="margin-bottom:6px">' + seen[0] + '</div>' + meter(seen[1], seen[1] > 50 ? '' : seen[1] > 20 ? 'warn' : 'bad');
    if (out.primes.length) h += '<div style="margin-top:8px">' + out.primes.map(q => '<span class="mg-tag ' + (q.to === 'P' ? 'green' : '') + '"' + tipAttr(primeText(q).replace(/&[a-z]+;/g, ''), 'Prime') + '>Prime ' + eur(q.amount) + ' → ' + (q.to === 'P' ? 'you' : q.to ? short(q.to) : 'nobody') + '</span>').join('') + '</div>';
    h += out.notes.map(n => '<p class="neg b" style="margin-top:8px">' + esc(n) + '</p>').join('') + '</div>';
    h += '<div class="mg-p"><h3>Standings' + info(STAND_TIP, 'Standings') + '</h3>' + standings(G, 6) + '</div>';
    h += '<div class="mg-row end">' + btn('nextEv', mt && mt.phase === 'night' ? 'Next: ' + MG.EVNAME[MG.nightProgramme(mt.night)[mt.ei].event].toLowerCase() + ' ▸' : 'End of the night ▸', { cls: 'go' }) + '</div></div></div></div>';
    return h;
  }
  // ---------- the end of a night ----------
  const PLAN_UI = { massage: ['bed', 'Massage, early night', ['Fresher legs tomorrow']], sponsor: ['glass', "Sponsors' table", ['Two biggest sponsors +', 'Legs −']], bar: ['beer', "Supporters' bar", ['Supporters +', 'Mood +', 'Legs −']], brief: ['video', 'Video briefing', ['Understanding +', 'Drafting + tomorrow']] };
  function scrNightEnd(G) {
    const mt = G.mt, sum = mt.sum, fin = mt.phase === 'final', city = D.CITIES[mt.ci], nres = mt.results.filter(r => r.night === mt.night), pend = G.card && !G.card.done;
    let h = '<div class="mg-wrap"><div class="mg-hero"><div class="eyebrow">' + esc(city.name) + (fin ? ' · final classification' : ' · after night ' + mt.night) + '</div><div class="mg-row between"><h2>' + (fin ? 'You finish ' : 'You are ') + ord(sum.pos) + '</h2>' + nightDots(mt) + '</div><div>' + nres.map(r => '<span class="mg-tag ' + (r.pos === 1 ? 'gold' : r.pos <= 3 ? 'green' : '') + '">' + esc(r.label.split(' (')[0].replace('Opening ', '').replace('Closing ', '').replace('The final ', '')) + ' ' + ord(r.pos) + '</span>').join('') + (sum.fans > 0 ? '<span class="mg-tag blue">+' + sum.fans + ' supporters</span>' : '') + '</div>' + (fin ? btn('accounts', 'Do the accounts ▸', { cls: 'go' }) : '') + '</div>';
    h += '<div class="mg-cols"><div class="mg-stack">' + sum.lines.map(l => '<div class="mg-p"><b>' + esc(l) + '</b></div>').join('');
    if (!fin) h += MG.ui.cardHtml(G);
    if (!fin) h += '<div class="mg-p"><h3>The rest of the night</h3><div class="mg-grid tight">' + Object.keys(MG.PLANS).map(k => { const u = PLAN_UI[k]; return '<div class="mg-card' + (pend ? '' : ' pk') + '"' + (pend ? ' style="opacity:.45"' : ' role="button" tabindex="0" data-a="plan" data-v="' + k + '"') + ' data-tip="' + esc(u[1] + '|' + MG.PLANS[k].d) + '"><div style="color:var(--boards)">' + ic(u[0], 28) + '</div><h4>' + u[1] + '</h4><div class="mg-effect">' + u[2].map(e => '<span class="mg-tag ' + (/−/.test(e) ? 'red' : 'green') + '">' + e + '</span>').join('') + '</div></div>'; }).join('') + '</div></div>';
    h += '<div class="mg-p mg-paper"><div class="mast">De Pistekrant<small>' + esc(city.name) + ', night ' + mt.night + '</small></div>' + sum.heads.map((x, i) => '<p class="' + (i ? 'hl2' : 'hl') + '">' + esc(x) + '</p>').join('') + '</div>';
    h += '</div><div class="mg-stack"><div class="mg-p"><h3>' + (fin ? 'Final classification' : 'Standings') + info(STAND_TIP, 'Standings') + '</h3>' + standings(G) + '</div>';
    h += '<div class="mg-p"><h3>Sponsors tonight</h3>' + (sum.sat.length ? '<table>' + sum.sat.map(s => { const d = deals(G).find(x => x.sid === s.sid); return '<tr><td class="t">' + dot(spOf(s.sid).col[0]) + esc(spOf(s.sid).short) + '</td><td style="width:90px">' + (d ? meter(d.sat) : '') + '</td><td class="n"><span class="mg-tag ' + (s.d < 0 ? 'red' : s.d > 0 ? 'green' : '') + '">' + (s.d > 0 ? '+' : '') + s.d + '</span></td></tr>'; }).join('') + '</table>' : '<p class="dim">Nobody to please.</p>') + '</div>';
    if (!fin) h += '<div class="mg-p"><h3>Your pair' + info(TANK_TIP, 'The tank') + '</h3>' + pairPanel(G) + '</div>';
    return h + '</div></div></div>';
  }
  function scrReport(G) {
    const rep = G.lastReport, S = G.phase === 'seasonEnd' ? G.seasonEnd : null;
    let h = '<div class="mg-wrap"><div class="mg-hero"><div class="eyebrow">' + esc(rep.race) + '</div><h2>' + ord(rep.pos) + ' · ' + (rep.net >= 0 ? 'made ' : 'lost ') + eur(Math.abs(rep.net)) + '</h2><div><span class="mg-tag gold">' + rep.seriesPts + ' series points</span>' + (rep.fans > 0 ? '<span class="mg-tag blue">+' + rep.fans + ' supporters</span>' : '') + '<span class="mg-tag">Reputation ' + Math.round(G.rep) + '</span></div>' + btn('toOffice', G.phase === 'over' ? 'Continue ▸' : S ? 'The winter is over ▸' : 'Back to the office ▸', { cls: 'go' }) + '</div>';
    h += '<div class="mg-cols even"><div class="mg-stack">' + rep.lines.map(l => '<div class="mg-p neg b">' + esc(l) + '</div>').join('') + '<div class="mg-p"><h3>Sponsors\' wishes</h3><table>' + (rep.goals.map(g => '<tr><td class="t">' + dot(spOf(g.sid).col[0]) + '<b>' + esc(spOf(g.sid).short) + '</b><div class="small dim">' + esc(g.text) + '</div></td><td class="n">' + '<span class="mg-tag ' + (g.ok ? 'green' : 'red') + '">' + (g.ok ? '+' + eur(g.bonus) : 'not granted') + '</span>' + (g.mw > 1 ? '<span class="mg-tag gold">home ×' + g.mw + '</span>' : '') + '</td></tr>').join('') || '<tr><td class="t dim">No sponsors.</td></tr>') + '</table></div></div>';
    h += '<div class="mg-p"><h3>The accounts</h3>' + MG.ui.reportHtml(rep) + '<div class="mg-row between" style="margin-top:10px"><span class="dim">In the bank</span><span class="mg-big ' + (G.cash < 0 ? 'neg' : '') + '">' + eur(rep.cash) + '</span></div></div></div></div>';
    return h;
  }
  function scrSeasonEnd(G) {
    const S = G.seasonEnd;
    let h = '<div class="mg-wrap"><div class="mg-hero"><div class="eyebrow">Winter ' + S.season + ' is over</div><h2>' + ord(S.pos) + ' in the winter series</h2><div><span class="mg-tag gold">Series prize ' + eur(S.prize) + '</span><span class="mg-tag">Bank ' + eur(G.cash) + '</span></div>' + btn('nextWinter', 'Plan winter ' + G.season + ' ▸', { cls: 'go' }) + '</div>';
    h += '<div class="mg-cols even"><div class="mg-p"><h3>Final series table</h3><table class="stag"><tr><th>#</th><th>Team</th><th class="n">Points</th></tr>' + S.table.map((x, i) => '<tr class="' + (x.id === 'P' ? 'me' : '') + '"><td>' + (i + 1) + '</td><td class="t">' + tdot(x.id) + short(x.id) + '</td><td class="n">' + x.pts + '</td></tr>').join('') + '</table></div>';
    h += '<div class="mg-stack"><div class="mg-p"><h3>Sponsors</h3>' + S.lines.filter(l => /target/.test(l)).map(l => '<p>' + esc(l) + '</p>').join('') + S.renew.map(n => '<span class="mg-tag green">' + esc(n) + ' offers new terms</span>').join('') + S.left.map(n => '<span class="mg-tag red">' + esc(n) + ' leaves</span>').join('') + (!S.renew.length && !S.left.length ? '<span class="mg-tag">Every contract runs on</span>' : '') + '</div>';
    h += '<div class="mg-p"><h3>Riders' + info('Riders under 25 grow over the summer. From 31 they lose a little speed; from 36 they may retire.', 'A year older') + '</h3>' + (S.riders.map(l => '<p>' + esc(l) + '</p>').join('') || '<p class="dim">Contracts run on.</p>') + S.lines.filter(l => !/target/.test(l)).map(l => '<p class="small dim">' + esc(l) + '</p>').join('') + '</div></div></div></div>';
    return h;
  }
  function scrOver(G) {
    return '<div class="mg-title"><div class="mg-hero" style="width:100%"><div class="eyebrow">The bank has called</div><h2>The team folds</h2><div><span class="mg-tag">' + G.stats.meetings + ' meetings</span><span class="mg-tag">' + G.stats.wins + ' race wins</span>' + G.palmares.map(p => '<span class="mg-tag gold">' + esc(p.t) + '</span>').join('') + '</div>' + btn('new', 'Start again ▸', { cls: 'go' }) + '</div></div>';
  }


  // ---------- drawing the page ----------
  let lastKey = '', shown = { cash: null };
  const TOPIC = { money: 'Bank', star: 'Reputation', fans: 'Supporters' };
  function countTo(el, from, to, fmt) { const t0 = performance.now(), step = now => { const k = Math.min(1, (now - t0) / 600), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1 && el.isConnected) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  MG.render = () => {
    const G = UI.G; let tabs = '', body = '', key = 'title';
    if (!G) body = MG.ui.scr.scrTitle();
    else if (G.phase === 'setup') { body = MG.ui.scr.scrSetup(); key = 'setup' + UI.setup.step; }
    else if (UI.view === 'event') { body = scrEvent(G); key = 'event'; }
    else if (UI.view && UI.view.t === 'result') { body = scrResult(G, UI.view); key = 'result' + G.mt.results.length; }
    else if (UI.view === 'report' && G.lastReport) { body = scrReport(G); key = 'report'; }
    else if (G.phase === 'over') { body = scrOver(G); key = 'over'; }
    else if (G.phase === 'seasonEnd') { body = scrSeasonEnd(G); key = 'send'; }
    else if (G.phase === 'meeting' && G.mt) { const p = G.mt.phase; body = p === 'arrive' ? scrArrive(G) : p === 'night' ? scrNight(G) : scrNightEnd(G); key = 'mt' + p + G.mt.night; }
    else { const x = MG.ui.scr.scrHub(); tabs = x.tabs; body = x.body; key = G.phase + UI.tab; }
    const b = $('mgBody'), fresh = key !== lastKey, keep = fresh ? 0 : b.scrollTop; lastKey = key;
    MG.hideTip();
    $('mgTabs').innerHTML = tabs; $('mgTabs').style.display = tabs ? '' : 'none'; b.classList.toggle('enter', fresh); b.innerHTML = body; b.scrollTop = keep;
    const top = $('mgKv');
    if (G && G.phase !== 'setup') {
      const c = MG.teamCols(G); $('mgTeam').innerHTML = dot(c[0]) + '<span>' + esc(MG.teamName(G)) + '</span>';
      top.innerHTML = [['money', eur(G.cash), G.cash < 0], ['star', Math.round(G.rep)], ['fans', G.fans.toLocaleString('en')]].map(x => '<div class="' + (x[2] ? 'neg' : '') + '" data-tip="' + TOPIC[x[0]] + '">' + ic(x[0], 17) + '<small>' + TOPIC[x[0]] + '</small><span>' + x[1] + '</span></div>').join('');
      if (shown.cash != null && shown.cash !== G.cash && Math.abs(shown.cash - G.cash) > 1) countTo(top.querySelector('span'), shown.cash, G.cash, v => eur(v));
      shown.cash = G.cash;
    } else { $('mgTeam').innerHTML = ''; top.innerHTML = ''; shown.cash = null; }
    $('mgMenuB').style.display = G ? '' : 'none';
    if (UI.view === 'event') { drawRace(); updateSide(true); }
  };
  // a win deserves confetti, in the team's colours
  MG.confetti = () => {
    const G = UI.G; if (!G || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    const cols = MG.teamCols(G).concat(['#d9a865', '#ffffff']), root = $('mg');
    for (let i = 0; i < 60; i++) { const p = document.createElement('i'); p.className = 'mg-conf'; p.style.left = Math.random() * 100 + 'vw'; p.style.background = cols[i % cols.length]; p.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px'); p.style.animationDuration = 1.6 + Math.random() * 1.6 + 's'; p.style.animationDelay = Math.random() * 0.5 + 's'; root.appendChild(p); setTimeout(() => p.remove(), 4000); }
  };
  // pop-out boxes: hover or focus with a mouse or keyboard, tap on a touch screen
  let tipEl = null, tipFor = null;
  MG.hideTip = () => { if (tipEl) { tipEl.remove(); tipEl = null; tipFor = null; } };
  function showTip(el) {
    MG.hideTip(); const raw = el.getAttribute('data-tip'); if (!raw) return;
    const i = raw.indexOf('|'), head = i > 0 ? raw.slice(0, i) : '', text = i > 0 ? raw.slice(i + 1) : raw;
    tipEl = document.createElement('div'); tipEl.className = 'mg-tip'; tipEl.setAttribute('role', 'tooltip'); tipEl.innerHTML = (head ? '<b>' + esc(head) + '</b>' : '') + esc(text); $('mg').appendChild(tipEl); tipFor = el;
    const r = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    let x = clamp(r.left + r.width / 2 - t.width / 2, 8, vw - t.width - 8), y = r.bottom + 8; if (y + t.height > vh - 8) y = Math.max(8, r.top - t.height - 8);
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  }


  // ---------- buttons ----------
  // the page may run where the browser's own confirm box is not allowed, so anything that cannot be undone asks for a second press instead
  let sureKey = '', sureAt = 0;
  function sure(d, msg) { const k = d.a + '|' + (d.id || d.role || ''); if (sureKey === k && Date.now() - sureAt < 6000) { sureKey = ''; return true; } sureKey = k; sureAt = Date.now(); MG.toast(msg + ' Press again to confirm.'); return false; }
  const ACT = {
    tab: d => { UI.tab = d.v; },
    new: d => { if (MG.load() && !sure(d, 'This replaces the saved career.')) return true; UI.G = MG.newCareer({}); UI.setup = { step: 0, name: '', diff: 'normal', S: null, R: null, sp: null }; UI.view = null; },
    saveMove: () => { UI.move = !UI.move; },
    saveCopy: () => { const t = $('mgExport'); if (!t) return true; t.select(); const done = () => MG.toast('Copied. Now paste it into the other copy of the game.'); try { navigator.clipboard.writeText(t.value).then(done, () => { document.execCommand('copy'); done(); }); } catch (e) { try { document.execCommand('copy'); done(); } catch (e2) { MG.toast('Select the text and copy it yourself.'); } } return true; },
    saveFile: () => { if (window.top !== window) { MG.toast('Files cannot be downloaded from here: use Copy instead.'); return true; } try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([MG.saveText()], { type: 'application/json' })); a.download = 'six-day-manager-save.json'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { MG.toast('This copy of the game cannot download files here: use Copy instead.'); } return true; },
    saveIn: d => { const t = $('mgImport'), text = t ? t.value : ''; if (!text.trim()) { MG.toast('Paste the saved career first.'); return true; } if (MG.load() && !sure(d, 'This replaces the career saved here.')) return true; const e = MG.importSave(text); if (e) { MG.toast(e); return true; } UI.move = false; UI.G = MG.load(); UI.view = null; UI.tab = 'office'; MG.toast('Career loaded. Carry on.'); },
    continue: () => { UI.G = MG.load(); UI.view = null; UI.tab = 'office'; },
    exit: () => { $('mg').hidden = true; },
    diff: d => { grabName(); UI.setup.diff = d.v; },
    setupNext: () => { const st = UI.setup; grabName(); if (st.step === 0) { const name = st.name || 'De Ploegleider'; UI.G = MG.newCareer({ name, diff: st.diff }); st.S = st.R = st.sp = null; } st.step++; },
    setupBack: () => { UI.setup.step = Math.max(0, UI.setup.step - 1); },
    pickRider: d => { UI.setup[UI.G.riders[d.id].type] = d.id; },
    pickSponsor: d => { UI.setup.sp = +d.i; },
    setupDone: () => { const st = UI.setup; MG.finishSetup(UI.G, st.S, st.R, st.sp); UI.tab = 'office'; MG.save(); },
    card: d => { MG.resolveCard(UI.G, +d.i); },
    travel: () => { const G = UI.G, why = MG.ready(G); if (why) { MG.toast(why); return; } G.card = null; MG.startMeeting(G); UI.view = null; },
    showReport: () => { UI.view = 'report'; },
    renew: d => { MG.renewRider(UI.G, d.id, 2); }, letgo: d => { if (!sure(d, 'He will join the riders for hire.')) return true; MG.letGo(UI.G, d.id); },
    release: d => { if (!sure(d, 'Releasing him costs the pay-off shown.')) return true; const e = MG.releaseRider(UI.G, d.id); if (e) MG.toast(e); },
    haggle: d => { MG.toast(MG.haggle(UI.G, UI.G.offers[+d.i])); },
    sign: d => { MG.signDeal(UI.G, UI.G.offers[+d.i]); if (!UI.G.seasonGoal) MG.setSeasonGoal(UI.G); }, decline: d => { UI.G.offers.splice(+d.i, 1); },
    hire: d => { const e = MG.hire(UI.G, UI.G.market.staff[+d.i]); if (e) MG.toast(e); }, fire: d => { if (!sure(d, 'Letting them go costs one meeting\'s wage.')) return true; MG.fire(UI.G, d.role); },
    upgrade: d => { const e = MG.upgrade(UI.G, d.f); if (e) MG.toast(e); },
    signRider: d => { const e = MG.signRider(UI.G, d.id, 2); MG.toast(e || 'Signed. Add his meetings in the season plan.'); },
    train: d => { const G = UI.G; G.riders[d.id].train = d.v; if (!G.mt || G.phase !== 'meeting') MG.splan(G, d.id).train[G.mi] = d.v; },
    devPlan: d => { const r = UI.G.riders[d.id], p = MG.planOf(r); p.id = d.v; if (d.v !== 'custom') p.build = MG.DEV[d.v].build.slice(); if (p.build.includes(p.drop)) p.drop = null; r.train = 'develop'; },
    planStat: d => { const r = UI.G.riders[d.id], p = MG.planOf(r), i = p.build.indexOf(d.v); if (i >= 0) p.build.splice(i, 1); else if (p.build.length < 3) p.build.push(d.v); else MG.toast('Three stats at most. Take one off first.'); if (p.drop === d.v) p.drop = null; },
    toTrack: () => { UI.G.mt.phase = 'night'; },
    gear: d => { UI.G.mt.gear = d.v; },
    evRider: d => { UI.G.mt.orders[+d.i].rider = d.v; }, evPlan: d => { UI.G.mt.orders[+d.i].plan = d.v; },
    setGoal: d => { const G = UI.G; const o = G.mt.goals[d.id] || (G.mt.goals[d.id] = {}); o.g = d.v; if (d.v === 'allin' && !o.ev) o.ev = 'madison'; G.nextGoals = Object.assign({}, G.mt.goals); if (G.splan && G.splan[d.id]) { const p = G.splan[d.id]; p.goal[G.mt.ci] = d.v; if (o.ev) p.ev[G.mt.ci] = o.ev; } },
    run: d => { startEvent(d.v, false); return true; },
    runNight: () => { startEvent('quick', true); return true; },
    speed: d => { RUN.speed = +d.v; UI.G.set.speed = RUN.speed; document.querySelectorAll('#mg [data-a=speed]').forEach(b => b.classList.toggle('on', b.dataset.v === d.v)); return true; },
    order: d => { const G = UI.G; (G.mt.orders[G.mt.ei] || {}).plan = d.v; if (RUN.spec) { RUN.spec.plan = d.v; RUN.spec.goals = MG.raceGoals(G, RUN.spec); if (RUN.R) RUN.R.mgGoals = RUN.spec.goals; } document.querySelectorAll('#mg [data-a=order]').forEach(b => b.classList.toggle('on', b.dataset.v === d.v)); return true; },
    skip: () => { RUN.mode = 'quick'; RUN.token++; const tk = RUN.token; setTimeout(() => tick(tk), 0); return true; },
    nextEv: () => { UI.view = null; },
    plan: d => { const G = UI.G, lines = MG.sleep(G, d.v); G.card = null; if (lines.length) MG.toast(lines[0]); },
    accounts: () => { const rep = MG.endMeeting(UI.G); UI.view = 'report'; if (rep.pos === 1) setTimeout(MG.confetti, 250); },
    toOffice: () => { UI.view = null; UI.tab = 'office'; },
    nextWinter: () => { UI.G.phase = 'preseason'; UI.tab = 'office'; UI.view = null; },
    startWinter: () => { const G = UI.G, why = MG.ready(G); if (why) { MG.toast(why); return; } G.phase = 'hub'; G.card = null; MG.startMeeting(G); UI.view = null; },
    spRace: d => { const G = UI.G, p = MG.splan(G, d.id), m = +d.m; p.race[m] = !p.race[m]; if (!p.race[m]) p.target[m] = false; },
    spTrain: d => { const G = UI.G, p = MG.splan(G, d.id), m = +d.m, o = ['develop', 'sharpen', 'rest']; p.train[m] = o[(o.indexOf(p.train[m]) + 1) % 3]; if (m === G.mi && !G.mt) G.riders[d.id].train = p.train[m]; },
    spTarget: d => { const G = UI.G, p = MG.splan(G, d.id), m = +d.m; p.target[m] = !p.target[m]; if (p.target[m]) p.race[m] = true; },
    spSummer: d => { const p = MG.splan(UI.G, d.id), o = ['base', 'race', 'off']; p.summer = o[(o.indexOf(p.summer || 'base') + 1) % 3]; },
    spAuto: d => { const G = UI.G; MG.autoPlan(G, d.id); const v = MG.verdict(G, d.id); MG.toast(v.text); },
    menu: () => { const G = UI.G; if (!G) return; const m = $('mgMenu'); m.hidden = !m.hidden; m.innerHTML = '<div class="mg-p" style="position:absolute;right:12px;top:54px;z-index:70;width:min(320px,92vw);box-shadow:0 16px 40px rgba(0,0,0,.6)"><h3>Menu</h3><div class="mg-row between" style="margin-bottom:12px"><span>Crashes' + info('With crashes on, a bad fall puts a rider out for a few nights and a reserve or a stand-in rides.', 'Crashes') + '</span>' + seg('setCrash', [['1', 'On'], ['0', 'Off']], G.set.crashes ? '1' : '0') + '</div><div class="mg-row">' + btn('help', 'How it works') + btn('quit', 'Save and close') + (MG.ride && MG.ride.ok() && !MG.APP ? btn('exit', 'Racing game') : '') + btn('abandon', 'Delete career', { cls: 'quiet sm' }) + '</div></div>'; return true; },
    help: () => { $('mgMenu').hidden = false; $('mgMenu').innerHTML = '<div class="mg-p" style="position:absolute;left:50%;transform:translateX(-50%);top:56px;z-index:70;width:min(760px,94vw);max-height:82vh;overflow:auto;box-shadow:0 16px 40px rgba(0,0,0,.6)"><div class="mg-row between"><h2 style="margin:0">How it works</h2>' + btn('closeMenu', 'Close', { cls: 'sm' }) + '</div><div class="mg-grid tight" style="margin-top:12px">' + HELP.map(x => '<div class="mg-card"><div style="color:var(--boards)">' + ic(x[0], 26) + '</div><h4>' + x[1] + '</h4><div class="small" style="color:#cfe0df">' + x[2] + '</div></div>').join('') + '</div><p class="small dim" style="margin-top:10px">Hover over, or tap, anything with a dotted edge or an i for more. The game saves itself on this device.</p></div>'; return true; },
    closeMenu: () => { $('mgMenu').hidden = true; return true; },
    setCrash: d => { UI.G.set.crashes = d.v === '1'; $('mgMenu').hidden = true; },
    quit: () => { MG.save(); UI.G = null; UI.view = null; $('mgMenu').hidden = true; },
    abandon: d => { if (!sure(d, 'This deletes the career for good.')) return true; MG.wipe(); UI.G = null; UI.view = null; $('mgMenu').hidden = true; }
  };
  const HELP = [['squad', 'The winter', 'Six meetings, six nights each, ending in Ghent. Final place pays prize money and series points. Ghent pays double.'],
    ['play', 'A night', 'A Madison to open, a Madison to close, other races between. Pick who rides and the orders, then watch, take the result, or ride it yourself.'],
    ['flash', 'The tank', 'Racing empties it. Sleep refills most of it, less as the week goes on. Attacking costs more; saving legs costs less.'],
    ['jersey', 'Sponsors', 'Five places on the jersey. Each pays a retainer and has a wish. Get the jersey seen and treat them well, or they leave.'],
    ['star', 'Riders', 'One rating sums up twelve numbers; 68 is an average professional. The young improve with training; the old fade. Every rider has a character.'],
    ['money', 'Money', 'All settled after each meeting. Run the overdraft too deep and the bank closes the team.']];
  function grabName() { const n = $('mgName'); if (n) UI.setup.name = n.value.trim(); }
  const CHG = {
    saveOpen: (el) => { const f = el.files && el.files[0]; if (!f) return; f.text().then(t => { const ta = $('mgImport'); if (ta) ta.value = t; MG.toast('File read. Press "Load this career".'); }); },
    spGoal: (el) => { const G = UI.G, p = MG.splan(G, el.dataset.id), m = +el.dataset.m, [g, ev] = el.value.split(':'); p.goal[m] = g; if (ev) p.ev[m] = ev; },
    train: (el) => { UI.G.riders[el.dataset.id].train = el.value; },
    goalEv: (el) => { const G = UI.G; (G.mt.goals[el.dataset.id] || (G.mt.goals[el.dataset.id] = { g: 'allin' })).ev = el.value; G.nextGoals = Object.assign({}, G.mt.goals); if (G.splan && G.splan[el.dataset.id]) G.splan[el.dataset.id].ev[G.mt.ci] = el.value; },
    planDrop: (el) => { const r = UI.G.riders[el.dataset.id]; MG.planOf(r).drop = el.value || null; }
  };
  MG.boot = () => {
    const root = $('mg');
    root.addEventListener('click', e => {
      const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
      if (el.dataset.a !== 'menu' && !el.closest('#mgMenu')) $('mgMenu').hidden = true;
      const noRender = ACT[el.dataset.a] && ACT[el.dataset.a](el.dataset);
      if (UI.G && UI.G.phase !== 'setup' && UI.view !== 'event') MG.save();
      if (!noRender) MG.render();
    });
    root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('div[data-a]')) { e.preventDefault(); e.target.click(); } });
    root.addEventListener('mouseover', e => { const el = e.target.closest('[data-tip]'); if (el && el !== tipFor) showTip(el); else if (!el) MG.hideTip(); });
    root.addEventListener('mouseleave', () => MG.hideTip());
    root.addEventListener('mouseover', e => { const b = e.target.closest('.tr-opt'); if (!b) return; const dk = root.querySelector('.tr-decks[data-rid="' + b.dataset.id + '"]'); if (dk) dk.dataset.view = b.dataset.show; });
    root.addEventListener('mouseout', e => { const b = e.target.closest('.tr-opt'); if (!b || (e.relatedTarget && b.contains(e.relatedTarget))) return; const dk = root.querySelector('.tr-decks[data-rid="' + b.dataset.id + '"]'); if (dk) dk.dataset.view = dk.dataset.cur; });
    root.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (el) showTip(el); });
    root.addEventListener('focusout', () => MG.hideTip());
    root.addEventListener('click', e => { const el = e.target.closest('[data-tip]'); if (el && !el.closest('[data-a]') && !el.dataset.a) { if (tipFor === el) MG.hideTip(); else showTip(el); } else if (!el) MG.hideTip(); }, true);
    $('mgBody').addEventListener('scroll', () => MG.hideTip());
    root.addEventListener('change', e => { const el = e.target.closest('[data-c]'); if (!el) return; CHG[el.dataset.c](el); MG.save(); MG.render(); });
    root.addEventListener('toggle', e => { const el = e.target; if (el && el.dataset && el.dataset.o) UI.open[el.dataset.o] = el.open; }, true);
    UI.G = null; MG.render();
  };
})();
