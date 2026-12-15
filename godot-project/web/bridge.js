// Six Days: the door between the race engine (SIM, untouched) and the Godot front end.
// Runs in the browser beside the Godot canvas, and in node to record a replay for the desktop preview.
(function (root) {
  'use strict';
  const SIM = root.SIM, DT = 0.025, RC = { rest: 0, active: 1, down: 2, out: 3, off: 4 };
  const RULES = /*__RULES__*/{ rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
  const HEAD = 32, PER = 13;
  let R = null, acc = 0, evSeen = 0, sling = false, call = false, RES = null, rode = -1;   // rode: the id of your rider who was last racing
  // combo call-outs (slipstream, slings, drop-ins): the app's own rules, timed on the race clock
  let CUE = { items: [], lastT: -1e9, prev: {}, broken: false };
  function cueTrack() {
    if (R.opts.autopilot) return;
    const a = R.player.active, now = R.time, lq = R.lastQte, pv = CUE.prev;
    if (CUE.items.length && now - CUE.lastT > 6) { CUE.items = []; CUE.broken = false; }
    const add = (k, v, col, id) => { if (CUE.broken) { CUE.items = []; CUE.broken = false; } const it = { k, v, col, id, at: now, live: !!id }; CUE.items.push(it); if (CUE.items.length > 5) CUE.items.shift(); CUE.lastT = now; return it; };
    if (a && pv.id === a.id && a.slingT > (pv.slingT || 0) + 1) add('SLIPSTREAM', 1.2 * Math.max(pv.charge || 0, a.charge || 0) * 3.6, '#60a5fa');
    if (lq && lq.time !== pv.q) {
      pv.q = lq.time;
      if (lq.quality === 'missed') CUE.items = [];
      else {
        const v = R.tt ? R.tt.kick[lq.quality === 'perfect' ? 0 : lq.quality === 'good' ? 1 : 2] * 3.6 : lq.quality === 'perfect' ? 1.2 * 3.6 : lq.quality === 'good' ? null : -3.5 * 3.6, word = R.tt ? ' RELEASE' : ' SLING';   // a time trial's release has its own kicks
        if (lq.quality === 'fumble') { CUE.items = []; add('FUMBLED' + word, v, '#f87171'); CUE.broken = true; }
        else add(lq.quality.toUpperCase() + word, v, lq.quality === 'perfect' ? '#4ade80' : '#a3e635');
      }
    }
    for (const it of CUE.items) if (it.live && !(a && 'd' + a.id === it.id && a.diveT > 0)) it.live = false;
    if (a) { const kmh = a.diveT > 0 ? a.diveBoost * 3.6 : 0;
      if (kmh >= 2) { const it = CUE.items.find(x => x.live && x.id === 'd' + a.id); if (it) { if (kmh > it.v + 0.5) { it.v = kmh; CUE.lastT = now; } } else add('DROP IN', kmh, '#fbbf24', 'd' + a.id); } }
    pv.id = a ? a.id : -1; pv.slingT = a ? a.slingT : 0; pv.charge = a ? a.charge : 0;
  }
  // which teams a headline is about, read from its wording (the engine keeps only the text)
  function evTeams(text) {
    const out = new Set(); let m; const re = /\((\d+)\)/g;
    while ((m = re.exec(text))) out.add(+m[1]);
    const tm = /Teams? ([\d, and]+)/.exec(text); if (tm) for (const n of tm[1].match(/\d+/g) || []) out.add(+n);
    if (/\bYou\b|\bYour\b/.test(text)) out.add(R.player.num);
    return [...out];
  }
  // ---- multi-event programmes: one night or the six days (the app's own rules and words: PROG_INFO, saveGame, readSave, saveLine, showRes) ----
  // The save has its own key, so a programme saved in the app and one saved here do not overwrite each other.
  const SAVE_KEY = 'sixdays-godot-save-1';
  const PROG_INFO = {
    'night-short': ['One Night at the Six — short', 'The final night in about an hour: eight events, opening with a 3-minute Madison and closing with an 8-minute one.', 'about 1 hour · save between races'],
    night: ['One Night at the Six — long', 'The final night at full length: eight events, opening with a 20-minute Madison and closing with the 60-minute one.', 'about 2¼ hours · save between races'],
    'six-short': ['Six Days — short nights', 'All six nights, eight events a night, with short Madisons.', 'about 1 hour a night · save between races'],
    'six-full': ['Six Days — full length', 'All six nights with full-length Madisons, the longest on the final night.', 'about 2 hours a night · save between races']
  };
  let SIX = null, sixDone = null, curEv = null, CRASH = true;
  const oneNight = S => !!S && String(S.length).indexOf('night') === 0;
  const progMode = S => oneNight(S) ? S.length : S.length === 'full' ? 'six-full' : 'six-short';
  const evWhere = e => (SIX && oneNight(SIX) ? '' : 'night ' + e.night + ', ') + 'event ' + e.n + ' of ' + e.of;
  const oneRider = m => { const E = SIM.EVENTS[m]; return !!E && (!!E.solo || !!E.tt); };
  const ordinal = n => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
  function saveGame() {
    if (!SIX) return false;
    try {
      if (!SIM.sixCurrent(SIX)) { localStorage.removeItem(SAVE_KEY); return false; }
      localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, when: Date.now(), mode: progMode(SIX), crashes: CRASH, six: SIX })); return true;
    } catch (e) { return false; }
  }
  function readSave() { try { const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return d && d.v === 1 && d.six && d.six.table && PROG_INFO[d.mode] && SIM.sixCurrent(d.six) ? d : null; } catch (e) { return null; } }
  function saveLine(d) {
    const S0 = SIX; SIX = d.six; const e = SIM.sixCurrent(d.six), w = evWhere(e); SIX = S0;
    const t = new Date(d.when), mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][t.getMonth()];
    return PROG_INFO[d.mode][0] + ' · next: ' + EVNAME(e.event) + ' (' + w + ') · saved ' + t.getDate() + ' ' + mon + ', ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
  }
  // the classification, and what comes next: the lower half of the app's results screen (resultsHtml, standingsHtml, showRes)
  function sixBlock(hub) {
    const me = R.player, nx = SIM.sixCurrent(SIX), saved = nx ? saveGame() : false;
    if (!nx) { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
    const f = [0, 1].map(k => Math.round(SIX.nightFat[me.num][k] + SIX.tourFat[me.num][k])), tankOf = k => Math.max(15, 100 - f[k]);
    const x = { hub: !!hub, name: PROG_INFO[progMode(SIX)][0], mode: progMode(SIX),
      stTitle: oneNight(SIX) ? 'Standings on the night' : 'Six-day classification',
      stRows: SIM.sixRanking(SIX).map((q, i) => { const tm = R.teams.find(z => z.num === q.num); return { pos: i + 1, num: q.num, color: tm.color, name: tm.name, me: tm === me, laps: (q.laps > 0 ? '+' : '') + q.laps, pts: String(q.pts) }; }),
      stNote: 'Laps come from the Madison, points race and scratch; every 100 points adds a bonus lap.',
      tanks: 'Your tanks for the next event: ' + me.riders.map((r, k) => r.name + ' ' + tankOf(k) + '%').join(', ') + (nx && nx.n === 1 && nx.night > 1 ? ' (after a night\'s sleep)' : ''),
      hubHead: PROG_INFO[progMode(SIX)][0] + ' — ' + (SIX.history.length ? SIX.history.length + ' event' + (SIX.history.length > 1 ? 's' : '') + ' ridden' : 'not started'),
      next: null, over: null, note: '' };
    if (nx) {
      const E = SIM.EVENTS[nx.event], one = oneRider(nx.event), list = SIM.sixProgramme(nx.night, SIX.length);
      x.next = { head: 'Next race: ' + EVNAME(nx.event) + (nx.minutes ? ' (' + nx.minutes + ' minutes + 50 laps)' : '') + ' — ' + evWhere(nx),
        strip: list.map((e, i) => ({ t: (i < nx.n - 1 ? '✓ ' : '') + EVNAME(e.event) + (e.minutes ? ' ' + e.minutes + ' min' : ''), s: i < nx.n - 1 ? 'done' : i === nx.n - 1 ? 'next' : '' })),
        rl: one ? 'Your rider for this event' : 'Rider who starts', rs: E.tt ? 'Rides the timed laps. You start on your other rider, pacing the three wind-up laps' : one ? 'Only one of your pair rides it' : 'Your other rider waits in the relay lane for the first change',
        opts: [['S', 'Sprinter — ' + SIM.PLAYER_TEAM.S.name + ' · tank ' + tankOf(0) + '%'], ['R', 'Roller — ' + SIM.PLAYER_TEAM.R.name + ' · tank ' + tankOf(1) + '%']], want: E.pick ? E.pick.type : 'R', btn: 'Next race: ' + EVNAME(nx.event) };
      x.note = saved ? 'Progress saved on this device. You can stop here and load it later from the opening screen.' : 'This device would not store the save, so stopping now loses your progress.';
    } else x.over = (oneNight(SIX) ? 'The night is over' : 'The Six Days are over') + ': you finished ' + ordinal(SIM.sixRanking(SIX).findIndex(q => q.num === me.num) + 1) + ' overall.';
    return x;
  }
  // the menus: the four programmes, and the saved one if there is one
  function prog() { const d = readSave(); return JSON.stringify({ info: PROG_INFO, save: d ? saveLine(d) : null }); }
  // load the saved programme: the app's 'Saved race' screen (standings and what comes next), shown over the title race
  function progLoad() {
    const d = readSave(); if (!d) return '';
    SIX = d.six; CRASH = !!d.crashes; sixDone = null; curEv = null;
    return JSON.stringify({ title: 'Saved race', event: '', mine: '', timeCol: false, bare: true, rows: [], riders: [], note: '', six: sixBlock(true) });
  }
  // 'Save and quit', 'Main menu', or quitting from the pause panel (which keeps the save made when the event started)
  function progQuit(save) { if (save) saveGame(); SIX = null; curEv = null; }
  function create(json) {
    const o = Object.assign({ crashes: true, startRider: 'R', seed: 1 + Math.floor(Math.random() * 9000) }, RULES, JSON.parse(json || '{}'));   // no laps here: each event has its own length
    if (o.prog) {
      // a programme: the app's start(). 'fresh' is the first race of a new one, which replaces any save; otherwise carry on with the one in hand
      if (o.fresh) { SIX = null; try { localStorage.removeItem(SAVE_KEY); } catch (e) {} CRASH = !!o.crashes; }
      const mode = SIX ? progMode(SIX) : String(o.prog), len = mode.indexOf('night') === 0 ? mode : mode === 'six-full' ? 'full' : 'short';
      if (!SIX || SIX.length !== len || SIX.night > 6) SIX = SIM.sixNew(len);
      curEv = SIM.sixCurrent(SIX); o.crashes = CRASH; Object.assign(o, SIM.sixOpts(SIX)); delete o.prog; delete o.fresh;
    } else if (!o.autopilot) { SIX = null; curEv = null; }
    R = SIM.createRace(o); acc = 0; evSeen = 0; sling = call = false; RES = null; rode = -1; sixDone = null;
    const inProg = !!SIX && !o.autopilot; if (inProg) saveGame(); CUE = { items: [], lastT: -1e9, prev: { q: null }, broken: false };
    return JSON.stringify({
      lap: SIM.LAP, width: SIM.W, rBend: SIM.R_BEND, straight: SIM.STRAIGHT, lanes: SIM.LANE, head: HEAD, per: PER,
      event: (SIM.EVENTS[R.event] || SIM.EVENTS.madison).name, ev: R.event || 'madison', laps: R.laps, player: R.player.num,
      prog: inProg, solo: !!R.solo, tt: !!R.tt, elim: !!R.elim, auto: !!R.opts.autopilot, crashes: !!R.opts.crashes, minutes: R.opts.minutes || 0, endLaps: R.endLaps || 0,
      teams: R.teams.map(t => ({ num: t.num, name: t.name, color: t.color, isPlayer: !!t.isPlayer, riders: t.riders.map(r => ({ id: r.id, name: r.name, type: r.type })) }))
    });
  }
  function press(what) { if (what === 'sling') sling = true; else if (what === 'call') call = true; }
  // advance by real seconds; returns one Float32Array: header then PER floats a rider
  function tick(real, steer, thr, sprint, speed) {
    if (!R) return new Float32Array(0);
    acc += Math.min(0.1, real) * (speed || 1);
    let first = true;
    while (acc >= DT && !R.finished) {
      const input = R.opts.autopilot ? {} : { steer: steer, throttleDelta: thr * 0.5 * DT, sprint: !!sprint };
      if (first) { if (sling) input.slingPress = true; if (call) input.callToggle = true; sling = call = false; first = false; }
      SIM.step(R, DT, input); acc -= DT; cueTrack(); if (R.player.active) rode = R.player.active.id;
    }
    if (R.player.active) rode = R.player.active.id;
    if (R.elim && R.player.elimOut && !R.finished && !R.opts.autopilot) { let n = 0; while (!R.finished && n++ < 3000) SIM.step(R, DT, {}); }   // you are out: run the rest through quickly (the app's own rule)
    const n = R.riders.length, f = new Float32Array(HEAD + n * PER), P = R.player, q = R.qte;
    const pa = P.active, po = pa ? SIM.partnerOf(pa) : P.riders[0];
    f[0] = R.time; f[1] = R.lapsDone; f[2] = R.laps; f[3] = R.finished ? 1 : 0; f[4] = pa ? pa.id : -1; f[5] = po ? po.id : -1;
    f[6] = q ? 1 : 0; if (q) { f[7] = q.t; f[8] = q.dur; f[9] = q.ideal; f[10] = q.goodHalf; f[11] = q.perfectHalf; }
    f[12] = R.nextSprintLap || 0; f[13] = n; f[14] = R.events.length; f[15] = P.relay && P.relay.called ? 1 : 0;
    // the pass point behind the resting partner, the wheel being followed, and the main bunch
    const rl = P.relay;
    if (pa && po && po.role === 'rest' && !R.opts.autopilot && !R.solo && R.time >= 0) {
      f[23] = SIM.mod(po.s - pa.s, SIM.LAP);
      if (rl.called || q) { const len = Math.max(1.5, pa.v * SIM.pathFactor(pa.s, pa.h) - po.v * SIM.pathFactor(po.s, po.h));
        f[16] = 1; f[17] = po.s - Math.min(len, 9); f[18] = po.s; f[19] = Math.max(0.02, pa.h - 0.06); f[20] = Math.min(0.98, pa.h + 0.06); f[21] = q ? 2 : rl.state === 'approach' ? 1 : 0; }
    } else f[23] = -1;
    f[22] = pa ? pa.slingT || 0 : 0; f[24] = pa && pa.wheel && pa.wheel.role === 'active' ? pa.wheel.id : -1;
    f[29] = R.toSprint || 0; f[30] = R.sprint ? R.sprint.lap : 0;
    { const mine = P.elimOut && rode >= 0 ? R.riders[rode] : P.riders.find(r => r.role !== 'off') || P.riders[0]; f[31] = mine.id; if (R.solo || P.elimOut) f[5] = -1; }   // one-rider events: nobody in the relay lane. Eliminated: stay where the rider who was racing went out, not with the partner
    f[25] = R.mainFront || 0; f[26] = R.mainTail || 0; f[27] = pa ? pa.diveT || 0 : 0; f[28] = pa ? pa.diveBoost || 0 : 0;
    const span = (R.mainTail || 0) + SIM.LAP - (R.mainFront || 0);
    const a = R.finished ? 0 : acc;
    for (let i = 0; i < n; i++) {
      const r = R.riders[i], k = HEAD + i * PER, moving = r.role === 'active' || r.role === 'rest';
      const ds = moving ? r.v * SIM.pathFactor(r.s, r.h) * a : 0;
      f[k] = SIM.mod(r.s + ds, SIM.LAP); f[k + 1] = r.h; f[k + 2] = r.v; f[k + 3] = RC[r.role] === undefined ? 4 : RC[r.role];
      f[k + 4] = (r.sprint ? 1 : 0) | (r.blown ? 2 : 0) | (r.leading ? 4 : 0) | (r.blocked ? 8 : 0);
      f[k + 5] = (r.dist || 0) + ds; f[k + 6] = r.effort; f[k + 7] = r.reserve; f[k + 8] = r.throttle; f[k + 9] = r.draftRed; f[k + 10] = r.charge || 0; f[k + 11] = r.maxReserve;
      const ahead = r.role === 'active' && R.mainBunch ? r.dist - (R.mainFront || 0) : 0; f[k + 12] = ahead > 5 && span > 20 ? Math.min(1, ahead / span) : 0;
    }
    return f;
  }
  // ---- the words the app puts on the view, by the app's own rules (index.html: statusOf, nextLabel, the race line, resultsHtml) ----
  const EVNAME = e => (SIM.EVENTS[e] || {}).name || e;
  const fmtT = t0 => { const t = Math.max(0, t0); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
  function statusOf(t) {
    const r = t.active, ai = t.ai;
    if (!r) return t.elimOut ? 'eliminated' : t.out ? 'out' : 'down';
    if (t === R.player) return 'you';
    if (ai.home) return 'lap conceded';
    if (ai.mode === 'move') return R.gEsc && R.gEsc.all.length > 1 ? ({ full: 'move·working', tempo: 'move·tempo', passenger: 'move·sits on' }[ai.commitNow] || 'in the move') : 'away alone';
    if (ai.mode === 'attack') return 'attacking';
    if (ai.mode === 'follow') return 'going across';
    if (ai.mode === 'fade' || ai.satUp) return 'sat up';
    if (ai.chasing) return ai.role === 'PULLING' ? 'chase·front' : 'chasing';
    if (ai.mode === 'sprint') return 'sprinting';
    if (r.blown) return 'blown';
    if (ai.swing) return 'swinging off';
    if (r.dist - R.median < -18) return 'dropped';
    return 'in the bunch';
  }
  const nextLabel = () => R.elim ? (R.elim.final ? 'TWO LEFT · SPRINT FOR THE WIN' : 'NEXT ELIMINATION · ' + R.teams.filter(q => !q.out).length + ' left') : 'NEXT SPRINT · lap ' + R.nextSprintLap;
  function raceLine() {
    const LAP = SIM.LAP, road = SIM.roadOrder(R), mv = R.move, inMove = mv ? R.teams.filter(t => t.active && mv.lap0[t.num] !== undefined && (t.ai.mode === 'move' || (t === R.player && t.active.dist > R.bunchFront + 5))) : [];
    const home = R.teams.filter(t => t.ai.home && t.active), ch = R.teams.filter(t => t.ai.chasing).length;
    let txt = '', col = '#e6e9ee';
    if (inMove.length) { const mine = inMove.includes(R.player); txt = (mine ? 'YOU ARE CLEAR' + (inMove.length > 1 ? ' with ' + inMove.filter(t => t !== R.player).map(t => t.num).join(', ') : '') : 'MOVE: team' + (inMove.length > 1 ? 's ' : ' ') + inMove.map(t => t.num).join(', ')) + ' · +' + Math.round(R.escapeLead) + ' m · ' + (ch ? ch + ' chasing' : 'no chase'); col = '#f59e0b'; }
    else if (home.length) { txt = 'LAP CONCEDED to ' + home.map(t => t === R.player ? 'you' : t.num).join(', ') + ' · ' + Math.max(0, Math.round((R.mainTail || 0) + LAP - home[0].active.dist)) + ' m to go'; col = '#22c55e'; }
    else if (R.counter && R.time < R.counter.until) { txt = 'COUNTER WINDOW · ' + Math.ceil(R.counter.until - R.time) + ' s'; col = '#f59e0b'; }
    const pos = R.tt ? EVNAME(R.event).toUpperCase() : (R.event !== 'madison' ? EVNAME(R.event).toUpperCase() + ' · ' : '') + 'P' + (road.indexOf(R.player) + 1) + '/' + (R.elim ? R.teams.filter(q => !q.out).length : road.length) + ' · ' + (R.timed ? 'LAP ' + (R.lapsDone + 1) + ' · ' + fmtT(R.clock - R.time) + ' left, then ' + R.endLaps + ' laps' : (R.elim ? R.teams.filter(q => !q.out).length + ' LEFT' : R.opts.minutes ? Math.max(0, R.laps - R.lapsDone) + ' LAPS TO GO' : 'LAP ' + Math.min(R.lapsDone + 1, R.laps) + '/' + R.laps) + ' · ' + fmtT(R.time)) + (R.opts.crashes ? '' : ' · crashes off');
    return { pos, txt, col };
  }
  // the result of the event, as the app's results screen sets it out; worked out once, when the race ends
  function result() {
    if (RES) return RES;
    const inProg = !!SIX && !R.opts.autopilot, ev = inProg && curEv ? curEv : { event: R.event || 'madison' };
    const me = R.player, res = inProg && sixDone !== R ? SIM.sixApply(SIX, R) : SIM.eventResult(R), mine = res.find(x => x.num === me.num), s = me.slings || {}; sixDone = R;      // the first call for a race also pays its result into the programme
    const ord = ordinal;
    RES = {
      title: R.over === 'crash' ? 'Serious crash — your race is over' : 'Race results', event: EVNAME(ev.event) + (ev.night ? ' — ' + evWhere(ev) : ''), timeCol: res[0].time !== undefined, bare: !!R.elim,
      mine: 'You finished ' + ord(mine.pos) + ' of ' + res.length + (mine.laps ? ' · ' + (mine.laps > 0 ? '+' : '') + mine.laps + ' lap' + (Math.abs(mine.laps) > 1 ? 's' : '') : '') + ' · ' + mine.placing + ' points to the overall',
      rows: res.map(x => { const tm = R.teams.find(q => q.num === x.num); return { pos: x.pos, num: x.num, color: tm.color, me: tm === me,
        name: x.name + (tm.out && !R.tt && !R.elim ? ' (out)' : ''),
        a: x.time !== undefined ? (x.time >= 99 ? 'no time' : x.time.toFixed(3) + ' s') : (x.laps > 0 ? '+' : '') + x.laps, b: x.time !== undefined ? '' : String(x.pts),
        c: (x.placing ? '+' + x.placing : '–') + (x.lapsToOverall ? ' · ' + (x.lapsToOverall > 0 ? '+' : '') + x.lapsToOverall + ' lap' : '') }; }),
      riders: me.riders.map(r => ({ name: r.name + ' (' + r.type + ')', start: r.startReserve.toFixed(0) + '%', end: r.role === 'off' && !(r.dist > 0) ? 'did not ride' : r.reserve.toFixed(0) + '%' })),
      note: (R.tt ? (R.tt.release ? 'Release: ' + R.tt.release.quality + ' at ' + (R.tt.release.v * 3.6).toFixed(0) + ' km/h · ' : '') : R.solo ? '' : 'Slings: ' + (s.perfect || 0) + ' perfect, ' + (s.good || 0) + ' good, ' + (s.fumble || 0) + ' fumbled, ' + (s.missed || 0) + ' missed · ') + 'race time ' + fmtT(R.time),
      six: inProg ? sixBlock(false) : null
    };
    return RES;
  }
  // time trials: what the panel says (the app's ttText, laptop wording) and the times to beat (drawTT). Godot redraws the two figures that move every frame (metres to the line, the clock) itself
  function ttInfo() {
    const LAP = SIM.LAP, T = R.tt, q = R.qte, tm = R.teams.find(t => t.num === T.team) || R.player, fol = tm.ttRider, lead = tm.ttLead;
    let x;
    if (T.phase === 'windup') {
      const toLine = lead ? Math.max(0, -lead.dist) : 0, gap = fol && lead ? SIM.sd(fol, lead) - SIM.BIKE_LEN : 0, bad = fol && (fol.blown || gap > 3 || fol.effort > 0.35);
      const hint = T.t0 !== null ? 'THE CLOCK IS RUNNING · RELEASE NOW' : q ? 'PRESS X ON THE LINE' : !fol ? '' : fol.blown ? 'PARTNER HAS BLOWN · ease off' : gap > 3 ? 'PARTNER OFF THE WHEEL · ' + Math.round(gap) + ' m' : fol.effort > 0.35 ? 'partner in the red ' + Math.round(fol.effort * 100) + '% · lift it gently' : 'partner on your wheel · red ' + Math.round(fol.effort * 100) + '%';
      x = { head: 'WIND-UP · lap ' + (T.windLap || 1) + ' of ' + T.wind + ' · to the line', big: toLine > LAP ? (toLine / LAP).toFixed(1) + ' LAPS' : Math.round(toLine) + ' m', col: '#e6e9ee', hint, hcol: q ? '#22c55e' : bad ? '#ef4444' : '#f59e0b' };
    }
    else if (T.phase === 'runin') x = { head: 'RELEASED · ' + (T.release ? T.release.quality.toUpperCase() + ' at ' + (T.release.v * 3.6).toFixed(0) + ' km/h' : ''), big: 'GO', col: '#22c55e', hint: 'the clock starts on the line', hcol: '#f59e0b' };
    else if (T.phase === 'timed') x = { head: 'ON THE CLOCK · lap ' + Math.min(T.laps, T.n + 1) + ' of ' + T.laps, big: (R.time - T.t0).toFixed(2) + ' s', col: '#22c55e', hint: 'hold the black line', hcol: '#f59e0b' };
    else x = { head: 'FINISHED', big: T.time ? T.time.toFixed(3) + ' s' : '–', col: '#e6e9ee', hint: '', hcol: '#f59e0b' };
    x.phase = T.phase; x.t0 = T.t0 === null ? -1 : T.t0; x.follow = !!(fol && fol.follow);
    x.times = Object.keys(R.ttTimes || {}).map(n => ({ n: +n, time: R.ttTimes[n] })).sort((a, b) => a.time - b.time).slice(0, 8).map((y, i) => { const t = R.teams.find(z => z.num === y.n); return { color: t.color, name: (i + 1) + '. ' + t.riders[0].name + ' / ' + t.riders[1].name, time: y.time.toFixed(3) }; });
    return x;
  }
  // the slow-changing things, a few times a second
  function slow() {
    if (!R) return '{}';
    const st = SIM.standings(R), n0 = Math.max(0, R.events.length - 6), ev = R.events.slice(n0).map((e, i) => ({ i: n0 + i, rev: e.rev || 0, t: e.t, kind: e.kind, text: e.text, teams: evTeams(e.text) }));
    const lq = R.lastQte ? { quality: R.lastQte.quality, time: R.lastQte.time } : null;
    // who is where: the order on the road, then the teams not riding (the app's ON THE ROAD list)
    const road = SIM.roadOrder(R), all = road.concat(R.teams.filter(t => !road.includes(t)));
    const final = !R.timed && R.nextSprintLap === R.laps;
    return JSON.stringify({
      time: R.time, timed: !!R.timed, clock: R.clock || 0, finished: !!R.finished, over: R.over || null, lapsDone: R.lapsDone, laps: R.laps, nextSprint: R.nextSprintLap,
      events: ev, lastQte: lq, combo: { items: CUE.items.map(i => ({ k: i.k, v: i.v, col: i.col, at: i.at })), lastT: CUE.lastT, broken: CUE.broken },
      spr: R.sprint ? 'SPRINT LAP ' + R.sprint.lap : final ? ((SIM.EVENTS[R.event] || {}).noSprints ? 'THE FINISH · first over the line wins' : 'FINAL SPRINT · double points') : nextLabel(),
      line: R.time >= 0 ? raceLine() : null,
      // eliminations: where you are on the road, for the line under the distance (the app: 'YOU ARE LAST — MOVE UP' or 'you are p of n', gone once two are left)
      elim: R.elim ? (() => { const ord = SIM.roadOrder(R); return { final: !!R.elim.final, p: R.player.active ? ord.indexOf(R.player) + 1 : 0, n: R.teams.filter(q => !q.out).length, out: !!R.player.elimOut }; })() : null,
      tt: R.tt ? ttInfo() : null,
      road: all.map(t => { const r = t.active; return { num: t.num, color: t.color, me: t === R.player, riding: !!r, name: (r ? r.name : t.riders[0].name), kmh: r ? r.v * 3.6 : -1, laps: t.lapGain, pts: t.points, rank: st.indexOf(t) + 1, status: statusOf(t) }; }),
      result: R.finished && !R.opts.autopilot ? result() : null,
      table: st.map(t => ({ num: t.num, color: t.color, me: !!t.isPlayer, out: !!t.out, laps: t.lapGain, pts: t.points, name: t.active ? t.active.name : t.riders[0].name, kmh: t.active ? t.active.v * 3.6 : 0, status: (!t.isPlayer && t.ai && t.ai.role) || '' }))
    });
  }
  // what the menus need to know before a race exists: the events, and the names of your pair
  function menu() {
    const ev = {}; for (const k in SIM.EVENTS) { const E = SIM.EVENTS[k]; ev[k] = { name: E.name, solo: !!E.solo, tt: !!E.tt, pick: E.pick ? E.pick.type : 'R' }; }
    return JSON.stringify({ events: ev, S: SIM.PLAYER_TEAM.S.name, R: SIM.PLAYER_TEAM.R.name });
  }
  root.SD = { create, tick, slow, press, menu, prog, progLoad, progQuit, get R() { return R; } };
})(typeof window !== 'undefined' ? window : globalThis);
