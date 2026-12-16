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
  // ---- two players on two laptops: the link (the app's NET block: link, hostGame, joinGame, hostReceive, hostTick, guestSend, netPause) ----
  // The host runs the race. Simpler than the app's mirror race: the host sends what this bridge already makes, built for the guest's team (the
  // frame array 20 times a second, the slow words 5 times a second, the static info now and then), and the guest's Godot draws from those,
  // rolling riders on between packets at their own speed. The guest sends its controls as the app does. Laptops find each other through PeerJS;
  // with #local on the end of the address two tabs of one browser link up instead, which is how it is tested. The link id is not the app's,
  // so a Godot host and an app guest cannot join each other by accident: the two versions are not made to talk to each other.
  const NET_ID = 'sixdays-godot-', LOCAL = typeof location !== 'undefined' && location.hash === '#local';
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const NOT_LINKED = 'Not linked yet. One laptop clicks Host and reads out the code; the other types it in and clicks Join.';
  const NO_LIB = 'Two-player linking is not available here: the linking service did not load. Check this laptop is online and reload.';
  const NET = { mode: 'solo', code: '', tr: null, peerAt: 0, snapAt: 0, sendAt: 0, slowAt: 0, gameId: 0, stKind: '', status: NOT_LINKED, scr: 'lobby',
    remote: { st: 0, thr: 0, sp: 0 }, seen: { sl: 0, ca: 0, pz: 0 }, pendSling: null, pendCall: false, pz: 0, pzw: '',
    out: { st: 0, thr: 0, sp: 0, sl: 0, slT: null, ca: 0, pz: 0, pzw: '' }, snapN: 0, oGame: -1, gone: false, timer: null };
  let G = { on: false, g: -1, st: null, sl: null, buf: [], offs: [], off: 0, shown: null, pst: null, pw: null, at: 0, scr: 'lobby' };      // the guest's copy of the host's race
  const mirror = () => NET.mode === 'guest' && G.on;
  // how long a silence is put up with: after QUIET ms the other side is 'slow' (the host lets the guest's rider hold its line), after DROP ms it has gone (the race pauses)
  const QUIET = 1000, DROP = 8000, DELAY = 100;      // DELAY: how far behind the host the guest draws, so that it always has an update either side of that moment
  const peerHere = () => NET.peerAt > 0 && clock() - NET.peerAt < DROP;
  const b64 = u8 => { let x = ''; for (let i = 0; i < u8.length; i++) x += String.fromCharCode(u8[i]); return btoa(x); };
  const unb64 = t => { const x = atob(t), u8 = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) u8[i] = x.charCodeAt(i); return u8; };
  // A frame packed small enough to cross the internet in one piece (about 0.8 KB as text, where the plain numbers were about 3 KB and went in
  // three pieces, any one of which lost meant the whole update lost): the header as it is, each rider in 19 bytes
  const RBYTES = 19, lim = (x, m) => Math.max(0, Math.min(m, Math.round(x || 0)));
  function packFrame(f) {
    const n = f[13] | 0, dv = new DataView(new ArrayBuffer(HEAD * 4 + n * RBYTES));
    for (let i = 0; i < HEAD; i++) dv.setFloat32(i * 4, f[i], true);
    for (let i = 0; i < n; i++) { const k = HEAD + i * PER, o = HEAD * 4 + i * RBYTES;
      dv.setUint16(o, lim(f[k] * 100, 65535), true); dv.setUint16(o + 2, lim(f[k + 1] * 65535, 65535), true); dv.setUint16(o + 4, lim(f[k + 2] * 1000, 65535), true);
      dv.setUint8(o + 6, f[k + 3]); dv.setUint8(o + 7, f[k + 4]); dv.setFloat32(o + 8, f[k + 5], true);
      dv.setUint8(o + 12, lim(f[k + 6] * 200, 255)); dv.setUint8(o + 13, lim(f[k + 7] * 2, 255)); dv.setUint8(o + 14, lim(f[k + 8] * 100, 255)); dv.setUint8(o + 15, lim(f[k + 9] * 200, 255));
      dv.setUint8(o + 16, lim(f[k + 10] * 200, 255)); dv.setUint8(o + 17, lim(f[k + 11] * 2, 255)); dv.setUint8(o + 18, lim(f[k + 12] * 255, 255)); }
    return b64(new Uint8Array(dv.buffer));
  }
  function unpackFrame(t) {
    const u8 = unb64(t), dv = new DataView(u8.buffer), n = Math.max(0, Math.floor((u8.length - HEAD * 4) / RBYTES)), f = new Float32Array(HEAD + n * PER);
    for (let i = 0; i < HEAD; i++) f[i] = dv.getFloat32(i * 4, true);
    for (let i = 0; i < n; i++) { const k = HEAD + i * PER, o = HEAD * 4 + i * RBYTES;
      f[k] = dv.getUint16(o, true) / 100; f[k + 1] = dv.getUint16(o + 2, true) / 65535; f[k + 2] = dv.getUint16(o + 4, true) / 1000; f[k + 3] = dv.getUint8(o + 6); f[k + 4] = dv.getUint8(o + 7); f[k + 5] = dv.getFloat32(o + 8, true);
      f[k + 6] = dv.getUint8(o + 12) / 200; f[k + 7] = dv.getUint8(o + 13) / 2; f[k + 8] = dv.getUint8(o + 14) / 100; f[k + 9] = dv.getUint8(o + 15) / 200; f[k + 10] = dv.getUint8(o + 16) / 200; f[k + 11] = dv.getUint8(o + 17) / 2; f[k + 12] = dv.getUint8(o + 18) / 255; }
    return f;
  }
  const r3 = x => Math.round((x || 0) * 1000) / 1000;
  const H2H_HOST = 'Head to head: you ride team 7 (white), your rival rides team 6 (light blue).', H2H_GUEST = 'Head to head: you ride team 6 (light blue), the host rides team 7 (white).';
  function mpStatus(msg, kind) { NET.status = msg; NET.stKind = kind || ''; }
  // PeerJS is fetched when the page opens, as the app's page does (not needed for the two-tab test link)
  if (typeof document !== 'undefined' && !LOCAL && typeof root.Peer === 'undefined') { try { const sc = document.createElement('script'); sc.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'; sc.async = true; document.head.appendChild(sc); } catch (e) {} }
  // the link: PeerJS between two devices, or a channel between two tabs when testing (the app's own link())
  function link(code, asHost, onMsg, onState) {
    const id = NET_ID + code;
    if (LOCAL) {
      const bc = new BroadcastChannel(id), me = Math.random();
      bc.onmessage = e => { if (e.data && e.data.from !== me) onMsg(e.data.tp, e.data.d); };
      setTimeout(() => onState('open'), 0);
      return { send: (tp, d) => bc.postMessage({ tp, d, from: me }), close: () => bc.close() };
    }
    if (typeof root.Peer === 'undefined') { setTimeout(() => onState('error', 'nolib'), 0); return null; }
    let conn = null; const peer = asHost ? new root.Peer(id) : new root.Peer();
    const wire = c => { conn = c; c.on('data', m => { if (m && m.tp) onMsg(m.tp, m.d); }); c.on('close', () => { if (conn === c) { conn = null; onState('closed'); } }); c.on('error', () => {}); };
    peer.on('open', () => {
      if (asHost) { onState('open'); return; }
      const c = peer.connect(id, { serialization: 'json', reliable: false });   // game traffic: newest state wins, nothing queues behind a lost packet
      c.on('open', () => { wire(c); onState('open'); });
    });
    if (asHost) peer.on('connection', c => { if (conn && conn.open) { c.on('open', () => c.close()); return; } c.on('open', () => wire(c)); });
    peer.on('error', e => onState('error', e && e.type));
    peer.on('disconnected', () => { try { if (!peer.destroyed) peer.reconnect(); } catch (er) {} });
    return { send: (tp, d) => { if (conn && conn.open) { try { conn.send({ tp, d }); } catch (er) {} } }, close: () => { try { peer.destroy(); } catch (er) {} } };
  }
  const randCode = () => { const a = 'abcdefghjkmnpqrstuvwxyz'; let s = ''; for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };
  function netReset() {
    NET.peerAt = 0; NET.snapAt = 0; NET.sendAt = 0; NET.slowAt = 0; NET.gone = false; NET.remote = { st: 0, thr: 0, sp: 0 }; NET.seen = { sl: 0, ca: 0, pz: 0 }; NET.pendSling = null; NET.pendCall = false;
    NET.out = { st: 0, thr: 0, sp: 0, sl: 0, slT: null, ca: 0, pz: 0, pzw: '' }; NET.statAt = 0; NET.oGame = -1; NET.sent = 0; G = { on: false, g: -1, st: null, sl: null, buf: [], offs: [], off: 0, shown: null, pst: null, pw: null, at: 0, scr: 'lobby' };
    if (!NET.timer && typeof setInterval !== 'undefined') NET.timer = setInterval(netTimer, 25);
  }
  function hostGame() {
    if (NET.tr) NET.tr.close();
    netReset(); NET.code = randCode(); NET.mode = 'host'; mpStatus('Opening a race…');
    NET.tr = link(NET.code, true, onNet, (st, why) => {
      if (NET.mode !== 'host') return;
      if (st === 'closed') { if (NET.peerAt) NET.peerAt = 0.001; return; }      // the guest's end of the link has closed: gone, without waiting out the silence
      if (st === 'open') mpStatus('Hosting. On the other laptop, open this page, choose Multiplayer, type ' + NET.code.toUpperCase() + ' in the code box and click Join. Waiting for your rival…', 'amber');
      else if (st === 'error' && why === 'unavailable-id') hostGame();
      else if (st === 'error' && !peerHere()) { leaveGame(true); mpStatus(why === 'nolib' ? NO_LIB : 'Could not reach the linking service (' + why + '). Check the internet connection and try again.', 'red'); }
    });
  }
  function joinGame(c0) {
    const code = String(c0 || '').trim().toLowerCase();
    if (!/^[a-z]{4}$/.test(code)) { mpStatus('Type the four-letter code from the host laptop.', 'red'); return; }
    if (NET.tr) NET.tr.close();
    netReset(); NET.code = code; NET.mode = 'guest'; mpStatus('Joining ' + code.toUpperCase() + '…', 'amber');
    NET.tr = link(code, false, onNet, (st, why) => {
      if (NET.mode !== 'guest') return;
      if (st === 'open') mpStatus('Linked. Waiting for the host…', 'amber');
      else if (st === 'closed') { NET.gone = true; mpStatus('The host has gone. Leave, and join again when they are back.', 'red'); }
      else if (st === 'error') { leaveGame(true); mpStatus(why === 'peer-unavailable' ? 'No race found with code ' + code.toUpperCase() + '. Check the code on the host laptop.' : why === 'nolib' ? NO_LIB : 'Could not link up (' + why + '). Try again.', 'red'); }
    });
  }
  function leaveGame(keepMsg) {
    if (NET.tr) { try { NET.tr.send(NET.mode === 'host' ? 'f' : 'in', { bye: 1 }); } catch (e) {} NET.tr.close(); }      // say so, so the other side need not wait to find out
    NET.tr = null; NET.mode = 'solo'; NET.code = ''; NET.peerAt = 0; NET.snapAt = 0; G.on = false; GV = null;
    if (keepMsg !== true) mpStatus(NOT_LINKED);
  }
  function onNet(tp, d) {
    if (!d || typeof d !== 'object') return;
    if (NET.mode === 'host' && tp === 'in') hostReceive(d);
    else if (NET.mode === 'guest' && (tp === 'f' || tp === 'w' || tp === 'i')) guestReceive(tp, d);
  }
  // ---------- host ----------
  function hostReceive(d) {
    if (d.bye) { if (NET.peerAt) NET.peerAt = 0.001; return; }      // the guest has left
    const was = peerHere(); NET.peerAt = clock();
    if (d.need) { if (!NET.needAt || clock() - NET.needAt > 500) { NET.needAt = clock(); NET.statAt = 0; NET.slowAt = 0; } }      // the guest joined part-way through: the static info and words straight away
    if (!was) NET.seen = { sl: d.sl | 0, ca: d.ca | 0, pz: d.pz | 0 };      // back after a drop (or a new guest): start counting their presses from here
    if (!was || NET.stKind === 'green') mpStatus('Linked. ' + H2H_HOST + (NET.scr === 'lobby' ? ' Click Start when ready.' : NET.scr === 'pause' ? ' Press P to carry on.' : ''), 'green');
    const rm = NET.remote; rm.st = Math.max(-1, Math.min(1, +d.st || 0)); rm.thr = Math.max(-1, Math.min(1, +d.thr || 0)); rm.sp = d.sp ? 1 : 0;
    if ((d.sl | 0) > NET.seen.sl) { NET.seen.sl = d.sl | 0; NET.pendSling = typeof d.slT === 'number' ? d.slT : -1; }
    if ((d.ca | 0) > NET.seen.ca) { NET.seen.ca = d.ca | 0; NET.pendCall = true; }
    if ((d.pz | 0) > NET.seen.pz) { NET.seen.pz = d.pz | 0; NET.pz++; NET.pzw = d.pzw === 'resume' ? 'resume' : 'pause'; }      // Godot does the pausing: it reads pz / pzw from net()
  }
  // What goes to the guest, as three kinds of message so that the one that matters most stays small:
  // 'f' the frame, packed, 20 times a second, stamped with the host's clock; 'w' the slow words 4 times a second; 'i' the static info every 2 seconds
  function send(tp, d) { NET.sent = (NET.sent || 0) + JSON.stringify(d).length + 12; NET.tr.send(tp, d); }
  function guestWords() { const o = TURN ? wordsTurn(true) : asGuest(slowObj); delete o.table; o.time = r3(o.time); for (const r of o.road) r.kmh = Math.round(r.kmh); return o; }      // the table is not drawn; speeds are shown whole
  function hostSend(now) {
    const g = NET.gameId;
    if (NET.scr === 'lobby' || !R || R.opts.autopilot || !GV) { if (now - NET.sendAt >= 400) { NET.sendAt = now; send('f', { g, scr: 'lobby' }); } NET.sentScr = 'lobby'; return; }
    const fresh = NET.oGame !== g, turn = NET.scr !== NET.sentScr, race = NET.scr === 'race';
    if (fresh || now - NET.statAt >= 2000) { NET.statAt = now; NET.oGame = g; send('i', { g, st: GV.stat }); }
    if (fresh || turn || now - NET.slowAt >= (race ? 250 : 1000)) { NET.slowAt = now; send('w', { g, sl: guestWords() }); }
    if (fresh || turn || now - NET.sendAt >= (race ? 50 : 400)) { NET.sendAt = now; send('f', { g, scr: NET.scr, t: Math.round(now), f: (TURN ? riderView : asGuest)(() => packFrame(frame())) }); }
    NET.sentScr = NET.scr;
  }
  // ---------- guest ----------
  function guestReceive(tp, d) {
    if (d.bye) { NET.gone = true; mpStatus('The host has gone. Leave, and join again when they are back.', 'red'); return; }
    const first = !NET.snapAt, now = clock(); NET.snapAt = now; NET.gone = false;
    if (first || NET.stKind !== 'green') mpStatus('Linked. ' + H2H_GUEST + ' The host starts the race.', 'green');
    if (tp === 'i') { G.pst = { g: d.g, st: d.st }; return; }
    if (tp === 'w') { G.pw = { g: d.g, sl: d.sl }; if (d.g === G.g) G.sl = d.sl; return; }
    if (d.scr === 'lobby' || !d.f) { G.on = false; G.scr = 'lobby'; G.buf = []; return; }
    if (d.g !== G.g || !G.st) {      // a new race: wait until its static info and its words are here too
      if (!(G.pst && G.pst.g === d.g && G.pw && G.pw.g === d.g)) { if (!NET.out.need) { NET.out.need = 1; guestSend(true); } return; }      // joined part-way through: ask for them now
      NET.out.need = 0;
      G.g = d.g; G.st = G.pst.st; G.sl = G.pw.sl; G.buf = []; G.offs = []; G.shown = null;
    }
    const B = G.buf[G.buf.length - 1];
    if (!B || d.t > B.t) { G.buf.push({ t: d.t, f: unpackFrame(d.f) }); if (G.buf.length > 8) G.buf.shift(); }      // an update that arrives after a later one is dropped
    // the host's clock against this one: the quickest of the last hundred updates is the truest measure of the gap
    G.offs.push(now - d.t); if (G.offs.length > 100) G.offs.shift(); G.off = Math.min.apply(null, G.offs);
    G.scr = d.scr; G.at = now; G.on = true;
  }
  // one frame part-way between two (u from 0 to 1): places and speeds glide; who is racing, flags and ids come from the nearer one
  function mixFrames(a, b, u) {
    const f = new Float32Array(u < 0.5 ? a : b), L = SIM.LAP, n = Math.min(a[13], b[13]) | 0, near = (k, d) => Math.abs(b[k] - a[k]) < d, mid = k => a[k] + (b[k] - a[k]) * u;
    f[0] = mid(0); for (const k of [22, 25, 26, 27, 28]) f[k] = mid(k);
    if (a[6] > 0.5 && b[6] > 0.5 && near(7, 0.5)) f[7] = mid(7);
    if (near(29, 20)) f[29] = mid(29);
    if (a[16] > 0.5 && b[16] > 0.5 && near(17, 20) && near(18, 20)) for (const k of [17, 18, 19, 20]) f[k] = mid(k);
    if (a[23] >= 0 && b[23] >= 0 && near(23, 20)) f[23] = mid(23);
    for (let i = 0; i < n; i++) { const k = HEAD + i * PER;
      if (a[k + 3] !== b[k + 3] || a[k + 3] > 1) continue;      // changed role, or not riding: no gliding
      const d = SIM.mod(b[k] - a[k] + L / 2, L) - L / 2; if (Math.abs(d) > 8) continue;      // put somewhere else (back on the bike after a fall)
      f[k] = SIM.mod(a[k] + d * u, L); f[k + 1] = mid(k + 1); f[k + 2] = mid(k + 2); if (near(k + 5, 8)) f[k + 5] = mid(k + 5);
      for (let j = 6; j < PER; j++) f[k + j] = mid(k + j); }
    return f;
  }
  // The guest's picture: drawn DELAY ms behind the host, gliding between the two updates either side of that moment, so a late or lost update
  // does not show. Only if there is nothing newer are riders rolled on at their own speed (for a quarter of a second at most), as the app does
  function guestFrame(steer, thr, sprint) {
    const o = NET.out, st = Math.max(-1, Math.min(1, +steer || 0)), th = Math.max(-1, Math.min(1, +thr || 0)), sp = sprint ? 1 : 0, racing = G.scr === 'race';
    const ch = st !== o.st || th !== o.thr || sp !== o.sp; o.st = racing ? st : 0; o.thr = racing ? th : 0; o.sp = racing ? sp : 0; if (ch) guestSend(true);
    const buf = G.buf, B = buf[buf.length - 1]; let f;
    if (!racing || buf.length < 2 || B.f[3] > 0.5) f = new Float32Array(B.f);
    else {
      const rt = clock() - G.off - DELAY;      // the moment to draw, on the host's clock
      if (rt >= B.t) {
        f = new Float32Array(B.f); const age = Math.min(0.25, (rt - B.t) / 1000), n = f[13] | 0;
        for (let i = 0; i < n; i++) { const k = HEAD + i * PER; if (f[k + 3] === 0 || f[k + 3] === 1) { const ds = f[k + 2] * SIM.pathFactor(f[k], f[k + 1]) * age; f[k] = SIM.mod(f[k] + ds, SIM.LAP); f[k + 5] += ds; } }
        f[0] += age; if (f[6] > 0.5) f[7] += age;
      } else if (rt <= buf[0].t) f = new Float32Array(buf[0].f);
      else { let i = buf.length - 2; while (i > 0 && buf[i].t > rt) i--; f = mixFrames(buf[i].f, buf[i + 1].f, (rt - buf[i].t) / Math.max(1, buf[i + 1].t - buf[i].t)); }
    }
    G.shown = f; return f;
  }
  function guestSend(force) {
    const now = clock();
    if (!NET.tr || (!force && now - NET.sendAt < 100)) return;
    NET.sendAt = now; const o = NET.out, racing = mirror() && G.scr === 'race';
    NET.tr.send('in', { st: racing ? o.st : 0, thr: racing ? o.thr : 0, sp: racing ? o.sp : 0, sl: o.sl, slT: o.slT, ca: o.ca, pz: o.pz, pzw: o.pzw, need: o.need ? 1 : 0 });
  }
  // the guest's X and R: the sling press carries the time its player saw on their own screen (the app's netSling, netCall)
  function guestPress(what) {
    if (G.scr !== 'race') return;
    if (what === 'sling') { if (G.shown && G.shown[6] > 0.5) { NET.out.sl++; NET.out.slT = r3(G.shown[7]); guestSend(true); } }      // the bar as this player saw it
    else if (what === 'call') { NET.out.ca++; guestSend(true); }
  }
  // runs by itself 40 times a second, whether or not Godot is stepping the race (it does not while paused or on the results)
  function netTimer() {
    if (!NET.tr) return; const now = clock();
    if (NET.mode === 'host') {
      hostSend(now);
      if (!peerHere() && NET.peerAt) {
        if (NET.scr === 'race' || NET.scr === 'pause') { if (NET.stKind !== 'red') mpStatus('Your rival has dropped out. The race is paused and carries on by itself when they are back.', 'red'); }
        else if (NET.stKind === 'green') mpStatus('Your rival has gone. Waiting for them to join again with code ' + NET.code.toUpperCase() + '…', 'amber');
      }
    } else if (NET.mode === 'guest') {
      guestSend(false);
      const ok = NET.snapAt && now - NET.snapAt < DROP;
      if (!ok && NET.snapAt && NET.stKind !== 'red') mpStatus('Lost the host laptop. Check it still has the game open, or Leave and join again.', 'red');
    }
  }
  // Godot asks this every frame, saying which screen it is on; the answer only changes when something has
  function net(scr) {
    if (NET.mode === 'host') NET.scr = scr === 'race' ? 'race' : scr === 'paused' ? 'pause' : scr === 'results' ? 'results' : 'lobby';
    const guest = NET.mode === 'guest', heard = guest ? NET.snapAt : NET.peerAt, lost = guest && (NET.gone || (NET.snapAt > 0 && clock() - NET.snapAt >= DROP));
    return JSON.stringify({ mode: NET.mode, code: NET.code.toUpperCase(), status: NET.status, kind: NET.stKind, local: LOCAL,
      linked: NET.mode === 'host' ? peerHere() : guest ? NET.snapAt > 0 && !lost : false, met: NET.mode === 'host' ? NET.peerAt > 0 : NET.snapAt > 0,
      lag: NET.mode !== 'solo' && heard > 0 && clock() - heard > QUIET, on: mirror(), g: guest ? G.g : NET.gameId, scr: guest ? (G.on ? (lost && G.scr === 'race' ? 'pause' : G.scr) : 'lobby') : NET.scr, pz: NET.pz, pzw: NET.pzw });
  }
  function netStat() { return JSON.stringify(G.st || {}); }      // the guest: the static info of the host's race
  function netCmd(what, arg) {
    if (what === 'host') hostGame();
    else if (what === 'join') joinGame(arg);
    else if (what === 'leave') leaveGame();
    else if (what === 'pause' || what === 'resume') { if (NET.mode === 'guest') { NET.out.pz++; NET.out.pzw = what; guestSend(true); } }      // the guest asks; the host's screen decides (the app's netPause)
  }
  // ---- the tutorial: six short lessons, each a few lines to read and a small ridden scene with tasks to tick off ----
  // Nothing here changes the engine. A lesson is an ordinary race started with its own options, sometimes with the other teams taken off the
  // track or the rider put somewhere (on the front, most of a lap clear), and a list of tasks checked after every step for whoever is looking:
  // in a linked game both players ride the same scene and each has their own list.
  const ordn = n => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
  const hold = (S, on, dt, secs) => { if (on) S.acc += dt; S.prog = Math.min(secs, Math.floor(S.acc)) + ' of ' + secs + ' s'; return S.acc >= secs; };
  const aheadOf = P => { let m = -1e9; for (const t of R.teams) if (t !== P && t.active) m = Math.max(m, t.active.dist); return m; };
  const putAt = (P, a, d) => { const by = d - a.dist; a.dist = d; a.s = SIM.mod(d, SIM.LAP); P.lastDist += by; };
  const LESSONS = [
    { id: 'controls', short: 'Riding the bike', title: 'Riding the bike', mins: 'about 1 minute', line: 'Effort, steering and the sprint, on an empty track.',
      text: ['You ride one rider at a time. W and S set your effort: the EFF bar, as a percentage of what you can hold for a long time. 100% is the white mark; anything above it costs you.',
        'A and D steer. A takes you down to the black line at the bottom, the shortest way round. D takes you up the banking, where you ride further but can come down again with speed.',
        'Space (or Shift) is the sprint: everything you have, for as long as you hold it.'],
      keys: 'W / S effort · A / D down / up the track · Space sprint · C camera', opts: { event: 'points', laps: 600 }, alone: true,
      tasks: [
        { t: 'Hold W until your effort reads 100%', ok: (S, P, a) => a.throttle >= 1.0 },
        { t: 'Hold S to ease back to 70% or less', ok: (S, P, a) => a.throttle <= 0.7 },
        { t: 'Hold D to ride up into the top half of the track', ok: (S, P, a) => a.h >= 0.55 },
        { t: 'Hold A to drop back down to the black line', ok: (S, P, a) => a.h <= 0.13 },
        { t: 'Hold Space and sprint for 3 seconds', ok: (S, P, a, dt) => hold(S, a.sprint && !a.blown, dt, 3) } ],
      fb: () => ['In a race you will mostly sit near 100% and move up or down the track only when you need to pass or follow.'] },
    { id: 'energy', short: 'Energy', title: 'Energy: the red bar and the tank', mins: 'about 1 minute', line: 'Sit in the slipstream, go into the red, and recover before you blow.',
      text: ['The RED bar fills when you ride above 100% and empties when you ease off. If it fills right up you have BLOWN: your speed is capped until the bar drops below half.',
        'The TANK is the whole race. Every hard effort takes a little out of it, and it does not come back, so a rider who has done less has more left at the finish.',
        'The cheapest place to be is on a wheel. In the slipstream the same speed costs far less: the DRAFT chip shows how much you are saving.'],
      keys: 'W / S effort · A / D steer · Space sprint', opts: { event: 'points', laps: 150 },
      tasks: [
        { t: 'Sit in the line: stay in the slipstream for 12 seconds', ok: (S, P, a, dt) => hold(S, a.draftRed > 0.08, dt, 12) },
        { t: 'Now feel the cost: ride up out of the line and sprint until the red bar passes 80%', ok: (S, P, a) => { S.prog = 'red bar ' + Math.round(a.effort * 100) + '%'; return a.effort >= 0.8; } },
        { t: 'Ease off and get back on a wheel until the red bar is under 40%', ok: (S, P, a) => { S.prog = a.blown ? 'BLOWN · red bar ' + Math.round(a.effort * 100) + '%' : 'red bar ' + Math.round(a.effort * 100) + '%'; return a.effort < 0.4; } } ],
      fb: (S, P) => [S.blown ? 'You blew up ' + (S.blown > 1 ? S.blown + ' times' : 'once') + ': the bar filled completely. Ease off a little earlier and you keep your speed.' : 'You came out of the red without blowing.',
        'Your tank is at ' + Math.round(P.active ? P.active.reserve : 0) + '%. That effort is gone for the rest of the race.'] },
    { id: 'sling', short: 'Hand slings', title: 'Changes and the hand sling', mins: 'about 2 minutes', line: 'Call a change and throw your partner into the race.',
      text: ['In a Madison only one of your pair is racing. The other rolls round slowly at the top of the track, resting. The MATE bars show their red bar and tank.',
        'Press R to call a change. On the next pass your partner drops down in front of you: ride into the box behind them.',
        'A timing bar then appears. Press X as the marker crosses the gold for a perfect hand sling, which throws your partner in with extra speed. Green is good; outside it you fumble and lose speed.'],
      keys: 'R call a change · X hand sling · W / S effort · A / D steer', opts: { event: 'madison', minutes: 30 }, alone: true,
      start: (S, P) => { S.x.base = (P.slings.perfect || 0) + (P.slings.good || 0); },
      tasks: [
        { t: 'Press R to call a change', ok: (S, P) => P.relay.called || !!R.qte },
        { t: 'Follow the box behind your partner, then press X as the marker crosses the gold', ok: (S, P) => { const lq = R.lastQte; S.prog = lq && lq.quality !== 'perfect' && lq.quality !== 'good' ? 'last one: ' + lq.quality + ' · press R and try again' : ''; return (P.slings.perfect || 0) + (P.slings.good || 0) - S.x.base >= 1; } },
        { t: 'Once more: R to call, X on the gold', ok: (S, P) => { S.prog = P.relay.called || R.qte ? '' : 'press R'; return (P.slings.perfect || 0) + (P.slings.good || 0) - S.x.base >= 2; } } ],
      fb: (S, P) => ['Slings: ' + (P.slings.perfect || 0) + ' perfect, ' + (P.slings.good || 0) + ' good, ' + (P.slings.fumble || 0) + ' fumbled, ' + (P.slings.missed || 0) + ' missed.',
        'Change when the rider racing is tiring and the one resting has recovered, and before a sprint rather than during it.'] },
    { id: 'sprint', short: 'The bunch sprint', title: 'The bunch sprint', mins: 'under 1 minute', line: 'Four laps to the line with the whole field.',
      text: ['A sprint is won by whoever has done least before it. Stay on a wheel, near the front but not on it, until the last lap.',
        'Following a wheel winds up a slingshot: arrows appear beside the rider ahead and turn gold when it is ready. Pull out (D) and you come past with extra speed.',
        'Start the sprint itself with about a lap and a half to go. Any later and the riders who went first are gone; much earlier, in a long race with a tired rider, and you blow before the line.'],
      keys: 'Space sprint · D pull out of the slipstream · A back down · W / S effort', opts: { event: 'scratch', laps: 4 },
      start: (S, P, a) => { if (a) { putAt(P, a, aheadOf(P) - 9.6); a.h = 0.25; } },      // fifth wheel: in the line, with riders to follow and room to come out
      fail: (S, P) => { if (!R.finished) return ''; const x = SIM.eventResult(R).find(q => q.num === P.num); S.x.pos = x ? x.pos : 12; return S.x.pos > 6 ? 'You finished ' + ordn(S.x.pos) + '. Stay on a wheel until a lap and a half to go, then sprint all the way to the line.' : ''; },
      tasks: [
        { t: 'Sit in on a wheel until a lap and a half to go', ok: (S, P, a) => { S.prog = Math.max(0, R.toSprint / SIM.LAP).toFixed(1) + ' laps to go'; return R.toSprint < 1.5 * SIM.LAP; } },
        { t: 'Now sprint (hold Space) all the way to the line, and finish in the first six', ok: (S, P, a) => { S.prog = Math.round(R.toSprint) + ' m to go'; return R.finished; } } ],
      fb: S => ['You finished ' + ordn(S.x.pos || 12) + ' of 12.', 'In a points race or a Madison the same sprint comes every 10 laps, for 5, 3, 2 and 1 points.'] },
    { id: 'attack', short: 'Taking a lap', title: 'Attacking to take a lap', mins: 'about 2 minutes', line: 'Get clear of the bunch, then ride round to the back of it.',
      text: ['Races are won on laps before points. You take a lap by riding away from the front of the bunch and all the way round to the back of it.',
        'Attack when the bunch is easing, best of all just after a sprint. Sprint to open the gap, then settle at once to a pace you can hold, a little over 100%. Staying in the sprint is how attacks die.',
        'The lap is yours when you reach the last wheel. The top line shows how far clear you are and who is chasing.'],
      keys: 'Space sprint · W / S effort · A / D steer', opts: { event: 'points', laps: 150 }, limit: 330,
      start: (S, P, a) => { if (a) { putAt(P, a, aheadOf(P) - 4.8); a.h = 0.25; } },      // third wheel, with room to come out
      tasks: [
        { t: 'Attack: sprint up and round the riders ahead until you are 15 m clear of the bunch', ok: (S, P, a) => { const d = a.dist - aheadOf(P); S.prog = d > 0 ? Math.round(d) + ' m clear' : Math.round(-d) + ' m behind the front'; return d >= 15; },
          then: (S, P, a) => { putAt(P, a, (R.mainTail || aheadOf(P) - 30) + SIM.LAP - 40); a.effort = Math.min(a.effort, 0.45); a.blown = false; a.sprint = false; a.throttle = 1.05; S.blown = 0; S.wasBlown = false; S.msg = 'Skipped ahead two minutes: you held your effort, and the back of the bunch is now 40 m in front of you.'; } },
        { t: 'Stop sprinting. Hold 100 to 108% and ride up to the last wheel of the bunch', ok: (S, P, a) => { if (S.x.lap0 === undefined) S.x.lap0 = P.lapGain; S.prog = Math.max(0, Math.round((R.mainTail || 0) + SIM.LAP - a.dist)) + ' m to the bunch' + (a.blown ? ' · BLOWN: ease off' : ''); return P.lapGain > S.x.lap0; } } ],
      fb: (S, P) => [S.blown ? 'You blew up on the way. Settle to about 105% sooner and the gap closes steadily.' : 'You held a steady effort all the way round.', 'In a real race the whole lap takes two or three minutes, and the bunch will chase. A partner fresh from a change is the best time to go.'] },
    { id: 'paceline', short: 'The pace line', title: 'Working in a pace line', mins: 'about 1 minute', line: 'Do your turn on the front, swing off, and drop back onto the last wheel.',
      text: ['A line of riders goes faster than any one of them if each does a short turn on the front and then rests in the slipstream. Nobody thanks the rider who never comes through.',
        'A turn is about 8 to 12 seconds at 100%, not a sprint. Then swing up the track, ease off, and let the line pass underneath you.',
        'Drop back down onto the last wheel before the gap opens. If you sit on the front for too long the rider behind will come round you.'],
      keys: 'W / S effort · D swing up · A drop back down', opts: { event: 'points', laps: 150 },
      start: (S, P, a) => { if (a) { putAt(P, a, aheadOf(P) + 2.4); a.h = SIM.LANE.sprint; a.targetH = SIM.LANE.sprint; a.throttle = 1.0; } },
      tasks: [
        { t: 'Do a turn: lead the line for 8 seconds at about 100%', ok: (S, P, a, dt) => { const on = R.bunchOrder && R.bunchOrder[0] === P; const done = hold(S, on && a.throttle >= 0.92, dt, 8); if (!on) S.prog = 'get to the front of the line · ' + S.prog; return done; } },
        { t: 'Swing off: ride up the track (D) and ease to 85% or less', ok: (S, P, a) => a.h >= 0.4 && a.throttle <= 0.87 },
        { t: 'Let three riders through, then drop down (A) onto the last wheel', ok: (S, P, a) => { const p = SIM.roadOrder(R).indexOf(P); S.prog = p < 3 ? (3 - p) + ' more to come through' : a.h >= 0.3 ? 'now drop down onto the wheel' : a.draftRed > 0.08 ? '' : 'close up to the wheel in front'; return p >= 3 && a.h < 0.3 && a.draftRed > 0.08; } } ],
      fb: () => ['That is one turn. In a move that is working, everyone does the same, again and again.', 'Sitting on without working saves your legs, but the others will stop working too, and the move comes back.'] }
  ];
  let TUTI = -1, TS = null, TUTS = null;
  const newTS = () => ({ k: 0, acc: 0, started: false, over: null, note: '', msg: '', prog: '', fb: [], blown: 0, wasBlown: false, x: {} });
  function tutEnd(S, L, P, how, why) { S.over = how; S.note = why || ''; S.prog = ''; try { S.fb = L.fb ? L.fb(S, P) : []; } catch (e) { S.fb = []; } }
  function tutTrack(dt) {
    if (TUTI < 0 || !TS || TS.over || R.time < 0) return;
    const L = LESSONS[TUTI], P = R.player, a = P.active, S = TS;
    if (!S.started) { S.started = true; if (L.start) L.start(S, P, a); }
    if (a && a.blown && !S.wasBlown) S.blown++; S.wasBlown = !!(a && a.blown);
    const why = L.fail ? L.fail(S, P, a) : '';
    if (why) { tutEnd(S, L, P, 'fail', why); return; }
    if (R.finished && S.k >= L.tasks.length - 1) { S.k = L.tasks.length; tutEnd(S, L, P, 'done'); return; }      // a lesson that ends at the line
    if (a && S.k < L.tasks.length) { const T = L.tasks[S.k]; S.prog = ''; if (T.ok(S, P, a, dt)) { S.k++; S.acc = 0; S.prog = ''; if (T.then) T.then(S, P, a); } }
    if (S.k >= L.tasks.length) tutEnd(S, L, P, 'done');
    else if (R.finished) tutEnd(S, L, P, 'fail', 'The race ended before the tasks were done.');
    else if (R.time > (L.limit || 300)) tutEnd(S, L, P, 'fail', 'Time is up. Read the lesson again and have another go.');
  }
  const tutList = () => LESSONS.map((L, i) => ({ i, title: L.short, line: L.line, mins: L.mins }));
  function tutWords() {
    const L = LESSONS[TUTI], S = TS, other = TUTS && GV ? (S === TUTS.h ? TUTS.g : TUTS.h) : null;
    return { i: TUTI, n: LESSONS.length, title: L.title, tasks: L.tasks.map(t => t.t), k: S.k, prog: S.prog, msg: S.msg, note: S.note, over: S.over, fb: S.fb, rival: other ? (other.over || 'riding') : null, next: TUTI + 1 < LESSONS.length ? LESSONS[TUTI + 1].title : null };
  }
  // on trial in this version: the two-part sprint (the engine's opts.jump). Add ?sprint=old to the link to ride the sprint as it was, to compare
  const OLD_SPRINT = typeof location !== 'undefined' && /[?&]sprint=old\b/.test(location.search || '');
  function create(json) {
    const o = Object.assign({ crashes: true, startRider: 'R', seed: 1 + Math.floor(Math.random() * 9000) }, RULES, JSON.parse(json || '{}'));   // no laps here: each event has its own length
    if (o.prog) {
      // a programme: the app's start(). 'fresh' is the first race of a new one, which replaces any save; otherwise carry on with the one in hand
      if (o.fresh) { SIX = null; try { localStorage.removeItem(SAVE_KEY); } catch (e) {} CRASH = !!o.crashes; }
      const mode = SIX ? progMode(SIX) : String(o.prog), len = mode.indexOf('night') === 0 ? mode : mode === 'six-full' ? 'full' : 'short';
      if (!SIX || SIX.length !== len || SIX.night > 6) SIX = SIM.sixNew(len);
      curEv = SIM.sixCurrent(SIX); o.crashes = CRASH; Object.assign(o, SIM.sixOpts(SIX)); delete o.prog; delete o.fresh;
    } else if (!o.autopilot) { SIX = null; curEv = null; }
    // a tutorial lesson: its own race options (crashes off, so a touch of wheels cannot end the practice)
    const lesson = !o.autopilot && !o.prog && o.tut != null && LESSONS[o.tut | 0] ? (o.tut | 0) : -1; delete o.tut;
    if (lesson >= 0) { for (const k of ['event', 'laps', 'minutes']) delete o[k]; Object.assign(o, LESSONS[lesson].opts, { crashes: false }); }
    // head to head: the host's race has a second ridden team (the app's start(): rival 5 is team 6, light blue, starting on its Roller)
    const h2h = !!o.h2h && NET.mode === 'host' && !o.autopilot && !o.prog; delete o.h2h;
    // head to head time trials: the two of you take turns. Two runs of the same event on the same seed (so the other ten teams' times are the same):
    // the host's (team 7), then the guest's (the engine's 'only' option puts team 6 on the track), which carries the host's real time in place of a made-up one
    const turn = h2h && (SIM.EVENTS[o.event] || {}).tt ? (o.turn === 2 && T1 && T1.done ? 2 : 1) : 0; delete o.turn;
    if (h2h) { o.rival = 5; o.rivalStart = turn ? o.startRider : 'R'; SIX = null; curEv = null; }      // in a time trial your rival's timed rider is the same type as yours
    if (turn === 2) { o.only = 6; o.seed = T1.seed; }
    TURN = turn;
    if (o.jump === undefined) o.jump = !OLD_SPRINT;      // the two-part sprint, for every race here unless the link says sprint=old
    R = SIM.createRace(o); acc = 0; evSeen = 0; sling = call = false; RES = null; rode = -1; sixDone = null;
    const inProg = !!SIX && !o.autopilot; if (inProg) saveGame(); CUE = { items: [], lastT: -1e9, prev: { q: null }, broken: false };
    GV = null; TUTI = lesson; TS = lesson >= 0 ? newTS() : null; TUTS = null;
    if (lesson >= 0 && LESSONS[lesson].alone) for (const t of R.teams) if (!t.isPlayer) { t.out = true; t.active = null; for (const r of t.riders) r.role = 'off'; }      // an empty track, as the engine's own practice has
    if (TURN === 1) { T1 = { seed: o.seed, done: false, time: null }; delete R.ttTimes[R.rival.num]; }      // your rival has not ridden yet: no time for them on the board
    if (TURN === 2) R.ttTimes[R.player.num] = T1.time || 99;
    if (h2h && R.rival) {
      NET.gameId++; R.qteGrace = 0.5; R.jointSling = false; NET.pendSling = null; NET.pendCall = false; NET.sendAt = 0;
      GV = { CUE: { items: [], lastT: -1e9, prev: { q: null }, broken: false }, RES: null, rode: -1, stat: null, TS: null };
      if (lesson >= 0) { GV.TS = newTS(); TUTS = { h: TS, g: GV.TS }; }
      GV.stat = TURN ? statTurn(true) : asGuest(() => staticInfo(false));
    }
    return JSON.stringify(TURN ? statTurn(false) : staticInfo(inProg));
  }
  // what never changes in a race, for whoever is looking: 'player' and 'isPlayer' are the team of the view
  function staticInfo(inProg) {
    return {
      lap: SIM.LAP, width: SIM.W, rBend: SIM.R_BEND, straight: SIM.STRAIGHT, lanes: SIM.LANE, head: HEAD, per: PER,
      event: (SIM.EVENTS[R.event] || SIM.EVENTS.madison).name, ev: R.event || 'madison', laps: R.laps, player: R.player.num,
      prog: inProg, solo: !!R.solo, tt: !!R.tt, elim: !!R.elim, auto: !!R.opts.autopilot, crashes: !!R.opts.crashes, minutes: R.opts.minutes || 0, endLaps: R.endLaps || 0,
      h2h: !!R.rival, jump: !!R.opts.jump,
      tut: TUTI >= 0 ? { i: TUTI, n: LESSONS.length, title: LESSONS[TUTI].title, text: LESSONS[TUTI].text, keys: LESSONS[TUTI].keys, tasks: LESSONS[TUTI].tasks.map(t => t.t) } : null,
      teams: R.teams.map(t => ({ num: t.num, name: t.name, color: t.color, isPlayer: R.rival ? t === R.player : !!t.isPlayer, riders: t.riders.map(r => ({ id: r.id, name: r.name, type: r.type })) }))
    };
  }
  // head to head: the same race as the guest sees it. The bridge reads R.player everywhere, so for the guest's frame, words and result the
  // rival team stands in as R.player (the app does the same for the guest's results), with its own sling bar, call-outs, result and last rider
  let GV = null, TURN = 0, T1 = null;      // TURN: 1 or 2 in a head to head time trial, else 0. T1: what is kept of the first run
  // taking turns: both screens show the run from the rider's side; the one not riding is the watcher
  const riderIsGuest = () => !!(GV && R.tt && R.tt.team === R.rival.num);
  const riderView = fn => riderIsGuest() ? asGuest(fn) : fn();
  function statTurn(guestSide) {
    const x = riderView(() => staticInfo(false)); x.turn = TURN; x.watch = guestSide !== riderIsGuest(); x.own = guestSide ? R.rival.num : R.player.num; x.riding = R.tt.team; return x;
  }
  function wordsTurn(guestSide) {
    const o = riderView(slowObj), watch = guestSide !== riderIsGuest();
    if (watch) { if (o.tt) { o.tt.hint = ''; } o.result = R.finished && TURN === 2 ? (guestSide ? asGuest(result) : result()) : null; }      // the watcher: no riding hints, and at the end its own result
    if (TURN === 1) o.result = null;      // nothing to show until both have ridden
    return o;
  }
  function asGuest(fn) {
    const p = R.player, q = R.qte, lq = R.lastQte, c = CUE, rs = RES, rd = rode, ts = TS;
    R.player = R.rival; R.qte = R.rival.qte || null; R.lastQte = R.rival.lastQte || null; CUE = GV.CUE; RES = GV.RES; rode = GV.rode; TS = GV.TS;
    try { return fn(); } finally { GV.CUE = CUE; GV.RES = RES; GV.rode = rode; TS = ts; R.player = p; R.qte = q; R.lastQte = lq; CUE = c; RES = rs; rode = rd; }
  }
  function press(what) {
    if (mirror()) { guestPress(what); return; }
    if (what === 'sling') sling = true; else if (what === 'call') call = true;
  }
  // advance by real seconds; returns one Float32Array: header then PER floats a rider
  function tick(real, steer, thr, sprint, speed) {
    if (mirror()) return guestFrame(steer, thr, sprint);
    if (!R) return new Float32Array(0);
    acc += Math.min(0.1, real) * (speed || 1);
    let first = true;
    while (acc >= DT && !R.finished) {
      let input = R.opts.autopilot ? {} : { steer: steer, throttleDelta: thr * 0.5 * DT, sprint: !!sprint };
      if (first) { if (sling) input.slingPress = true; if (call) input.callToggle = true; sling = call = false; }
      if (GV) {      // head to head: each team gets its own player's controls (the app's tickInput)
        const rm = NET.remote, there = clock() - NET.peerAt < QUIET / 2, ri = there ? { steer: rm.st, throttleDelta: rm.thr * 0.5 * DT, sprint: !!rm.sp } : { steer: 0, throttleDelta: 0, sprint: false };      // nothing heard for half a second: their rider holds its line and effort, not their last key
        if (first) { if (NET.pendSling !== null) { ri.slingPress = true; if (NET.pendSling >= 0) ri.slingT = NET.pendSling; } if (NET.pendCall) ri.callToggle = true; NET.pendSling = null; NET.pendCall = false; }
        input = { byTeam: { [R.player.num]: input, [R.rival.num]: ri } };
      }
      first = false;
      SIM.step(R, DT, input); acc -= DT; cueTrack(); tutTrack(DT); if (R.player.active) rode = R.player.active.id;
      if (GV) asGuest(() => { cueTrack(); tutTrack(DT); if (R.player.active) rode = R.player.active.id; });
    }
    if (R.player.active) rode = R.player.active.id;
    // you are out: run the rest through quickly (the app's own rule). Head to head: only once both of you are out, so the one still in can ride on
    if (R.elim && R.player.elimOut && (!GV || R.rival.elimOut || R.rival.out) && !R.finished && !R.opts.autopilot) { let n = 0; while (!R.finished && n++ < 3000) SIM.step(R, DT, {}); }
    if (TURN === 1 && R.finished && T1 && !T1.done) { const r = result(); T1.done = true; T1.time = R.tt.time; T1.riders = r.riders; T1.note = r.note; }      // the host's run is over: keep its time and its riders' tanks for the results
    return TURN ? riderView(frame) : frame();
  }
  // one Float32Array for the view: header then PER floats a rider
  function frame() {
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
    const pos = R.tt ? EVNAME(R.event).toUpperCase() : (R.event !== 'madison' ? EVNAME(R.event).toUpperCase() + ' · ' : '') + (R.elim && R.player.elimOut ? 'OUT' : 'P' + (road.indexOf(R.player) + 1) + '/' + (R.elim ? R.teams.filter(q => !q.out).length : road.length)) + ' · ' + (R.timed ? 'LAP ' + (R.lapsDone + 1) + ' · ' + fmtT(R.clock - R.time) + ' left, then ' + R.endLaps + ' laps' : (R.elim ? R.teams.filter(q => !q.out).length + ' LEFT' : R.opts.minutes ? Math.max(0, R.laps - R.lapsDone) + ' LAPS TO GO' : 'LAP ' + Math.min(R.lapsDone + 1, R.laps) + '/' + R.laps) + ' · ' + fmtT(R.time)) + (R.opts.crashes ? '' : ' · crashes off');
    return { pos, txt, col };
  }
  // the result of the event, as the app's results screen sets it out; worked out once, when the race ends
  function result() {
    if (RES) return RES;
    const inProg = !!SIX && !R.opts.autopilot, ev = inProg && curEv ? curEv : { event: R.event || 'madison' };
    const me = R.player, res = inProg && sixDone !== R ? SIM.sixApply(SIX, R) : SIM.eventResult(R), mine = res.find(x => x.num === me.num), s = me.slings || {}; sixDone = R;      // the first call for a race also pays its result into the programme
    const ord = ordinal;
    // head to head: the engine ends the race for both when either ridden team has a serious crash, so the title says whose it was
    RES = {
      title: R.over === 'crash' ? (R.rival && !R.player.out ? 'Your rival has had a serious crash — the race is over' : 'Serious crash — your race is over') : 'Race results', event: EVNAME(ev.event) + (ev.night ? ' — ' + evWhere(ev) : ''), timeCol: res[0].time !== undefined, bare: !!R.elim,
      mine: 'You finished ' + ord(mine.pos) + ' of ' + res.length + (mine.laps ? ' · ' + (mine.laps > 0 ? '+' : '') + mine.laps + ' lap' + (Math.abs(mine.laps) > 1 ? 's' : '') : '') + ' · ' + mine.placing + ' points to the overall',
      rows: res.map(x => { const tm = R.teams.find(q => q.num === x.num); return { pos: x.pos, num: x.num, color: tm.color, me: tm === me,
        name: x.name + (tm.out && !R.tt && !R.elim ? ' (out)' : ''),
        a: x.time !== undefined ? (x.time >= 99 ? 'no time' : x.time.toFixed(3) + ' s') : (x.laps > 0 ? '+' : '') + x.laps, b: x.time !== undefined ? '' : String(x.pts),
        c: (x.placing ? '+' + x.placing : '–') + (x.lapsToOverall ? ' · ' + (x.lapsToOverall > 0 ? '+' : '') + x.lapsToOverall + ' lap' : '') }; }),
      riders: me.riders.map(r => ({ name: r.name + ' (' + r.type + ')', start: r.startReserve.toFixed(0) + '%', end: r.role === 'off' && !(r.dist > 0) ? 'did not ride' : r.reserve.toFixed(0) + '%' })),
      note: (R.tt ? (R.tt.release ? 'Release: ' + R.tt.release.quality + ' at ' + (R.tt.release.v * 3.6).toFixed(0) + ' km/h · ' : '') : R.solo ? '' : 'Slings: ' + (s.perfect || 0) + ' perfect, ' + (s.good || 0) + ' good, ' + (s.fumble || 0) + ' fumbled, ' + (s.missed || 0) + ' missed · ') + 'race time ' + fmtT(R.time),
      six: inProg ? sixBlock(false) : null
    };
    if (TURN === 2 && T1 && R.player !== R.rival) { RES.riders = T1.riders; RES.note = T1.note; }      // the host rode in the first run: its tanks and release are from there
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
    if (mirror()) return JSON.stringify(G.sl || {});
    if (!R) return '{}';
    return JSON.stringify(TURN ? wordsTurn(false) : slowObj());
  }
  function slowObj() {
    const st = SIM.standings(R), n0 = Math.max(0, R.events.length - 6), ev = R.events.slice(n0).map((e, i) => ({ i: n0 + i, rev: e.rev || 0, t: e.t, kind: e.kind, text: e.text, teams: evTeams(e.text) }));
    const lq = R.lastQte ? { quality: R.lastQte.quality, time: R.lastQte.time } : null;
    // who is where: the order on the road, then the teams not riding (the app's ON THE ROAD list)
    const road = SIM.roadOrder(R), alone = TUTI >= 0 && !!LESSONS[TUTI].alone, all = road.concat(R.teams.filter(t => !road.includes(t))).filter(t => !alone || t.isPlayer);      // a lesson on an empty track: no list of teams that are not there
    const final = !R.timed && R.nextSprintLap === R.laps, ja = R.player.active;
    return {
      time: R.time, timed: !!R.timed, clock: R.clock || 0, finished: !!R.finished, over: R.over || null, lapsDone: R.lapsDone, laps: R.laps, nextSprint: R.nextSprintLap,
      events: ev, lastQte: lq, combo: { items: CUE.items.map(i => ({ k: i.k, v: i.v, col: i.col, at: i.at })), lastT: CUE.lastT, broken: CUE.broken },
      spr: R.sprint ? 'SPRINT LAP ' + R.sprint.lap : final ? ((SIM.EVENTS[R.event] || {}).noSprints ? 'THE FINISH · first over the line wins' : 'FINAL SPRINT · double points') : nextLabel(),
      line: R.time >= 0 ? raceLine() : null,
      // eliminations: where you are on the road, for the line under the distance (the app: 'YOU ARE LAST — MOVE UP' or 'you are p of n', gone once two are left)
      elim: R.elim ? (() => { const ord = SIM.roadOrder(R); return { final: !!R.elim.final, p: R.player.active ? ord.indexOf(R.player) + 1 : 0, n: R.teams.filter(q => !q.out).length, out: !!R.player.elimOut }; })() : null,
      tt: R.tt ? ttInfo() : null,
      tut: TUTI >= 0 && TS ? tutWords() : null,
      jump: ja && ja.par && ja.par.jumpT ? { v: Math.round((ja.jump === undefined ? 1 : ja.jump) * 100) / 100, lock: !!ja.jumpLock, secs: Math.round(ja.par.jumpT * 10) / 10 } : null,      // the rider's jump store: how full, and whether it is shut until refilled
      road: all.map(t => { const r = t.active; return { num: t.num, color: t.color, me: t === R.player, riding: !!r, name: (r ? r.name : t.riders[0].name), kmh: r ? r.v * 3.6 : -1, laps: t.lapGain, pts: t.points, rank: st.indexOf(t) + 1, status: statusOf(t) }; }),
      result: R.finished && !R.opts.autopilot ? result() : null,
      table: st.map(t => ({ num: t.num, color: t.color, me: t === R.player, out: !!t.out, laps: t.lapGain, pts: t.points, name: t.active ? t.active.name : t.riders[0].name, kmh: t.active ? t.active.v * 3.6 : 0, status: (!t.isPlayer && t.ai && t.ai.role) || '' }))
    };
  }
  // what the menus need to know before a race exists: the events, and the names of your pair
  function menu() {
    const ev = {}; for (const k in SIM.EVENTS) { const E = SIM.EVENTS[k]; ev[k] = { name: E.name, solo: !!E.solo, tt: !!E.tt, pick: E.pick ? E.pick.type : 'R' }; }
    return JSON.stringify({ events: ev, S: SIM.PLAYER_TEAM.S.name, R: SIM.PLAYER_TEAM.R.name, lessons: tutList() });
  }
  // a test door: one engine step with the given input, with everything the bridge tracks after a step (the call-outs, the lesson's tasks)
  function step(input) { if (!R || R.finished) return; SIM.step(R, DT, input || {}); cueTrack(); tutTrack(DT); if (GV) asGuest(() => { cueTrack(); tutTrack(DT); }); }
  root.SD = { step, create, tick, slow, press, menu, prog, progLoad, progQuit, net, netCmd, netStat, get R() { return R; }, get NET() { return NET; }, get G() { return G; } };
})(typeof window !== 'undefined' ? window : globalThis);
