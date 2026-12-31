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
    if (a && pv.id === a.id && a.slingT > (pv.slingT || 0) + 1) add('SLINGSHOT', 1.2 * Math.max(pv.charge || 0, a.charge || 0) * 3.6, '#60a5fa');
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
    'night-short': ['One Night at the Six, short', 'Eight events. The final Madison is 8 minutes plus 50 laps.', 'About 1 hour'],
    night: ['One Night at the Six, long', 'Eight events. The final Madison is 60 minutes plus 50 laps.', 'About 2¼ hours'],
    'six-short': ['Six Days, short', 'Six nights of eight events, with short Madisons.', 'About 1 hour a night'],
    'six-full': ['Six Days, long', 'Six nights of eight events, with full-length Madisons.', 'About 2 hours a night']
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
      stTitle: oneNight(SIX) ? 'Standings' : 'Overall standings',
      stRows: SIM.sixRanking(SIX).map((q, i) => { const tm = R.teams.find(z => z.num === q.num); return { pos: i + 1, num: q.num, color: tm.color, name: tm.name, me: tm === me, laps: (q.laps > 0 ? '+' : '') + q.laps, pts: String(q.pts) }; }),
      stNote: 'Every 100 points adds a bonus lap.',
      tanks: 'Energy for the next event: ' + me.riders.map((r, k) => r.name + ' ' + tankOf(k) + '%').join(', ') + (nx && nx.n === 1 && nx.night > 1 ? '' : ''),
      hubHead: PROG_INFO[progMode(SIX)][0] + ' · ' + (SIX.history.length ? SIX.history.length + ' event' + (SIX.history.length > 1 ? 's' : '') + ' ridden' : 'not started'),
      next: null, over: null, note: '' };
    if (nx) {
      const E = SIM.EVENTS[nx.event], one = oneRider(nx.event), list = SIM.sixProgramme(nx.night, SIX.length);
      x.next = { head: 'Next race: ' + EVNAME(nx.event) + (nx.minutes ? ', ' + nx.minutes + ' min + 50 laps' : '') + ' · ' + evWhere(nx),
        strip: list.map((e, i) => ({ t: (i < nx.n - 1 ? '✓ ' : '') + EVNAME(e.event) + (e.minutes ? ' ' + e.minutes + ' min' : ''), s: i < nx.n - 1 ? 'done' : i === nx.n - 1 ? 'next' : '' })),
        rl: one ? 'Your rider' : 'Starting rider', rs: E.tt ? 'Rides the timed laps' : '',
        opts: [['S', 'Sprinter: ' + SIM.PLAYER_TEAM.S.name + ' · ' + tankOf(0) + '%'], ['R', 'Roller: ' + SIM.PLAYER_TEAM.R.name + ' · ' + tankOf(1) + '%']], want: E.pick ? E.pick.type : 'R', btn: 'Next race' };
      x.note = saved ? 'Progress saved.' : 'Your progress could not be saved on this device. It will be lost if you quit.';
    } else x.over = 'You finished ' + ordinal(SIM.sixRanking(SIX).findIndex(q => q.num === me.num) + 1) + ' overall.';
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
  const NOT_LINKED = 'Click Host to get a code, or enter a code and click Join.';
  const NO_LIB = 'Could not connect. Check your internet connection and reload the page.';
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
  const H2H_HOST = 'You are team 7 (white). Your rival is team 6 (light blue).', H2H_GUEST = 'You are team 6 (light blue). Your rival is team 7 (white).';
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
    netReset(); NET.code = randCode(); NET.mode = 'host'; mpStatus('Getting a code…');
    NET.tr = link(NET.code, true, onNet, (st, why) => {
      if (NET.mode !== 'host') return;
      if (st === 'closed') { if (NET.peerAt) NET.peerAt = 0.001; return; }      // the guest's end of the link has closed: gone, without waiting out the silence
      if (st === 'open') mpStatus('Give your rival the code ' + NET.code.toUpperCase() + '. Waiting for them to join…', 'amber');
      else if (st === 'error' && why === 'unavailable-id') hostGame();
      else if (st === 'error' && !peerHere()) { leaveGame(true); mpStatus(why === 'nolib' ? NO_LIB : 'Could not connect. Check your internet connection and try again.', 'red'); }
    });
  }
  function joinGame(c0) {
    const code = String(c0 || '').trim().toLowerCase();
    if (!/^[a-z]{4}$/.test(code)) { mpStatus('Enter the four-letter code from the host.', 'red'); return; }
    if (NET.tr) NET.tr.close();
    netReset(); NET.code = code; NET.mode = 'guest'; mpStatus('Joining ' + code.toUpperCase() + '…', 'amber');
    NET.tr = link(code, false, onNet, (st, why) => {
      if (NET.mode !== 'guest') return;
      if (st === 'open') mpStatus('Connected. Waiting for the host…', 'amber');
      else if (st === 'closed') { NET.gone = true; mpStatus('The host has left. Click Leave, then join again when they are back.', 'red'); }
      else if (st === 'error') { leaveGame(true); mpStatus(why === 'peer-unavailable' ? 'No race found with the code ' + code.toUpperCase() + '. Check it and try again.' : why === 'nolib' ? NO_LIB : 'Could not connect. Try again.', 'red'); }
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
    if (!was || NET.stKind === 'green') mpStatus('Connected. ' + H2H_HOST + (NET.scr === 'lobby' ? '' : NET.scr === 'pause' ? ' Press P to resume.' : ''), 'green');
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
    if (d.bye) { NET.gone = true; mpStatus('The host has left. Click Leave, then join again when they are back.', 'red'); return; }
    const first = !NET.snapAt, now = clock(); NET.snapAt = now; NET.gone = false;
    if (first || NET.stKind !== 'green') mpStatus('Connected. ' + H2H_GUEST + ' The host starts the race.', 'green');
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
        if (NET.scr === 'race' || NET.scr === 'pause') { if (NET.stKind !== 'red') mpStatus('Your rival lost connection. The race will resume when they are back.', 'red'); }
        else if (NET.stKind === 'green') mpStatus('Your rival has left. They can rejoin with the code ' + NET.code.toUpperCase() + '.', 'amber');
      }
    } else if (NET.mode === 'guest') {
      guestSend(false);
      const ok = NET.snapAt && now - NET.snapAt < DROP;
      if (!ok && NET.snapAt && NET.stKind !== 'red') mpStatus('Lost connection to the host. Wait, or click Leave and join again.', 'red');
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
  // ---- the tutorial: six lessons on the basics and five on tactics, each a few lines to read and a small ridden scene with tasks to tick off ----
  // Nothing here changes the engine. A lesson is an ordinary race started with its own options, sometimes with the other teams taken off the
  // track or the rider put somewhere (on the front, most of a lap clear), and a list of tasks checked after every step for whoever is looking:
  // in a linked game both players ride the same scene and each has their own list.
  const ordn = n => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
  const hold = (S, on, dt, secs) => { if (on) S.acc += dt; S.prog = Math.min(secs, Math.floor(S.acc)) + ' of ' + secs + ' s'; return S.acc >= secs; };
  const aheadOf = P => { let m = -1e9; for (const t of R.teams) if (t !== P && t.active) m = Math.max(m, t.active.dist); return m; };
  const putAt = (P, a, d) => { const by = d - a.dist; a.dist = d; a.s = SIM.mod(d, SIM.LAP); P.lastDist += by; };
  // ---- scripted riders: the tactics lessons, and the lap lesson ----
  // A lesson marked 'script' needs the other riders to do exactly what the lesson is about (attack now, ride through and off, let a gap go), so the
  // bridge rides them itself. Still nothing in the engine is changed: each of those teams is flagged as a ridden team (the engine already takes
  // controls for more than one team, for head to head) with 'follow' set on its riders, so they steer to a target line like any computer rider,
  // and before every step the bridge sets their effort, line and sprint. PUPS is the list of those teams, SC the state of the scene.
  let PUPS = null, SC = null;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const LANE0 = SIM.LANE.sprint, GAPL = SIM.BIKE_LEN + 0.5;
  const HUM = () => R.rival ? [R.player, R.rival] : [R.player];
  const pups = g => PUPS.filter(t => t.active && t.pup.grp === g).sort((a, b) => b.active.dist - a.active.dist);
  const frontOf = g => { const p = pups(g); return p.length ? p[0].active.dist : -1e9; };
  const tailOf = g => { const p = pups(g); return p.length ? p[p.length - 1].active.dist : 1e9; };
  const nm = t => (t.active || t.riders[0]).name + ' (' + t.num + ')';
  const nms = ts => { const a = ts.map(nm); return a.length < 2 ? a[0] || '' : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };
  const say = (kind, text) => { R.events.push({ t: R.time, kind, text }); };
  const pc = x => Math.round(clamp(x, 0, 9) * 100) + '%';
  // the top line as the game itself words it: a move by others, a move you are in, a lap that is nearly yours
  const moveTxt = (ts, lead) => 'TEAM' + (ts.length > 1 ? 'S ' : ' ') + ts.map(t => t.num).join(', ') + ' CLEAR · +' + Math.max(0, Math.round(lead)) + ' m · no chase';
  const clearTxt = (ts, lead) => 'YOU ARE CLEAR' + (ts.length ? ' with ' + ts.map(t => t.num).join(', ') : '') + ' · +' + Math.max(0, Math.round(lead)) + ' m · no chase';
  // the two-part sprint no longer shuts the sprint (16 Dec): Space always sprints, so the lessons have nothing to add here
  const spent = a => '';
  const inLane = a => Math.abs(a.h - LANE0) * SIM.W < 0.6;
  const strongest = n => pups('bunch').slice().sort((a, b) => (b.active.type === 'R') - (a.active.type === 'R') || b.active.par.pThr - a.active.par.pThr).slice(0, n);
  function pupInit(L) {
    PUPS = R.teams.filter(t => t !== R.player && t !== R.rival && t.active);
    for (const t of PUPS) { t.isPlayer = true; for (const r of t.riders) r.follow = true; t.pup = { mode: 'line', grp: 'bunch', i: 0.85, thr: 0.85, h: LANE0, sprint: false, t: 0, pull: 0, wait: 0 }; }
    SC = { v: { bunch: 15 }, tight: {}, t: 0, x: {}, txt: '', line: [], seat: -1, turn: 7, coh: 1 };
    if (L.setup) L.setup(SC);
    SC.on = true; if (SC.seat >= 0) seats(SC.seat); if (L.open) L.open(SC);      // before the countdown, so the rolling start is already the lesson's situation
  }
  // the players take the kth wheel of the line (and the one behind it), changing places with whoever is there
  function seats(k) {
    HUM().forEach((P, j) => {
      const a = P.active; if (!a) return;
      const ord = R.teams.filter(t => t.active).sort((x, y) => y.active.dist - x.active.dist), o = ord[Math.min(ord.length - 1, k + j)];
      if (o && o !== P && o !== R.player && o !== R.rival) { const d = o.active.dist, d0 = a.dist; putAt(P, a, d); putAt(o, o.active, d0); a.v = o.active.v; }
      a.h = LANE0; a.latV = 0;
    });
  }
  // hold a speed: the effort settles wherever that speed needs it, whoever the rider is and whatever shelter they have
  function cruise(u, r, v, dt) { const e = v - r.v; u.i = clamp(u.i + 0.3 * e * dt, 0.3, 1.25); u.thr = clamp(u.i + 0.9 * e, 0.15, 1.3); }
  // send a rider out of the bunch: up and round the line flat out until 'clear' metres ahead of it, then down to the black line in a group of its own
  // 'soft': the sprint is only to get past the front; from there it is a hard effort that a rider on the wheel can live with
  function launch(t, to, out, clear, wait, soft) { Object.assign(t.pup, { mode: 'go', grp: to, from: t.pup.grp, out, clear, wait: wait || 0, soft: !!soft, t: 0, i: 1.0 }); }
  // through and off for a group that may have people in it: the scripted rider on the front does a turn, swings up, lets the line pass underneath
  // (people included) and drops onto the last wheel. SC.line is the line as it stands, front first
  function rotate(g, dt) {
    const all = pups(g), inl = all.filter(t => t.pup.mode === 'line').map(t => t.active);
    const hum = HUM().map(P => P.active).filter(a => a && inLane(a) && inl.length && a.dist > inl[inl.length - 1].dist - 8 && a.dist < inl[0].dist + 8);
    const line = inl.concat(hum).sort((a, b) => b.dist - a.dist); SC.line = line;
    for (const t of all) {
      const r = t.active, u = t.pup;
      if (u.mode === 'line') {
        if (line[0] === r) { u.pull += dt; SC.x.pupFront = (SC.x.pupFront || 0) + dt; if (u.pull >= SC.turn && line.length > 1 && line[0].dist - line[1].dist < 5) { u.mode = 'drop'; u.pull = 0; u.t = 0; } }
        else u.pull = 0;
      } else if (u.mode === 'drop') {
        const last = line[line.length - 1];
        if (!last || r.dist < last.dist - GAPL || u.t > 14) u.mode = 'line';
      }
    }
  }
  // before every engine step: the scene's own events, then each scripted rider's effort, line and sprint. Returns their controls, by team
  function pupStep(dt) {
    const by = {}, L = LESSONS[TUTI];
    if (R.time >= -dt * 1.5) {      // from the step that takes the clock to nought, so the scene is set before the first look at the tasks
      SC.t += dt; if (L.scene) L.scene(SC, dt);
    }
    for (const t of PUPS) {
      const r = t.active, u = t.pup; if (!r) continue;
      u.t += dt; u.sprint = false;
      const Lw = r.nb.lead, gap = Lw ? r.nb.leadGap : 99, v = SC.v[u.grp] || 15;
      // behind a person, sit a little further off the wheel. The engine will not let a rider move across the line of one overlapping them, and it
      // moves riders one at a time, so a follower at the usual quarter of a metre can pin a person on the front who sits a touch below the line
      r.gapWant = Lw && !Lw.team.pup ? 0.8 : 0.25;
      if (u.mode === 'go' && u.t < u.wait) { u.h = LANE0; u.thr = 1.0; }
      else if (u.mode === 'go') {
        const lead = r.dist - frontOf(u.from);
        u.h = lead > 3.5 ? LANE0 : Lw && gap < 5 && Lw.v < r.v + 1 && !(Lw.team.pup && Lw.team.pup.grp === u.grp) ? Math.min(0.62, r.h + 0.14) : Math.max(u.out, Math.min(r.h, 0.62));      // round anyone in the way, a player included
        u.thr = r.effort < 0.85 ? 1.3 : 1.05; u.sprint = !r.blown && r.effort < 0.7 && !(u.soft && lead > 2);
        if (lead >= u.clear || u.t > u.wait + 16) { u.mode = 'line'; u.i = 1.05; }
      }
      else if (u.mode === 'drop') { u.h = LANE0 + 0.2; cruise(u, r, v - 1.4, dt); }
      else if (u.mode === 'loose') { u.h = u.lane; cruise(u, r, v - 1.6 - (u.slow || 0), dt); }
      else {
        u.h = LANE0;
        const grp = pups(u.grp).filter(x => x.pup.mode === 'line'), k = grp.indexOf(t);
        let far = k > 0 ? grp[k - 1].active.dist - r.dist : 0;
        if (SC.tight[u.grp]) for (const P of HUM()) { const a = P.active; if (a && inLane(a) && a.dist > r.dist && a.dist - r.dist < 30) far = Math.max(far, a.dist - r.dist); }
        // on its way down to the line with somebody in the place it wants: ease back behind them, or the two ride side by side for ever and neither can move
        const beside = r.h > LANE0 + 0.04 && R.riders.some(o => o !== r && o.role === 'active' && o.h < r.h - 0.02 && (r.h - o.h) * SIM.W < 1.4 && Math.abs(SIM.sd(r, o)) < SIM.BIKE_LEN + 0.1);
        if (beside) u.thr = 0.45;
        else if (Lw && gap < 6) { u.thr = gap < 0.8 ? 1.0 : gap < 3 ? 1.12 : 1.3; if (gap > 3.5 && r.v < Lw.v + 0.3 && !r.blown && r.effort < 0.7) u.sprint = true; }
        else if (far > 0 && far < 60) { u.thr = 1.3; u.sprint = far > 6 && !r.blown && r.effort < 0.6; }      // off the back of its own group: close up
        else cruise(u, r, v, dt);
      }
      r.throttle = clamp(u.thr, 0, 1.3); r.targetH = u.h;
      by[t.num] = { sprint: u.sprint, throttleDelta: 0 };
    }
    return by;
  }
  // one engine step. In a scripted lesson the scripted riders get their controls, and the engine's own commentary on them is dropped
  // (it would call a scripted rider "you"); a lap taken is still announced, and the scene says the rest itself
  function simStep(input) {
    if (!PUPS) { SIM.step(R, DT, input); return; }
    const by = pupStep(DT), n = R.events.length, base = input.byTeam || { [R.player.num]: input };
    SIM.step(R, DT, { byTeam: Object.assign({}, base, by) });
    if (R.events.length > n) { const keep = R.events.slice(n).filter(e => /taken a lap/.test(e.text)); R.events.length = n; for (const e of keep) R.events.push(e); }
  }
  const pupStatus = t => { const u = t.pup; return u.mode === 'go' && u.t >= u.wait ? 'attacking' : u.mode === 'drop' ? 'swinging off' : u.mode === 'loose' ? 'not working' : t.active.blown ? 'blown' : u.grp === 'bunch' ? 'in the bunch' : u.grp === 'lap' ? 'taking a lap' : u.grp === 'move' ? (SC.line[0] === t.active ? 'leading' : 'in the move') : 'away'; };
  // the two group lessons open with the players already clear with two strong riders. order 1: scripted, people, scripted. order 2: scripted, scripted, people
  function groupOpen(sc) {
    const g = strongest(2), hs = HUM().filter(P => P.active); sc.x.grp = g;
    for (const t of g) { t.pup.grp = 'move'; t.pup.i = 1.0; }
    const F = frontOf('bunch') + 45, ord = sc.order === 1 ? [g[0]].concat(hs, [g[1]]) : g.concat(hs);
    ord.forEach((t, i) => { const r = t.active; putAt(t, r, F - i * GAPL); r.h = LANE0; r.latV = 0; r.v = sc.v.move; });
    g[0].pup.pull = Math.max(0, sc.turn - 4);
  }
  // working together: one rotation is a full turn on the front (8 s at about 100%), off, and back onto a wheel. Each player has their own count,
  // and their own measure of how much the others will put up with (coh): soft-pedalling on the front or leaving it early runs it down
  function turnTrack(S, a, dt) {
    const k = SC.line.indexOf(a), front = k === 0, x = S.x;
    if (front) { x.front += dt; if (a.throttle < 0.9) x.coh -= dt / 10; }
    if (x.st === 'wait') {
      if (front) { x.st = 'turn'; x.on = 0; }
      else S.prog = k > 0 ? 'stay in the draft: ' + k + ' ahead of you' : 'get back into the line';
    }
    if (x.st === 'turn') {
      if (front) {
        if (a.throttle >= 0.95) x.on += dt;
        S.prog = 'on the front ' + Math.min(8, Math.floor(x.on)) + ' of 8 s' + (a.throttle < 0.95 ? ' · lift to 100%' : a.throttle > 1.1 ? ' · ease to 100%' : '');
        if (x.on >= 8) x.st = 'off';
      } else { x.st = 'wait'; x.coh -= 0.34; S.msg = 'You left the front too soon. Lead for the full 8 seconds.'; }
    }
    if (x.st === 'off') {
      if (front) S.prog = 'turn done: swing up (D) and ease off';
      else if (k > 0 && a.draftRed > 0.08) { x.st = 'wait'; x.rot++; x.coh = Math.min(1, x.coh + 0.2); S.msg = ''; return true; }
      else S.prog = k < 0 ? 'let them pass, then drop in behind the last rider (A)' : 'close up to the rider in front';
    }
    return false;
  }
  // sitting on: a visit to the front that ends without a full turn (6 s at about 100%) is a missed turn and costs the group's cohesion; a full turn restores it
  function sitTrack(S, a, dt) {
    const top = frontOf('move'), x = S.x, front = inLane(a) && a.dist > top + 0.3 && a.dist < top + 25;
    if (front) {
      x.on += dt; x.front += dt; if (a.throttle >= 0.95) x.work += dt;
      if (x.work >= 6 && !x.paid) { x.paid = true; x.full++; SC.coh = Math.min(1, SC.coh + 0.5); }
    } else if (x.on > 0) {
      if (x.on > (SC.x.stall ? 2 : 0.4) && !x.paid) { x.missed++; SC.coh -= 0.3; }
      x.on = 0; x.work = 0; x.paid = false;
    }
    return front;
  }
  const LESSONS = [
    { id: 'controls', short: 'Riding the bike', title: 'Riding the bike', mins: 'About 1 minute', line: 'Effort, steering and sprinting.',
      text: ['Learn to control your effort, steer and sprint.'],
      sit: 'alone on an empty track', keys: 'W / S effort · A / D down / up the track · Space sprint · C camera', opts: { event: 'points', laps: 600 }, alone: true,
      cards: [
        { at: 0, title: 'Effort', point: 'effort', say: ['W raises your effort. S lowers it. The blue bar shows how hard you are pushing.', 'Effort works like a throttle. Your speed takes a moment to catch up. 100% is the hardest pace you can hold for long.'] },
        { at: 1, title: 'Easing off', point: 'speed', say: ['Lower your effort and watch your speed drop.'] },
        { at: 2, title: 'Up the banking', say: ['D steers up the track. A steers down.', 'The top of the track is the long way round. You lose ground on riders below you.'] },
        { at: 3, title: 'The black line', say: ['The black line at the bottom is the shortest way round.', 'Stay on it unless you are passing or letting someone through.'] },
        { at: 4, title: 'The sprint', point: 'red', say: ['Hold Space to sprint. It fills the red bar quickly.', 'Sprint to win points, attack and close gaps.'] } ],
      tasks: [
        { t: 'Hold W until your effort reads 100%', ok: (S, P, a) => a.throttle >= 1.0 },
        { t: 'Hold S to ease back to 70% or less', ok: (S, P, a) => { S.prog = 'effort ' + pc(a.throttle) + ' · ' + Math.round(a.v * 3.6) + ' km/h'; return a.throttle <= 0.7; } },
        { t: 'Hold D to ride up into the top half of the track', ok: (S, P, a) => a.h >= 0.55 },
        { t: 'Hold A to drop back down to the black line', ok: (S, P, a) => a.h <= 0.13 },
        { t: 'Hold Space to sprint for 3 seconds', ok: (S, P, a, dt) => hold(S, a.sprint && !a.blown, dt, 3) } ],
      fb: () => ['You can now ride, steer and sprint.', 'Top tip: spend most of a race on the black line, near 100%.'] },
    // ---- a lesson in steps: each step stops the race with a card that points at one thing on the screen; a step with a task is then played ----
    { id: 'read', short: 'Reading the race', title: 'Reading the race', mins: 'About 3 minutes', line: 'What the bars, map and radar tell you.',
      text: ['Learn what is on the screen and when to look at it.'],
      sit: 'fifth in line', keys: 'W / S effort · D pull out · A back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 900,
      setup: sc => { sc.v.bunch = 15.0; sc.v.away = 15.6; sc.seat = 4; },
      scene: sc => {
        if (sc.x.goAtt && !sc.x.att) { const me = R.player.active, b = pups('bunch').filter(t => !me || t.active.dist < me.dist - 3), t = b.slice(2).find(x => x.active.type === 'R') || b[b.length - 1]; if (t) { sc.x.att = t; launch(t, 'away', 0.32, 18, 0); sc.x.news = nm(t) + ' has attacked'; say('attack', sc.x.news); } }
        if (sc.x.att) { const lead = sc.x.att.active.dist - frontOf('bunch'); sc.v.away = lead > 30 ? 15.0 : 15.6; sc.txt = moveTxt([sc.x.att], lead); }
      },
      steps: [
        { title: 'Effort and speed', point: 'effort', say: ['The blue bar is your effort. The big number is your speed.'] },
        { title: 'The draft', point: 'chips', say: ['You are in another rider\'s draft. You go just as fast for less work. The green DRAFT label shows how much you save.', 'Leave the draft and it changes to IN THE WIND. Riding there costs more energy.'],
          task: { t: 'Stay in the draft for 5 seconds', ok: (S, P, a, dt) => hold(S, a.draftRed > 0.08, dt, 5) }, },
        { title: 'The radar', point: 'radar', say: ['The radar shows the riders around you, seen from above. You are in the middle.', 'A rider is about to pass you on the outside. You will see them on the radar first.'],
          go: () => { SC.x.goAtt = true; },
          task: { t: 'Stay in line and watch the radar as a rider passes', ok: (S, P, a) => { const t = SC.x.att; S.prog = !t ? '' : t.active.dist < a.dist ? 'coming up behind you' : 'going past'; return !!t && t.active.dist > a.dist + 12; } } },
        { title: 'Race updates', point: 'news', news: true, say: ['That was an attack. Attacks, sprints, crashes and laps taken are announced here.'] },
        { title: 'The map', point: 'map', say: ['The map shows the whole track. You are the white dot. Riders in the latest update pulse.', 'A red ring means a rider is over half-way to taking a lap.'] },
        { title: 'The rider table', point: 'table', say: ['Teams are listed in the order they are on the track. NO. matches the number on the rider\'s back.', 'RANK is their place in the race. STATUS is what they are doing now.'] },
        { title: 'The red bar', point: 'red', say: ['The red bar fills when you sprint or ride over 100%. It drains when you ease off. If it fills up, you blow and lose power.', 'The next lesson is about using it.'] },
        { title: 'The tank', point: 'tank', say: ['The green bar is your energy for the race. It only goes down.', 'Ride in the draft to save it.'] },
        { title: 'Back into the line', point: 'radar', say: ['Now leave the line and rejoin it at the back. Pull out, ease off and let the riders pass.', 'Use the radar to see when the last rider has passed. Then get your effort back up quickly.'],
          go: () => { SC.v.bunch = 15.6; },
          task: { t: 'Pull out (D) and ease to 60% (S). When the line has passed, lift to 100% (W) and drop in behind (A)', ok: (S, P, a, dt) => { const behind = pups('bunch').filter(t => t.active.dist < a.dist + 1).length; S.prog = behind > 2 ? behind + ' still to come past' + (a.throttle > 0.7 ? ' · ease to 60% (S)' : '') : behind ? behind + ' to come: get ready to lift to 100% (W)' : a.draftRed > 0.08 ? 'on the wheel' : 'drop in behind the last rider (A)' + (a.throttle < 0.95 ? ' · effort to 100% (W)' : ''); return hold(S, !behind && a.draftRed > 0.08, dt, 1.5); } } } ],
      fail: (S, P, a) => a && tailOf('bunch') - a.dist > 40 ? 'You lost the bunch. Get back to 100% sooner and drop in behind the last rider.' : '',
      fb: () => ['You are back in the draft.', 'Top tip: check the red bar often. Check the map when an update appears.'] },
    { id: 'energy', short: 'Energy', title: 'Energy', mins: 'About 1 minute', line: 'Go hard, then recover.',
      text: ['Learn to go hard and recover before you blow.'],
      sit: 'in the bunch', keys: 'W / S effort · A / D steer · Space sprint', opts: { event: 'points', laps: 150 },
      cards: [
        { at: 0, title: 'Go hard', point: 'red', say: ['Riding over 100% fills the red bar slowly. Sprinting fills it quickly.', 'Pull out of the line, then hold the sprint.'] },
        { at: 1, title: 'Recover', point: 'chips', say: ['If the red bar fills up, you blow. You lose power until it is half empty.', 'It drains fastest when you ease off in the draft.'] } ],
      tasks: [
        { t: 'Pull out (D) and hold Space until the red bar passes 80%', ok: (S, P, a) => { S.prog = 'red bar ' + Math.round(a.effort * 100) + '%' + spent(a); return a.effort >= 0.8; } },
        { t: 'Ease off (S) and sit behind a rider until the red bar is under 40%', ok: (S, P, a) => { S.prog = a.blown ? 'BLOWN · red bar ' + Math.round(a.effort * 100) + '%' : 'red bar ' + Math.round(a.effort * 100) + '%'; return a.effort < 0.4; } } ],
      fb: (S, P) => [S.blown ? 'You blew up ' + (S.blown > 1 ? S.blown + ' times' : 'once') + '. Ease off a little earlier next time.' : 'You recovered without blowing.',
        'Your tank is at ' + Math.round(P.active ? P.active.reserve : 0) + '%. It will not refill during the race.', 'Top tip: after a hard effort, get back in the draft.'] },
    { id: 'boost', short: 'Slingshots and drops', title: 'Slingshots and track drops', mins: 'About 2 minutes', line: 'Two ways to gain speed for less energy.',
      text: ['Use a rider\'s draft and the banking to gain speed.'],
      sit: 'fifth in line', keys: 'W / S effort · D up the track · A down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 500,
      setup: sc => { sc.v.bunch = 15.0; sc.seat = 4; },
      fail: (S, P, a) => a && tailOf('bunch') - a.dist > 50 ? 'You lost the bunch. Keep your effort near 100%.' : '',
      steps: [
        { title: 'The slingshot', point: 'chips', say: ['Sit close behind a rider and push hard. Blue arrows light up beside them as your slingshot charges.', 'SLINGSHOT READY appears here when you can use it. A fuller charge gives more speed.'] },
        { title: 'Charge it', point: 'chips', say: ['Stay close behind the rider at 100%. The slingshot label fills as it charges.'],
          task: { t: 'Stay close behind a rider at 100% until the slingshot is charged', ok: (S, P, a) => { S.prog = 'slingshot ' + pc(a.charge || 0) + (a.nb.lead && a.nb.leadGap < 3 ? (a.throttle < 0.95 ? ' · effort to 100% (W)' : '') : ' · get closer to the rider in front'); return (a.charge || 0) >= 0.97; }, then: (S, P, a) => { S.x.ss = a.slingshots; } } },
        { title: 'Use it', say: ['Pull out in one smooth move and keep steering until you are clear. You get a burst of speed.', 'It takes a few seconds before you can charge it again.'],
          task: { t: 'Hold D to pull out and use the slingshot', ok: (S, P, a) => { S.prog = a.slingshots > S.x.ss ? '' : (a.charge || 0) < 0.15 ? 'slingshot lost: get behind a rider and charge it again' : 'slingshot ' + pc(a.charge || 0); return a.slingshots > S.x.ss; } } },
        { title: 'The track drop', say: ['Ride up the banking, then steer back down. Gravity gives you a burst of speed.', 'DROP IN shows how much you gained.'],
          task: { t: 'Ride into the top half of the track (D), then drop to the black line (A)', ok: (S, P, a) => { if (a.h >= 0.55) S.x.up = true; const kmh = a.diveT > 0 ? a.diveBoost * 3.6 : 0; S.prog = !S.x.up ? 'keep going up (D)' : 'now drop (A)' + (kmh >= 1 ? ' · +' + Math.round(kmh) + ' km/h' : ''); return !!S.x.up && kmh >= 1.5 && a.h < 0.3; } } },
        { title: 'Combine them', point: 'chips', say: ['Slingshot up the track, then drop straight back down. You keep both bursts of speed.', 'You are back in the line to try it.'],
          go: (S, P, a) => { seats(4); a.charge = 0; a.throttle = 1.0; S.x.ss2 = a.slingshots; S.x.fire = undefined; },
          task: { t: 'Charge the slingshot, hold D to pull out and climb, then drop back down (A)', ok: (S, P, a) => { if (S.x.ss2 === undefined) S.x.ss2 = a.slingshots; if (a.slingshots > S.x.ss2) { S.x.ss2 = a.slingshots; S.x.fire = R.time; S.x.up2 = false; } if (a.h >= 0.4) S.x.up2 = true; const live = S.x.fire !== undefined && R.time - S.x.fire < 8, kmh = a.diveT > 0 ? a.diveBoost * 3.6 : 0; S.prog = live ? 'slingshot used: ' + (S.x.up2 ? 'now drop back down (A)' : 'keep going up (D)') + ' · ' + Math.max(0, Math.ceil(8 - (R.time - S.x.fire))) + ' s' : 'slingshot ' + pc(a.charge || 0) + (a.nb.lead && a.nb.leadGap < 3 ? '' : ' · get closer to the rider in front'); return live && !!S.x.up2 && kmh >= 1.5; } } } ],
      fb: (S, P) => ['You combined both. Your red bar is at ' + pc(P.active ? P.active.effort : 0) + '.', 'Top tip: use a slingshot to attack or to pass in a sprint.'] },
    { id: 'sling', short: 'Hand slings', title: 'Hand slings', mins: 'About 2 minutes', line: 'Swap riders with a hand sling.',
      text: ['In a Madison, one rider races while the other rests at the top of the track. Learn to swap them.'],
      sit: 'alone, with your partner resting above you', keys: 'R call a change · X hand sling · W / S effort · A / D steer', opts: { event: 'madison', minutes: 30 }, alone: true,
      start: (S, P) => { S.x.base = (P.slings.perfect || 0) + (P.slings.good || 0); },
      cards: [
        { at: 0, title: 'Call a change', point: 'tank', say: ['The two small MATE bars show your partner\'s red bar and tank.', 'Press R to call a change. Your partner will drop down in front of you.'] },
        { at: 1, title: 'The hand sling', say: ['Ride into the box behind your partner. A timing bar appears.', 'Press X when the marker is on gold for a perfect sling. Green is good. Miss both and you lose speed.'] },
        { at: 2, title: 'Swap back', say: ['You are now riding your partner. Swap again.'] } ],
      tasks: [
        { t: 'Press R to call a change', ok: (S, P) => P.relay.called || !!R.qte },
        { t: 'Ride into the box, then press X on the gold', ok: (S, P) => { const lq = R.lastQte; S.prog = lq && lq.quality !== 'perfect' && lq.quality !== 'good' ? 'last one: ' + lq.quality + ' · press R and try again' : ''; return (P.slings.perfect || 0) + (P.slings.good || 0) - S.x.base >= 1; } },
        { t: 'Change again: R to call, X on the gold', ok: (S, P) => { S.prog = P.relay.called || R.qte ? '' : 'press R'; return (P.slings.perfect || 0) + (P.slings.good || 0) - S.x.base >= 2; } } ],
      fb: (S, P) => ['Slings: ' + (P.slings.perfect || 0) + ' perfect, ' + (P.slings.good || 0) + ' good, ' + (P.slings.fumble || 0) + ' fumbled, ' + (P.slings.missed || 0) + ' missed.',
        'Top tip: change before a sprint, once your partner has recovered.'] },
    { id: 'sprint', short: 'The bunch sprint', title: 'The bunch sprint', mins: 'Under 1 minute', line: 'Time your sprint to the line.',
      text: ['Save your energy, then sprint at the right moment.'],
      sit: 'fifth in line, four laps to go', keys: 'Space sprint · D pull out of the draft · A back down · W / S effort', opts: { startRider: 'S', event: 'scratch', laps: 4 },
      place: () => seats(4),      // fifth wheel, from the countdown on
      fail: (S, P) => { if (!R.finished) return ''; const x = SIM.eventResult(R).find(q => q.num === P.num); S.x.pos = x ? x.pos : 12; return S.x.pos > 6 ? 'You finished ' + ordn(S.x.pos) + '. Stay in the draft until a lap and a half to go, then sprint to the line.' : ''; },
      cards: [
        { before: 0, title: 'Your sprinter', say: ['Each pair has a sprinter and a roller. The sprinter is faster in a sprint but tires sooner at a steady pace.', 'The first few seconds of a sprint are the fastest. That kick takes about a minute to come back.'] },
        { at: 0, title: 'Wait', point: 'box', say: ['Stay in the draft near the front. This box counts down to the finish.', 'Save your energy for the sprint.'] },
        { at: 1, title: 'Go', point: 'box', say: ['A lap and a half to go. Sprint now.', 'Pull out if you need room. Hold Space to the line.'] } ],
      tasks: [
        { t: 'Sit in the draft until a lap and a half to go', ok: (S, P, a) => { S.prog = Math.max(0, R.toSprint / SIM.LAP).toFixed(1) + ' laps to go'; return R.toSprint < 1.5 * SIM.LAP; } },
        { t: 'Hold Space to the line and finish in the top six', ok: (S, P, a) => { S.prog = Math.round(R.toSprint) + ' m to go'; return R.finished; } } ],
      fb: S => ['You finished ' + ordn(S.x.pos || 12) + ' of 12.', 'Madisons and points races have a sprint every 10 laps, for 5, 3, 2 and 1 points.', 'Top tip: go with about a lap and a half left. Too early and you may blow before the line.'] },
    { id: 'attack', short: 'Taking a lap', title: 'Taking a lap', mins: 'About 2 minutes', line: 'Attack, get clear and take a lap.',
      text: ['Laps count before points. Ride away from the front of the bunch and catch the back of it to take a lap.'],
      sit: 'third in line', keys: 'W / S effort · D pull out · A back down · Space sprint', opts: { startRider: 'R', event: 'scratch', laps: 600 }, script: true, limit: 330,
      setup: sc => { sc.v.bunch = 15.0; sc.v.away = 17.0; sc.seat = 2; },
      // the last stage: once a player is close, two riders counter-attack off the front and the bunch lifts its pace
      scene: sc => {
        if (sc.x.counter && !sc.x.gone) { sc.x.gone = true; const b = pups('bunch').slice(0, 4).sort((x, y) => (y.active.type === 'R') - (x.active.type === 'R')).slice(0, 2).sort((x, y) => y.active.dist - x.active.dist); launch(b[0], 'away', 0.3, 20, 0); launch(b[1], 'away', 0.3, 20, 0.4); sc.v.bunch = 16.1; sc.x.news = 'Counter-attack by ' + nms(b) + ''; say('counter', sc.x.news); }
        const me = R.player.active; if (me) sc.txt = !sc.x.cut ? (me.dist - frontOf('bunch') > 5 ? clearTxt([], me.dist - frontOf('bunch')) : '') : R.player.lapGain > (sc.x.lap0 || 0) ? '' : 'YOU ARE TAKING A LAP · ' + Math.max(0, Math.round(tailOf('bunch') + SIM.LAP - me.dist - SIM.BIKE_LEN)) + ' m to go';
      },
      fail: (S, P, a) => S.k >= 3 && a && P.lapGain === S.x.lap0 && tailOf('bunch') + SIM.LAP - a.dist > 70 ? 'The bunch got away. Ride just over 100% to close the gap, then sprint the last few metres.' : '',
      cards: [
        { before: 0, title: 'Your roller', say: ['The roller can hold a hard pace for longer. That makes them a good choice for taking a lap.', 'Their sprint is weaker than the sprinter\'s.'] },
        { at: 0, title: 'The launch', point: 'chips', say: ['Start with a slingshot. Stay close behind the rider in front at 100%.'] },
        { at: 1, title: 'Go', say: ['Pull out and sprint.', 'Hold Space down until you have a gap.'] },
        { at: 2, title: 'Open the gap', point: 'top', say: ['Keep sprinting. Your lead is shown at the top of the screen.', 'The bunch will not chase in this lesson. In a race, it often will.'] },
        { before: 3, title: 'Well done, you got the gap!', say: ['In a race, the bunch will now take turns to chase you.', 'The last 40 metres are often the hardest. Riders attack from the bunch as you get close, and the pace goes up.', 'Next, you are 40 metres from the back of the bunch.'] },
        { at: 3, title: 'Close the gap', point: 'top', say: ['The distance to the back of the bunch is shown here.', 'Ride at 100 to 108%. Save your sprint.'] },
        { before: 4, title: 'Counter-attack!', point: 'news', news: true, say: ['Riders are attacking from the bunch. The pace is going up.', 'The update names them. They also pulse on the map.'] },
        { at: 4, title: 'Sprint', point: 'top', say: ['Hold Space and catch the bunch before it gets away.'] } ],
      tasks: [
        { t: 'Stay close behind the rider in front at 100% until the slingshot is ready', ok: (S, P, a) => { S.prog = 'slingshot ' + pc(a.charge || 0) + (a.nb.lead && a.nb.leadGap < 3 ? '' : ' · get closer to the rider in front'); return (a.charge || 0) >= 0.97; }, then: (S, P, a) => { S.x.ss = a.slingshots; } },
        { t: 'Hold D to pull out, and sprint (Space)', ok: (S, P, a) => { S.prog = a.slingshots > S.x.ss ? '' : (a.charge || 0) < 0.15 ? 'slingshot lost: get behind a rider and charge it again' : 'slingshot ' + pc(a.charge || 0); return a.slingshots > S.x.ss; } },
        { t: 'Sprint until you are 25 m clear of the bunch', ok: (S, P, a) => { const d = a.dist - frontOf('bunch'); S.prog = (d > 0 ? Math.round(d) + ' m clear' : Math.round(-d) + ' m behind the front') + spent(a); return d >= 25; },
          late: true,
          then: (S, P, a) => {
            putAt(P, a, tailOf('bunch') + SIM.LAP - 40 - SIM.BIKE_LEN); a.h = LANE0; a.latV = 0; a.v = 16.4; a.effort = Math.min(a.effort, 0.2); a.blown = false; a.sprint = false; a.throttle = 1.02; a.charge = 0; a.jump = 1; a.jumpLock = false; S.blown = 0; S.wasBlown = false; S.x.lap0 = P.lapGain;
            if (!SC.x.cut) { SC.x.cut = true; SC.x.lap0 = P.lapGain; SC.v.bunch = 15.6; for (const t of pups('bunch')) { t.active.v = 15.6; t.pup.i = 0.95; } }
            S.msg = GV ? 'You are now 40 m from the back of the bunch.' : ''; } },
        { t: 'Ride at 100 to 108% to close the gap', ok: (S, P, a) => { const g = tailOf('bunch') + SIM.LAP - a.dist - SIM.BIKE_LEN; S.prog = Math.max(0, Math.round(g)) + ' m to the bunch · effort ' + pc(a.throttle) + (a.blown ? ' · BLOWN: ease off' : a.sprint ? ' · save your sprint' : a.throttle > 1.1 ? ' · too hard' : a.throttle < 1.0 ? ' · lift it over 100%' : ''); return g <= 12 || P.lapGain > S.x.lap0; },
          then: S => { SC.x.counter = true; S.msg = GV ? 'Riders are attacking and the pace has gone up.' : ''; } },
        { t: 'Sprint (Space) to catch the bunch', ok: (S, P, a) => { const g = tailOf('bunch') + SIM.LAP - a.dist - SIM.BIKE_LEN; S.prog = P.lapGain > S.x.lap0 ? '' : Math.max(0, Math.round(g)) + ' m to the last rider' + (a.blown ? ' · BLOWN: ease off' : a.sprint ? '' : ' · sprint now'); return P.lapGain > S.x.lap0; } } ],
      fb: S => [S.blown ? 'You took the lap, but you blew on the way. Ride steadier before the sprint.' : 'You took a lap without blowing.', 'In a race this takes two or three minutes, and the bunch will chase.', 'Top tip: attack just after a sprint, when the bunch eases.'] },
    { id: 'paceline', short: 'The pace line', title: 'The pace line', mins: 'About 1 minute', line: 'Take a turn on the front, then rest.',
      text: ['Riders take short turns on the front, then rest in the draft. Together they go faster.'],
      sit: 'leading the line', keys: 'W / S effort · D swing up · A drop back down', opts: { event: 'points', laps: 150 },
      place: () => seats(0),      // on the front, from the countdown on
      start: (S, P, a) => { if (GV && a) { putAt(P, a, aheadOf(P) + 2.4); a.h = SIM.LANE.sprint; a.targetH = SIM.LANE.sprint; a.throttle = 1.0; } },      // two players: each is put on the front as it starts, to do their own turn
      // dropped: nobody within 15 m ahead for four seconds once the line has gone by
      fail: (S, P, a) => { if (!a || R.time < 1) return ''; const gap = Math.min(...R.teams.filter(t => t !== P && t.active).map(t => t.active.dist - a.dist).filter(d => d > 0).concat([999])); const none = R.teams.every(t => t === P || !t.active || t.active.dist > a.dist); if (none && gap > (S.k ? 15 : 30)) { if (S.x.dropT === undefined) S.x.dropT = R.time; } else S.x.dropT = undefined; return S.x.dropT !== undefined && R.time - S.x.dropT > 4 ? 'Dropped. Lift your effort to 100% as the last rider passes you.' : ''; },
      cards: [
        { at: 0, title: 'Your turn', point: 'chips', say: ['You are on the front, in the wind.', 'Ride at a steady 100% for about 8 seconds.'] },
        { at: 1, title: 'Swing off wide', say: ['Your turn is done. Ride at least half-way up the track. If you stay low, the riders behind will follow you.', 'It is further round up there, so you drop back without braking.'] },
        { at: 2, title: 'Rejoin the line', point: 'radar', say: ['Let the line pass below you and watch the radar. When the last rider has gone by, lift your effort and drop in behind.', 'Do not wait too long or you will be dropped.'] } ],
      tasks: [
        { t: 'Lead the line for 8 seconds at about 100%', ok: (S, P, a, dt) => { const on = R.bunchOrder && R.bunchOrder[0] === P; const done = hold(S, on && a.throttle >= 0.92, dt, 8); if (!on) S.prog = 'get to the front of the line · ' + S.prog; return done; } },
        { t: 'Ride at least half-way up the track (D), then ease to 85% (S)', ok: (S, P, a) => { S.prog = a.h < 0.45 ? 'further up the track (D)' : a.throttle > 0.87 ? 'now ease to 85% (S)' : ''; return a.h >= 0.45 && a.throttle <= 0.87; } },
        { t: 'Let three riders pass, then drop in behind the last one (A)', ok: (S, P, a) => { const p = SIM.roadOrder(R).indexOf(P); S.prog = p < 3 ? (3 - p) + ' more to pass' : a.h >= 0.3 ? 'lift to 100% (W) and drop in behind (A)' : a.draftRed > 0.08 ? '' : 'close up to the rider in front'; return p >= 3 && a.h < 0.3 && a.draftRed > 0.08; } } ],
      fb: () => ['That is one full turn.', 'Top tip: swing wide. It shows the riders behind that your turn is over.'] }
    ,
    // ---- tactics: five scenes in which the other riders are scripted (see pupStep) ----
    { id: 'chase', sect: 'tactics', short: 'Chasing down rivals', title: 'Chasing down rivals', mins: 'About 1 minute', line: 'Catch a rider who has attacked.',
      text: ['A dangerous rival is about to attack. Do not let them get away.'],
      sit: 'fifth in line', keys: 'W / S effort · D pull out · A back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 200,
      setup: sc => { sc.v.bunch = 15.0; sc.v.away = 15.7; sc.seat = 4; },
      scene: sc => {
        // the attacker comes from well back in the line, so it is at speed as it comes over the players' shoulders
        if (!sc.x.att && sc.t >= 0.3) { const b = pups('bunch'), back = b.slice(6), t = back.find(x => x.active.type === 'R') || b[Math.min(b.length - 1, 8)]; sc.x.att = t; launch(t, 'away', 0.32, 18, 0); }
        const t = sc.x.att; if (!t) return;
        const me = R.player.active, lead = t.active.dist - frontOf('bunch');
        if (!sc.x.said && (!me || t.active.dist > me.dist + 1.5)) { sc.x.said = true; sc.x.news = nm(t) + ' has attacked'; say('attack', sc.x.news); }
        if (t.pup.mode === 'line') sc.x.clear = true;
        sc.v.away = lead > 28 ? 15.2 : 15.7; sc.txt = sc.x.said ? moveTxt([t], lead) : '';
      },
      fail: (S, P, a) => SC.x.att && a && SC.x.att.active.dist - a.dist > 60 ? 'The attacker got away. Get to the front sooner, then hold 110 to 115%.' : '',
      cards: [
        { at: 0, title: 'Watch the radar', point: 'radar', say: ['The attack will come from behind you.'] },
        { before: 1, title: 'Attack!', point: 'news', news: true, say: ['A dangerous rival has attacked.', 'Their lead is shown at the top of the screen. They pulse on the map.'] },
        { at: 1, title: 'Get to the front', say: ['Pull out, pass the riders ahead and drop back to the black line. Save your sprint.'] },
        { at: 2, title: 'Chase', point: 'effort', say: ['Ride at 110 to 115%. You can hold that long enough to catch them.', 'If you sprint, you may blow before you get there.'] } ],
      tasks: [
        { t: 'Stay in line and watch for the attack', ok: (S, P, a) => { S.prog = 'watch the radar'; return !!SC.x.said; } },
        { t: 'Pull out (D), pass the line and drop in at the front (A)', ok: (S, P, a) => { if (!SC.x.said) { S.prog = 'stay in line'; return false; } const n = pups('bunch').filter(t => t.active.dist > a.dist).length; S.prog = n ? n + ' still ahead of you' : ''; return n === 0; }, then: S => { S.x.t0 = R.time; S.x.band = 0; } },
        { t: 'Ride at 110 to 115% until you catch the attacker', ok: (S, P, a, dt) => { const g = SC.x.att.active.dist - a.dist - SIM.BIKE_LEN, th = a.throttle; if (!a.sprint && th >= 1.08 && th <= 1.17) S.x.band += dt;
            S.prog = 'gap ' + Math.max(0, Math.round(g)) + ' m · effort ' + pc(th) + (a.blown ? ' · BLOWN: ease off' : a.sprint ? ' · no need to sprint' : th > 1.17 ? ' · too hard' : th < 1.08 ? ' · lift it to 110%' : ' · hold that'); return !!SC.x.clear && g <= 3 && g > -3; } } ],
      fb: (S, P) => { const T = Math.max(1, R.time - (S.x.t0 || 0)); return ['You caught the attacker in ' + Math.round(T) + ' seconds, ' + Math.round(100 * clamp((S.x.band || 0) / T, 0, 1)) + '% of them at 110 to 115%. Your red bar is at ' + pc(P.active ? P.active.effort : 0) + '.',
        'Top tip: use your roller to chase if you can. They can hold a hard pace for longer.']; } },
    { id: 'mark', sect: 'tactics', short: 'Marking the moves', title: 'Marking the moves', mins: 'About 1 minute', line: 'Follow an attack and save your energy.',
      text: ['Three strong riders are about to attack. They will be hard to catch, so go with them.'],
      sit: 'fourth in line', keys: 'D pull out · Space sprint · W / S effort · A back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 200,
      setup: sc => { sc.v.bunch = 15.0; sc.v.move = 16.0; sc.seat = 3; },
      scene: sc => {
        if (!sc.x.mv && sc.t >= 0.3) { const me = R.player.active, all = pups('bunch').filter(t => !me || t.active.dist < me.dist - 3).slice(1), b = all.filter(t => t.active.type === 'R').slice(0, 3).concat(all.filter(t => t.active.type !== 'R')).slice(0, 3).sort((x, y) => y.active.dist - x.active.dist); sc.x.mv = b; b.forEach((t, i) => launch(t, 'move', 0.34, 16, 0.5 * i, true)); }
        const me2 = R.player.active;
        if (sc.x.mv && !sc.x.said && (!me2 || frontOf('move') > me2.dist - 1)) { sc.x.said = true; sc.x.news = nms(sc.x.mv) + ' have attacked together'; say('attack', sc.x.news); }
        if (sc.x.said) sc.txt = moveTxt(sc.x.mv, frontOf('move') - frontOf('bunch'));
      },
      on: a => { const L = a.nb.lead; return !!(L && L.team.pup && L.team.pup.grp === 'move' && a.nb.leadGap < 3.5 && a.draftRed > 0.08); },
      fail: (S, P, a) => SC.x.mv && a && tailOf('move') - a.dist > 45 ? 'They got away. Pull out and sprint as soon as they pass you.' : '',
      cards: [
        { at: 0, title: 'Watch the radar', point: 'radar', say: ['Three riders will attack together from behind you.'] },
        { before: 1, title: 'Attack!', point: 'news', news: true, say: ['Three strong riders have attacked together.', 'Follow them. Let them do the work.'] },
        { at: 1, title: 'Go with them', point: 'radar', say: ['They are passing you on the outside. Pull out and sprint into the last rider\'s draft.'] },
        { at: 2, title: 'Sit on', point: 'chips', say: ['You are with them. Stay at the back and do not take a turn.', 'This also helps you defend a lead. If you will not work, the others often give up.'] } ],
      tasks: [
        { t: 'Stay in line and watch for the attack', ok: (S, P, a) => { S.prog = 'watch the radar'; return !!SC.x.said; } },
        { t: 'As they pass, pull out (D) and sprint (Space) to get behind the last rider', ok: (S, P, a) => { if (!SC.x.said) { S.prog = 'stay in line'; return false; } return LESSONS[TUTI].on(a) && frontOf('move') - frontOf('bunch') > 5; } },
        { t: 'Stay at the back for 20 seconds without taking a turn', ok: (S, P, a, dt) => { const lead = a.dist > frontOf('move'), done = hold(S, LESSONS[TUTI].on(a), dt, 20); if (lead) S.prog = 'you are on the front: ease off · ' + S.prog; else if (!LESSONS[TUTI].on(a)) S.prog = 'get back in the draft · ' + S.prog; return done; } } ],
      fb: (S, P) => ['You got away without doing any work. Your red bar is at ' + pc(P.active ? P.active.effort : 0) + '.',
        'Top tip: if you lead on laps, follow any strong attack and refuse to work.'] },
    { id: 'counter', sect: 'tactics', short: 'Counter-attacking', title: 'Counter-attacking', mins: 'Under 1 minute', line: 'Attack when the others are tired.',
      text: ['A rider who has just taken a lap is often tired. So are the riders who chased. That is a good time to attack.'],
      sit: 'third in line', keys: 'D pull out · Space sprint · W / S effort', opts: { event: 'scratch', laps: 600 }, script: true, limit: 120,
      setup: sc => { sc.v.bunch = 15.6; sc.v.lap = 17.5; sc.seat = 2; },
      open: sc => { const t = strongest(1)[0]; sc.x.lapper = t; sc.x.lap0 = t.lapGain; t.pup.grp = 'lap'; t.pup.i = 1.25; putAt(t, t.active, tailOf('bunch') + SIM.LAP - 26); },
      scene: sc => {
        const t = sc.x.lapper;
        if (!sc.x.told && sc.t > 0.5) { sc.x.told = true; say('lap', nm(t) + ' has nearly taken a lap'); }
        if (!sc.x.home && t.lapGain > sc.x.lap0) { sc.x.home = R.time; sc.x.news = nm(t) + ' has taken a lap!'; t.pup.grp = 'bunch'; sc.v.bunch = 14.8; }
        sc.txt = !sc.x.home ? nm(t) + ' · ' + Math.max(0, Math.round(tailOf('bunch') + SIM.LAP - t.active.dist - SIM.BIKE_LEN)) + ' m from taking a lap' : R.time - sc.x.home < 10 ? 'COUNTER-ATTACK · ' + Math.ceil(10 - (R.time - sc.x.home)) + ' s' : '';
      },
      fail: (S, P, a) => !a ? '' : !SC.x.home && a.dist > frontOf('bunch') + 6 ? 'Too early. Wait until the rider reaches the back of the bunch.' : SC.x.home && S.k === 1 && R.time - SC.x.home > 10 ? 'Too late. Attack within 10 seconds of the lap being taken.' : '',
      cards: [
        { at: 0, title: 'Watch the map', point: 'map', say: ['The rider with the red ring is about to take a lap.', 'Stay in line until they reach the bunch.'] },
        { at: 1, title: 'Go now', point: 'top', news: true, say: ['They have taken the lap. You have about 10 seconds before the bunch settles.', 'The time left is shown at the top of the screen.'] },
        { at: 2, title: 'Get clear', point: 'top', say: ['Keep sprinting until you are 20 metres clear. Then nobody can use your draft.'] } ],
      tasks: [
        { t: 'Stay in line until the rider reaches the back of the bunch', ok: (S, P, a) => { S.prog = 'wait'; return !!SC.x.home; } },
        { t: 'Pull out (D) and sprint (Space) past the front of the bunch within 10 seconds', ok: (S, P, a) => { const d = a.dist - frontOf('bunch'); S.prog = Math.max(0, Math.ceil(10 - (R.time - SC.x.home))) + ' s left · ' + (d > 0 ? Math.round(d) + ' m clear' : Math.round(-d) + ' m behind the front') + spent(a); if (d >= 2) S.x.went = R.time - SC.x.home; return d >= 2; } },
        { t: 'Keep sprinting until you are 20 m clear', ok: (S, P, a) => { const d = a.dist - frontOf('bunch'); S.prog = Math.max(0, Math.round(d)) + ' m clear' + spent(a); return d >= 20; } } ],
      fb: S => ['You were past the front ' + (S.x.went || 0).toFixed(1) + ' seconds after the lap was taken.',
        'Top tip: try this when an attack is caught or a lap is taken.'] },
    { id: 'group', sect: 'tactics', short: 'Working together', title: 'Working together', mins: 'About 2 minutes', line: 'Share the work in a small group.',
      text: ['You are clear with two other riders. Work together to take a lap.'],
      sit: 'clear of the bunch, second of three', keys: 'W / S effort · D swing up · A drop back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 260,
      setup: sc => { sc.v.bunch = 15.7; sc.v.move = 16.3; sc.turn = 7; sc.tight.move = true; sc.order = 1; },
      open: sc => groupOpen(sc),
      scene: (sc, dt) => { rotate('move', dt); sc.v.bunch = tailOf('move') - frontOf('bunch') < 30 ? 13.6 : 15.7; sc.txt = clearTxt(sc.x.grp, tailOf('move') - frontOf('bunch')); },
      start: S => { S.x.rot = 0; S.x.st = 'wait'; S.x.on = 0; S.x.coh = 1; S.x.front = 0; },
      fail: (S, P, a) => !a ? '' : S.x.coh <= 0 ? 'The others stopped working because you did too little. Do a full turn each time you reach the front.' : tailOf('move') - a.dist > 30 ? 'You were dropped. Get in behind the last rider before a gap opens.' : '',
      cards: [
        { at: 0, title: 'Take turns', point: 'top', say: ['Each rider leads for a few seconds, then swings up the track and drops to the back.', 'When you reach the front, ride at 100% for 8 seconds. Then swing wide, ease off and rejoin at the back.'] },
        { at: 1, title: 'Do your share', point: 'radar', say: ['If you do too little, the others may stop working too.', 'Do another turn. Use the radar to see when the last rider has passed.'] },
        { at: 2, title: 'Do not do too much', say: ['Leave the front as soon as your 8 seconds are up.', 'One more turn.'] } ],
      tasks: [0, 1, 2].map(i => ({ t: ['First turn: lead for 8 seconds at 100%, swing wide (D), ease off (S), then rejoin at the back (A)', 'Second turn: the same again', 'Third turn: once more'][i], ok: (S, P, a, dt) => turnTrack(S, a, dt) })),
      fb: S => ['You did three full turns, with ' + Math.round(S.x.front || 0) + ' seconds on the front in all.', 'Top tip: keep turns short so the speed stays high.'] },
    { id: 'sit', sect: 'tactics', short: 'Sitting on', title: 'Sitting on', mins: 'About 2 minutes', line: 'Save energy while others do the work.',
      text: ['Let the others do the work. Do just enough to keep the group going.'],
      sit: 'clear of the bunch, last of three', keys: 'W / S effort · D swing up · A drop back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 300,
      setup: sc => { sc.v.bunch = 15.7; sc.v.move = 16.3; sc.turn = 6; sc.tight.move = true; sc.order = 2; sc.coh = 1; },
      open: sc => groupOpen(sc),
      scene: (sc, dt) => {
        const stall = sc.coh <= 0.45, g = pups('move'), top = frontOf('move'), led = HUM().some(P => P.active && inLane(P.active) && P.active.dist > top + 0.3 && P.active.dist < top + 25);
        if (stall !== !!sc.x.stall) { sc.x.stall = stall; sc.x.news = stall ? 'The group has stopped working' : 'The group is working again'; say(stall ? 'chase' : 'lap', sc.x.news); }
        // stalled: the two sit up where they are, on the black line, the second a little slower so a gap opens. They never move across a player, and they
        // ease further while a player is beside or just ahead of them and not yet down on the line, so there is always room to drop in at the front
        const near = HUM().some(P => P.active && !inLane(P.active) && P.active.dist > top - 3 && P.active.dist < top + 8);
        g.forEach((t, i) => { const u = t.pup; if (stall && !led) { if (u.mode !== 'loose') { u.mode = 'loose'; u.lane = LANE0; } u.slow = 0.4 * i + (near ? 1.2 : 0); } else if (u.mode === 'loose') { u.mode = 'line'; u.pull = 0; } });
        sc.v.bunch = tailOf('move') - frontOf('bunch') < 30 ? 13.6 : 15.7;      // the bunch is scenery here: it never catches the group
        rotate('move', dt);
        sc.txt = clearTxt(sc.x.grp, tailOf('move') - frontOf('bunch'));
      },
      start: S => { S.x.on = 0; S.x.work = 0; S.x.paid = false; S.x.missed = 0; S.x.full = 0; S.x.front = 0; },
      fail: (S, P, a) => !a ? '' : SC.coh <= 0 ? 'You skipped too many turns and the group gave up. When it slows down, do a full turn.' : tailOf('move') - a.dist > 30 ? 'You were dropped. Get in behind the last rider before a gap opens.' : '',
      cards: [
        { at: 0, title: 'Skip your turns', point: 'radar', say: ['When you reach the front, swing off straight away and go to the back.', 'Each turn you skip makes the others less willing to work. Watch the teamwork figure in the task list.'] },
        { at: 1, title: 'The group has stopped working', point: 'news', news: true, say: ['You have skipped too many turns. The others have slowed down.', 'Pass them, drop in at the front and do a full turn.'] },
        { at: 2, title: 'Skip one more', say: ['The group is moving again. Swing off, then skip your next turn.'] } ],
      tasks: [
        { t: 'Skip two turns: when you reach the front, swing up (D) and drop to the back', ok: (S, P, a, dt) => { const f = sitTrack(S, a, dt); S.prog = 'turns skipped ' + Math.min(2, S.x.missed) + ' of 2 · teamwork ' + pc(Math.max(0, SC.coh)) + (f ? ' · you are on the front: swing off now' : ''); return S.x.missed >= 2; }, then: S => { S.x.full = 0; } },
        { t: 'Pass the others, drop in at the front (A) and lead for 6 seconds at 100%', ok: (S, P, a, dt) => { const f = sitTrack(S, a, dt); S.prog = f ? 'on the front ' + Math.min(6, Math.floor(S.x.work)) + ' of 6 s' + (a.throttle < 0.95 ? ' · lift to 100%' : '') : (a.dist > frontOf('move') + 2.2 ? 'drop down to the black line (A)' : 'ride past them, then drop in at the front'); return S.x.full >= 1; }, then: S => { S.x.m0 = S.x.missed; } },
        { t: 'Swing off (D), then skip one more turn and sit at the back', ok: (S, P, a, dt) => { const f = sitTrack(S, a, dt); S.prog = (S.x.missed > S.x.m0 ? 'get in behind the last rider' : f && S.x.paid ? 'turn done: swing up (D) and drop back' : f ? 'swing off now' : 'stay in the draft') + ' · teamwork ' + pc(Math.max(0, SC.coh)); return S.x.missed > S.x.m0 && !f && a.draftRed > 0.08; } } ],
      fb: (S, P) => ['You spent ' + Math.round(S.x.front || 0) + ' seconds on the front; the other two did ' + Math.round(SC.x.pupFront || 0) + ' between them. Your tank is at ' + Math.round(P.active ? P.active.reserve : 0) + '%.',
        'Top tip: take a turn before the others give up.'] }
  ];
  // A lesson is written as its tasks (the tests, in order) and its cards (what the player reads before each: 'at' a task, or 'before' a task for a
  // card that is only to read). Put together here into steps. A lesson written straight out as steps is left as it is
  for (const L of LESSONS) {
    if (L.steps) { L.tasks = L.steps.filter(x => x.task).map(x => x.task); continue; }
    if (!L.cards) continue;
    L.steps = [];
    L.tasks.forEach((T, i) => {
      for (const c of L.cards) if (c.before === i) L.steps.push(c);
      const c = L.cards.find(x => x.at === i) || { title: 'Next', say: [] };
      L.steps.push(Object.assign({}, c, { task: T }));
    });
  }
  let TUTI = -1, TS = null, TUTS = null;
  const newTS = () => ({ si: 0, shown: -1, gone: -1, pending: null, k: 0, acc: 0, started: false, over: null, note: '', msg: '', prog: '', fb: [], blown: 0, wasBlown: false, x: {} });
  function tutEnd(S, L, P, how, why) { S.over = how; S.note = why || ''; S.prog = ''; try { S.fb = L.fb && !(how === 'fail' && L.script) ? L.fb(S, P).filter(x => how !== 'fail' || /^Top tip/.test(x)) : []; } catch (e) { S.fb = []; } }      // a scripted lesson's closing lines are about having done it: the reason it failed says enough
  function tutTrack(dt) {
    if (TUTI < 0 || !TS || TS.over || R.time < 0) return;
    const L = LESSONS[TUTI], P = R.player, a = P.active, S = TS;
    if (!S.started) { S.started = true; if (L.start) L.start(S, P, a); }
    // a lesson in steps (one player): before each step the race stands still with that step's card; a step with a task is then played to its checkpoint
    if (L.steps && !GV && S.si < L.steps.length && S.shown < S.si) { S.shown = S.si; S.hold = cardOf(L, S.si); if (S.pending) { S.hold.then = S.pending; S.pending = null; } return; }
    // two players: no cards, so whatever a card would have set going on being left is set going as its task comes up
    if (L.steps && GV && a) { const upto = S.k < L.tasks.length ? L.steps.findIndex(x => x.task === L.tasks[S.k]) : L.steps.length - 1; for (let j = S.gone + 1; j <= upto; j++) if (L.steps[j].go) L.steps[j].go(S, P, a); S.gone = Math.max(S.gone, upto); }
    if (a && a.blown && !S.wasBlown) S.blown++; S.wasBlown = !!(a && a.blown);
    const why = L.fail ? L.fail(S, P, a) : '';
    if (why) { tutEnd(S, L, P, 'fail', why); return; }
    if (R.finished && S.k >= L.tasks.length - 1) { S.k = L.tasks.length; tutEnd(S, L, P, 'done'); return; }      // a lesson that ends at the line
    if (a && S.k < L.tasks.length) { const T = L.tasks[S.k]; S.prog = ''; if (T.ok(S, P, a, dt)) { S.k++; S.acc = 0; S.prog = ''; if (L.steps) { S.si = L.steps.findIndex(x => x.task === T) + 1; S.msg = ''; } if (T.late && L.steps && !GV) S.pending = T.then; else if (T.pause && !GV) S.hold = { title: T.pause.title, text: T.pause.text, foot: T.pause.foot || '', then: T.then || null }; else if (T.then) T.then(S, P, a); } }
    if (S.k >= L.tasks.length) tutEnd(S, L, P, 'done');
    else if (R.finished) tutEnd(S, L, P, 'fail', 'The race ended before the tasks were done.');
    else if (R.time > (L.limit || 300)) tutEnd(S, L, P, 'fail', 'Time is up.');
  }
  // a pause in the middle of a lesson (one player only): the race stands still with its lines on the screen until the player carries on; what happens next (a cut to a later moment, say) happens then
  // a step's card: which step, its lines, what to point at on the screen, and the task that follows (if it has one)
  function cardOf(L, i) { const st = L.steps[i]; return { step: [i + 1, L.steps.length], title: st.title, text: st.say, point: st.point || '', task: st.task ? st.task.t : '', news: st.news && SC ? SC.x.news || '' : '', foot: '', then: null }; }
  // carry on from a pause. A step with a task starts playing; a step that was only to read goes straight to the next card. Says whether a card is still up
  function tutGo() {
    if (!TS || !TS.hold) return false;
    const h = TS.hold, P = R.player, L = LESSONS[TUTI]; TS.hold = null;
    if (h.then && P.active) h.then(TS, P, P.active);
    if (L.steps && h.step) {
      const st = L.steps[TS.si];
      if (st && st.go && P.active) st.go(TS, P, P.active);
      if (st && !st.task) { TS.si++; if (TS.si < L.steps.length) { TS.shown = TS.si; TS.hold = cardOf(L, TS.si); } }
    }
    return !!TS.hold;
  }
  const sectOf = L => L.sect || 'basics', sectList = L => LESSONS.filter(x => sectOf(x) === sectOf(L));
  const tutList = () => LESSONS.map((L, i) => ({ i, no: sectList(L).indexOf(L) + 1, sect: sectOf(L), title: L.short, line: L.line, mins: L.mins }));
  const TACTICS = ['Learn five ways to win a race.'];
  function tutWords() {
    const L = LESSONS[TUTI], S = TS, other = TUTS && GV ? (S === TUTS.h ? TUTS.g : TUTS.h) : null, a = R.player.active;
    let box = null; try { if (L.box && a && !S.over && R.time >= 0) box = L.box(S, R.player, a); } catch (e) { box = null; }
    return { i: TUTI, n: sectList(L).length, no: sectList(L).indexOf(L) + 1, sect: sectOf(L), stepped: !!L.steps, box, hold: S.hold ? { title: S.hold.title, text: S.hold.text, foot: S.hold.foot || '', step: S.hold.step || null, point: S.hold.point || '', task: S.hold.task || '', news: S.hold.news || '', tasks: S.hold.step ? [] : L.tasks.slice(S.k).map(t => t.t) } : null, title: L.title, tasks: L.tasks.map(t => t.t), k: S.k, prog: S.prog, msg: S.msg, note: S.note, over: S.over, fb: S.fb, rival: other ? (other.over || 'riding') : null, next: TUTI + 1 < LESSONS.length ? LESSONS[TUTI + 1].title : null };
  }
  // on trial in this version: the two-part sprint (the engine's opts.jump). Add ?sprint=old to the link to ride the sprint as it was, to compare
  const OLD_SPRINT = typeof location !== 'undefined' && /[?&]sprint=old\b/.test(location.search || '');
  // on trial in this version (16 Dec): the player in the rotation of a move and of a chase, from the start of the move (the engine's opts.rota and opts.rotaIn).
  // Add ?rota=off to the link to ride without it, to compare. Not in the tutorial lessons, which keep their own scripted riders and the racing they were written for
  const NO_ROTA = typeof location !== 'undefined' && /[?&]rota=off\b/.test(location.search || '');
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
    if (o.rota === undefined) o.rota = !NO_ROTA && lesson < 0 && !o.autopilot; if (o.rota && o.rotaIn === undefined) o.rotaIn = true;      // the player in the rotation, from the start, unless the link says rota=off
    // a race from the Six-Day Manager (its app opens this page in a frame, see manager/app/race.js): its own options go in, and its riders are written over the field before anything is read from it
    const mgr = !!o.mgr && !!root.MGR; delete o.mgr; if (mgr) root.MGR.opts(o);
    R = SIM.createRace(o); if (mgr) root.MGR.dress(R); acc = 0; evSeen = 0; sling = call = false; RES = null; rode = -1; sixDone = null;
    const inProg = !!SIX && !o.autopilot; if (inProg) saveGame(); CUE = { items: [], lastT: -1e9, prev: { q: null }, broken: false };
    GV = null; TUTI = lesson; TS = lesson >= 0 ? newTS() : null; TUTS = null; PUPS = null; SC = null;
    if (lesson >= 0 && LESSONS[lesson].alone) for (const t of R.teams) if (!t.isPlayer) { t.out = true; t.active = null; for (const r of t.riders) r.role = 'off'; }      // an empty track, as the engine's own practice has
    if (lesson >= 0 && LESSONS[lesson].script) pupInit(LESSONS[lesson]);
    if (lesson >= 0 && LESSONS[lesson].place) LESSONS[lesson].place();      // where the lesson puts you, before the countdown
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
      h2h: !!R.rival, jump: !!R.opts.jump, mgr: !!root.MGR,
      tut: TUTI >= 0 ? { i: TUTI, n: sectList(LESSONS[TUTI]).length, no: sectList(LESSONS[TUTI]).indexOf(LESSONS[TUTI]) + 1, sect: sectOf(LESSONS[TUTI]), quiet: !!LESSONS[TUTI].script, title: LESSONS[TUTI].title, text: LESSONS[TUTI].text, keys: LESSONS[TUTI].keys, sit: LESSONS[TUTI].sit || '', steps: LESSONS[TUTI].steps ? LESSONS[TUTI].steps.length : 0, tasks: LESSONS[TUTI].steps ? [] : LESSONS[TUTI].tasks.map(t => t.t) } : null,
      teams: R.teams.map(t => ({ num: t.num, name: t.name, color: t.color, isPlayer: t === R.player, riders: t.riders.map(r => ({ id: r.id, name: r.name, type: r.type })) }))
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
    if (TS && TS.hold) acc = 0;      // a lesson's pause: nothing moves until the player carries on
    while (acc >= DT && !R.finished && !(TS && TS.hold)) {
      let input = R.opts.autopilot ? {} : { steer: steer, throttleDelta: thr * 0.5 * DT, sprint: !!sprint };
      if (root.SD.testRider && !GV && !R.opts.autopilot) input = root.SD.testRider() || input;      // a test door: a test rider in place of the keys, so a browser test rides every step and not only its own
      if (first) { if (sling) input.slingPress = true; if (call) input.callToggle = true; sling = call = false; }
      if (GV) {      // head to head: each team gets its own player's controls (the app's tickInput)
        const rm = NET.remote, there = clock() - NET.peerAt < QUIET / 2, ri = there ? { steer: rm.st, throttleDelta: rm.thr * 0.5 * DT, sprint: !!rm.sp } : { steer: 0, throttleDelta: 0, sprint: false };      // nothing heard for half a second: their rider holds its line and effort, not their last key
        if (first) { if (NET.pendSling !== null) { ri.slingPress = true; if (NET.pendSling >= 0) ri.slingT = NET.pendSling; } if (NET.pendCall) ri.callToggle = true; NET.pendSling = null; NET.pendCall = false; }
        input = { byTeam: { [R.player.num]: input, [R.rival.num]: ri } };
      }
      first = false;
      simStep(input); acc -= DT; cueTrack(); tutTrack(DT); if (R.player.active) rode = R.player.active.id;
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
    if (t.pup) return pupStatus(t);
    if (ai.home) return 'taking a lap';
    if (ai.mode === 'move') return R.gEsc && R.gEsc.all.length > 1 ? ({ full: 'working', tempo: 'helping', passenger: 'sitting on' }[ai.commitNow] || 'in the move') : 'away alone';
    if (ai.mode === 'attack') return 'attacking';
    if (ai.mode === 'follow') return 'joining move';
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
    if (inMove.length) { const mine = inMove.includes(R.player); txt = (mine ? 'YOU ARE CLEAR' + (inMove.length > 1 ? ' with ' + inMove.filter(t => t !== R.player).map(t => t.num).join(', ') : '') : 'TEAM' + (inMove.length > 1 ? 'S ' : ' ') + inMove.map(t => t.num).join(', ') + ' CLEAR') + ' · +' + Math.round(R.escapeLead) + ' m · ' + (ch ? ch + ' chasing' : 'no chase'); col = '#f59e0b'; }
    else if (home.length) { txt = (home[0] === R.player ? 'YOU ARE TAKING A LAP' : 'TEAM ' + home[0].num + ' TAKING A LAP') + ' · ' + Math.max(0, Math.round((R.mainTail || 0) + LAP - home[0].active.dist)) + ' m to go'; col = '#22c55e'; }
    else if (R.counter && R.time < R.counter.until) { txt = 'COUNTER-ATTACK · ' + Math.ceil(R.counter.until - R.time) + ' s'; col = '#f59e0b'; }
    // the event, the lap and the time are at the top left already, so this is only where you are on the track
    const at = road.indexOf(R.player) + 1, inIt = R.elim ? R.teams.filter(q => !q.out).length : road.length;
    const pos = R.tt ? EVNAME(R.event).toUpperCase() : R.elim && R.player.elimOut ? 'YOU ARE OUT · ' + inIt + ' LEFT' : (at ? ordinal(at).toUpperCase() + ' OF ' + inIt + ' ON THE TRACK' : 'OFF THE TRACK') + (R.timed ? ' · ' + R.endLaps + ' LAPS AFTER THE CLOCK' : '');
    if (TUTI >= 0) {      // a lesson: no lap count that means nothing, and in a scripted scene the scene's own line
      const L = LESSONS[TUTI];
      if (PUPS) { txt = SC.txt || ''; col = '#f59e0b'; }
      return { pos: (sectOf(L) === 'tactics' ? 'TACTICS' : 'TUTORIAL') + ' · ' + L.short.toUpperCase() + ' · ' + fmtT(R.time), txt, col };
    }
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
      title: R.over === 'crash' ? (R.rival && !R.player.out ? 'Race over: your rival crashed out' : 'Race over: you crashed out') : 'Race results', event: EVNAME(ev.event) + (ev.night ? ', ' + evWhere(ev) : ''), timeCol: res[0].time !== undefined, bare: !!R.elim,
      mine: 'You finished ' + ord(mine.pos) + ' of ' + res.length + (mine.laps ? ' · ' + (mine.laps > 0 ? '+' : '') + mine.laps + ' lap' + (Math.abs(mine.laps) > 1 ? 's' : '') : '') + ' · ' + mine.placing + ' overall points',
      rows: res.map(x => { const tm = R.teams.find(q => q.num === x.num); return { pos: x.pos, num: x.num, color: tm.color, me: tm === me,
        name: x.name + (tm.out && !R.tt && !R.elim ? ' (out)' : ''),
        a: x.time !== undefined ? (x.time >= 99 ? 'no time' : x.time.toFixed(3) + ' s') : (x.laps > 0 ? '+' : '') + x.laps, b: x.time !== undefined ? '' : String(x.pts),
        c: (x.placing ? '+' + x.placing : '–') + (x.lapsToOverall ? ' · ' + (x.lapsToOverall > 0 ? '+' : '') + x.lapsToOverall + ' lap' : '') }; }),
      riders: me.riders.map(r => ({ name: r.name + ' (' + r.type + ')', start: r.startReserve.toFixed(0) + '%', end: r.role === 'off' && !(r.dist > 0) ? 'did not ride' : r.reserve.toFixed(0) + '%' })),
      note: (R.tt ? (R.tt.release ? 'Release: ' + R.tt.release.quality + ' at ' + (R.tt.release.v * 3.6).toFixed(0) + ' km/h · ' : '') : R.solo ? '' : 'Slings: ' + (s.perfect || 0) + ' perfect, ' + (s.good || 0) + ' good, ' + (s.fumble || 0) + ' fumbled, ' + (s.missed || 0) + ' missed · ') + 'Race time ' + fmtT(R.time),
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
      const hint = T.t0 !== null ? 'RELEASE NOW' : q ? 'PRESS X ON THE LINE' : !fol ? '' : fol.blown ? 'PARTNER BLOWN · ease off' : gap > 3 ? 'PARTNER ' + Math.round(gap) + ' m BEHIND · ease off' : fol.effort > 0.35 ? 'partner red bar ' + Math.round(fol.effort * 100) + '% · speed up gently' : 'partner red bar ' + Math.round(fol.effort * 100) + '%';
      x = { head: 'WIND-UP · lap ' + (T.windLap || 1) + ' of ' + T.wind, big: toLine > LAP ? (toLine / LAP).toFixed(1) + ' LAPS' : Math.round(toLine) + ' m', col: '#e6e9ee', hint, hcol: q ? '#22c55e' : bad ? '#ef4444' : '#f59e0b' };
    }
    else if (T.phase === 'runin') x = { head: 'RELEASED · ' + (T.release ? T.release.quality.toUpperCase() + ' at ' + (T.release.v * 3.6).toFixed(0) + ' km/h' : ''), big: 'GO', col: '#22c55e', hint: 'the clock starts on the line', hcol: '#f59e0b' };
    else if (T.phase === 'timed') x = { head: 'ON THE CLOCK · lap ' + Math.min(T.laps, T.n + 1) + ' of ' + T.laps, big: (R.time - T.t0).toFixed(2) + ' s', col: '#22c55e', hint: 'stay on the black line', hcol: '#f59e0b' };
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
  // race updates: the engine writes them, and their wording is tidied here on the way to the screen (which teams they name is read from the engine's own words)
  const TIDY = [[/ — the lap is back in play$/, ''], [/ carries on after the sprint and is trying to take a lap!$/, ' is trying to take a lap'], [/ (are clear together) and going for a lap$/, ' $1'], [/^Two left: they sprint for it in two laps$/, 'Two left. Sprint in two laps'],
    [/^Time is up — /, ''], [/trying to take a lap!?$/, 'trying to take a lap'], [/nearly taken (the|a) lap$/, 'nearly taken a lap'], [/taken a lap!?$/, 'taken a lap'], [/ to the riders out front$| after the riders out front$/, ' after the leaders'], [/ got across to the move$/, ' joined the move'],
    [/^The chase has given up on (.*)$/, 'The bunch has stopped chasing $1'], [/ given up the lap attempt$/, ' stopped attacking'], [/^A counter-attack by (.*) has launched$/, 'Counter-attack by $1'], [/ — /g, ', ']];
  const tidy = t => { let x = String(t); for (const r of TIDY) x = x.replace(r[0], r[1]); return x; };
  function slowObj() {
    const st = SIM.standings(R), n0 = Math.max(0, R.events.length - 6), ev = R.events.slice(n0).map((e, i) => ({ i: n0 + i, rev: e.rev || 0, t: e.t, kind: e.kind, text: tidy(e.text), teams: evTeams(e.text) }));
    const lq = R.lastQte ? { quality: R.lastQte.quality, time: R.lastQte.time } : null;
    // who is where: the order on the road, then the teams not riding (the app's ON THE ROAD list)
    const road = SIM.roadOrder(R), alone = TUTI >= 0 && !!LESSONS[TUTI].alone, all = road.concat(R.teams.filter(t => !road.includes(t))).filter(t => !alone || t.isPlayer);      // a lesson on an empty track: no list of teams that are not there
    const final = !R.timed && R.nextSprintLap === R.laps, ja = R.player.active;
    return {
      time: R.time, timed: !!R.timed, clock: R.clock || 0, finished: !!R.finished, over: R.over || null, lapsDone: R.lapsDone, laps: R.laps, nextSprint: R.nextSprintLap,
      events: ev, lastQte: lq, combo: { items: CUE.items.map(i => ({ k: i.k, v: i.v, col: i.col, at: i.at })), lastT: CUE.lastT, broken: CUE.broken },
      spr: R.sprint ? 'SPRINT LAP ' + R.sprint.lap : final ? ((SIM.EVENTS[R.event] || {}).noSprints ? 'FINISH' : 'FINAL SPRINT · double points') : nextLabel(),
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
    return JSON.stringify({ events: ev, S: SIM.PLAYER_TEAM.S.name, R: SIM.PLAYER_TEAM.R.name, lessons: tutList(), tactics: TACTICS });
  }
  // a test door: one engine step with the given input, with everything the bridge tracks after a step (the call-outs, the lesson's tasks)
  function step(input) { if (!R || R.finished || (TS && TS.hold)) return; simStep(input || {}); cueTrack(); tutTrack(DT); if (GV) asGuest(() => { cueTrack(); tutTrack(DT); }); }
  root.SD = { testRider: null, step, tutGo, create, tick, slow, press, menu, prog, progLoad, progQuit, net, netCmd, netStat, get R() { return R; }, get NET() { return NET; }, get G() { return G; } };
})(typeof window !== 'undefined' ? window : globalThis);
