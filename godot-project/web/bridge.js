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
  const moveTxt = (ts, lead) => 'MOVE: team' + (ts.length > 1 ? 's ' : ' ') + ts.map(t => t.num).join(', ') + ' · +' + Math.max(0, Math.round(lead)) + ' m · no chase';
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
  const pupStatus = t => { const u = t.pup; return u.mode === 'go' && u.t >= u.wait ? 'attacking' : u.mode === 'drop' ? 'swinging off' : u.mode === 'loose' ? 'not working' : t.active.blown ? 'blown' : u.grp === 'bunch' ? 'in the bunch' : u.grp === 'lap' ? 'taking a lap' : u.grp === 'move' ? (SC.line[0] === t.active ? 'move·front' : 'in the move') : 'away'; };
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
      else S.prog = k > 0 ? 'stay on the wheel: ' + k + ' ahead of you' : 'get back into the line';
    }
    if (x.st === 'turn') {
      if (front) {
        if (a.throttle >= 0.95) x.on += dt;
        S.prog = 'on the front ' + Math.min(8, Math.floor(x.on)) + ' of 8 s' + (a.throttle < 0.95 ? ' · lift to 100%' : a.throttle > 1.1 ? ' · no need to go over 100%' : '');
        if (x.on >= 8) x.st = 'off';
      } else { x.st = 'wait'; x.coh -= 0.34; S.msg = 'You left the front before your turn was done. Stay there for the full 8 seconds.'; }
    }
    if (x.st === 'off') {
      if (front) S.prog = 'turn done: swing up (D) and ease off';
      else if (k > 0 && a.draftRed > 0.08) { x.st = 'wait'; x.rot++; x.coh = Math.min(1, x.coh + 0.2); S.msg = ''; return true; }
      else S.prog = k < 0 ? 'let them through, then drop down (A) onto the last wheel' : 'close up to the wheel';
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
    { id: 'controls', short: 'Riding the bike', title: 'Riding the bike', mins: 'about 1 minute', line: 'Effort, your line on the track, and the sprint.',
      text: ['You ride one rider at a time. This lesson covers the three things you control: your effort, your line on the track, and the sprint.'],
      sit: 'alone on an empty track', keys: 'W / S effort · A / D down / up the track · Space sprint · C camera', opts: { event: 'points', laps: 600 }, alone: true,
      cards: [
        { at: 0, title: 'Effort', point: 'effort', say: ['W raises your effort and S lowers it. Effort is how hard your rider pushes, shown on the blue bar as a percentage. 100% is the hardest pace you can hold for a long time.', 'It works like a throttle, not a speedometer: you set the effort, and the speed follows a moment later.'] },
        { at: 1, title: 'Easing off', point: 'speed', say: ['Now the other way. Lower the effort and watch the big speed number: it drops a moment after the bar does.'] },
        { at: 2, title: 'Up the banking', say: ['A and D steer. D takes you up the banking.', 'It is further round up there. For the same effort you lose ground on anyone riding below you.'] },
        { at: 3, title: 'The black line', say: ['A takes you back down. The black line at the bottom is the shortest way round the track, so it is the quickest place to ride.', 'Stay on it unless you have a reason to be higher: passing, or letting someone through.'] },
        { at: 4, title: 'The sprint', point: 'red', say: ['Space (or Shift) is the sprint: everything you have, for as long as you hold it. It fills the red bar quickly.', 'You will use it to win sprints, to attack, and to close gaps.'] } ],
      tasks: [
        { t: 'Hold W until your effort reads 100%', ok: (S, P, a) => a.throttle >= 1.0 },
        { t: 'Hold S to ease back to 70% or less, and watch your speed follow', ok: (S, P, a) => { S.prog = 'effort ' + pc(a.throttle) + ' · ' + Math.round(a.v * 3.6) + ' km/h'; return a.throttle <= 0.7; } },
        { t: 'Hold D to ride up into the top half of the track', ok: (S, P, a) => a.h >= 0.55 },
        { t: 'Hold A to drop back down to the black line', ok: (S, P, a) => a.h <= 0.13 },
        { t: 'Hold Space and sprint for 3 seconds', ok: (S, P, a, dt) => hold(S, a.sprint && !a.blown, dt, 3) } ],
      fb: () => ['Effort, line and sprint: that is all the control you have, and all you need.', 'Top tip: in a race you will mostly sit near 100% on the black line, and move up the track only to pass or to let someone through.'] },
    // ---- a lesson in steps: each step stops the race with a card that points at one thing on the screen; a step with a task is then played ----
    { id: 'read', short: 'Reading the race', title: 'Reading the race', mins: 'about 3 minutes', line: 'Where to look on the screen, one piece at a time.',
      text: ['Everything you need to race is on the screen, if you know where to look.',
        'This lesson goes round it one piece at a time. Each step stops the race, points at one thing, and then lets you try it.'],
      sit: 'in the line, fifth wheel', keys: 'W / S effort · D pull out · A back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 900,
      setup: sc => { sc.v.bunch = 15.0; sc.v.away = 15.6; sc.seat = 4; },
      scene: sc => {
        if (sc.x.goAtt && !sc.x.att) { const me = R.player.active, b = pups('bunch').filter(t => !me || t.active.dist < me.dist - 3), t = b.slice(2).find(x => x.active.type === 'R') || b[b.length - 1]; if (t) { sc.x.att = t; launch(t, 'away', 0.32, 18, 0); sc.x.news = nm(t) + ' has attacked'; say('attack', sc.x.news); } }
        if (sc.x.att) { const lead = sc.x.att.active.dist - frontOf('bunch'); sc.v.away = lead > 30 ? 15.0 : 15.6; sc.txt = moveTxt([sc.x.att], lead); }
      },
      steps: [
        { title: 'Effort and speed', point: 'effort', say: ['The blue bar is your effort, the one you set with W and S. The figure above it is the percentage, and the big number underneath is your speed.', 'Next to it are the red bar and the green tank. We will come to those.'] },
        { title: 'The draft', point: 'chips', say: ['You are sitting behind another rider, in their draft. The green chip shows how much of your effort it saves: you go just as fast for less work.', 'Pull out from behind a rider and the chip changes to IN THE WIND. Everything costs more out there.'],
          task: { t: 'Stay on the wheel in front for 5 seconds and watch the DRAFT chip', ok: (S, P, a, dt) => hold(S, a.draftRed > 0.08, dt, 5) }, },
        { title: 'The radar', point: 'radar', say: ['The radar is a close-up from above: you in the middle, and the riders right around you. Use it to see who is beside or behind you without looking round.', 'A rider is about to come past you on the outside. Watch them arrive on the radar before you see them on the track.'],
          go: () => { SC.x.goAtt = true; },
          task: { t: 'Hold your place in the line and watch the radar as a rider comes past', ok: (S, P, a) => { const t = SC.x.att; S.prog = !t ? '' : t.active.dist < a.dist ? 'coming up behind you' : 'going past'; return !!t && t.active.dist > a.dist + 12; } } },
        { title: 'Race updates', point: 'news', news: true, say: ['That was an attack, and the race told you so. Updates like this one appear here, at the top of the screen: attacks, laps taken, crashes, sprints.', 'When one appears, the next question is always the same: who is it, and where are they?'] },
        { title: 'The map', point: 'map', say: ['The map is the whole track from above. You are the white dot. When an update appears, the riders it is about pulse on the map, so you can see where they are.', 'A rider with a red ring is more than half-way to taking a lap on the bunch.'] },
        { title: 'The rider table', point: 'table', say: ['Every team, listed in order on the road: the top row is the rider furthest ahead, and your row is marked YOU. NO. is the number on the rider\'s back, which is the quickest way to tell who is who.', 'RACE is the standing in the race, not the order on the road. A rider can be at the front of the bunch and last in the race. STATUS is what they are doing right now.'] },
        { title: 'The red bar', point: 'red', say: ['The red bar is your short-term power. It fills when you ride over 100% or sprint, and drains when you ease off. Fill it completely and you are blown.', 'The next lesson is about using it.'] },
        { title: 'The tank', point: 'tank', say: ['The green bar is your tank: all the energy you have for the night. It only goes down, and hard riding drains it faster.', 'Riding in the draft is how you save it.'] },
        { title: 'Back into the line', point: 'radar', say: ['Last one: leaving the line and getting back in. Pull out and the chip changes to IN THE WIND. Ease off and the line comes past you.', 'The radar shows when the last rider has gone by and the space behind them is clear. Do not wait too long: once they are past you need your effort back up, or the line rides away.'],
          go: () => { SC.v.bunch = 15.6; },
          task: { t: 'Pull out (D) and ease to 60% (S). Let the line pass, then lift to 100% (W) and drop down (A) onto the last wheel', ok: (S, P, a, dt) => { const behind = pups('bunch').filter(t => t.active.dist < a.dist + 1).length; S.prog = behind > 2 ? behind + ' still to come past' + (a.throttle > 0.7 ? ' · ease to 60% (S)' : '') : behind ? behind + ' to come: get ready to lift to 100% (W)' : a.draftRed > 0.08 ? 'on the wheel' : 'drop down onto the last wheel (A)' + (a.throttle < 0.95 ? ' · effort to 100% (W)' : ''); return hold(S, !behind && a.draftRed > 0.08, dt, 1.5); } } } ],
      fail: (S, P, a) => a && tailOf('bunch') - a.dist > 40 ? 'You lost the bunch. Keep your effort near 100% when you are out in the wind, and get back onto a wheel.' : '',
      fb: () => ['You have been round the whole screen, and you are back in the draft.', 'Top tip: glance, do not stare. Effort and the red bar every few seconds; the map and the rider table whenever an update appears.'] },
    { id: 'energy', short: 'Energy', title: 'Energy: spending it and getting it back', mins: 'about 1 minute', line: 'Go into the red on purpose, then recover before you blow.',
      text: ['You have seen where the red bar and the tank are. This lesson is about using them: going into the red on purpose, and getting back out before you blow.'],
      sit: 'in the bunch', keys: 'W / S effort · A / D steer · Space sprint', opts: { event: 'points', laps: 150 },
      cards: [
        { at: 0, title: 'Into the red', point: 'red', say: ['Riding over 100% fills the red bar slowly. Sprinting fills it fast.', 'Pull out of the line first, so you are in the wind, then hold the sprint.'] },
        { at: 1, title: 'Getting out of it', point: 'chips', say: ['If the red bar fills completely you are blown, and your power is cut until it has drained half-way.', 'It drains fastest when you are riding easily, and the easiest place to ride is in the draft. Ease off and get back behind a rider.'] } ],
      tasks: [
        { t: 'Pull out of the line (D) and hold Space until the red bar passes 80%', ok: (S, P, a) => { S.prog = 'red bar ' + Math.round(a.effort * 100) + '%' + spent(a); return a.effort >= 0.8; } },
        { t: 'Ease off (S) and get back behind a rider until the red bar is under 40%', ok: (S, P, a) => { S.prog = a.blown ? 'BLOWN · red bar ' + Math.round(a.effort * 100) + '%' : 'red bar ' + Math.round(a.effort * 100) + '%'; return a.effort < 0.4; } } ],
      fb: (S, P) => [S.blown ? 'You blew up ' + (S.blown > 1 ? S.blown + ' times' : 'once') + ': the bar filled completely. Ease off a little earlier and you keep your speed.' : 'You came out of the red without blowing.',
        'Your tank is at ' + Math.round(P.active ? P.active.reserve : 0) + '%. That effort is gone for the rest of the race.', 'Top tip: go into the red for a reason (a sprint, an attack, closing a gap), then get straight back into the draft.'] },
    { id: 'boost', short: 'Slingshots and drops', title: 'Slingshots and track drops', mins: 'about 2 minutes', line: 'Two bursts of speed you do not pay full price for, and how to chain them.',
      text: ['There are two ways to get a burst of speed without paying for all of it: the slingshot, off the rider in front, and the track drop, off the banking.', 'This lesson does each one, then puts them together.'],
      sit: 'in the line, fifth wheel', keys: 'W / S effort · D up the track · A down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 500,
      setup: sc => { sc.v.bunch = 15.0; sc.seat = 4; },
      fail: (S, P, a) => a && tailOf('bunch') - a.dist > 50 ? 'You lost the bunch. Keep your effort near 100% and stay with the line between tries.' : '',
      steps: [
        { title: 'The slingshot', point: 'chips', say: ['Sit close behind a rider with effort to spare, and a slingshot winds up. Blue arrows light up on the track beside the rider ahead, one by one, and a chip here fills.', 'When it is ready the arrows pulse, the edge of the screen glows blue, and the chip reads SLINGSHOT READY.'] },
        { title: 'Wind it up', point: 'chips', say: ['Stay close on the wheel and keep your effort at 100%. The slingshot only winds up while you are pushing harder than the rider in front of you needs to.'],
          task: { t: 'Sit close on the wheel at 100% until the slingshot is fully wound', ok: (S, P, a) => { S.prog = 'slingshot ' + pc(a.charge || 0) + (a.nb.lead && a.nb.leadGap < 3 ? (a.throttle < 0.95 ? ' · effort to 100% (W)' : '') : ' · get close behind a wheel'); return (a.charge || 0) >= 0.97; }, then: (S, P, a) => { S.x.ss = a.slingshots; } } },
        { title: 'Fire it', say: ['Now pull out to the side. As you come off the wheel the slingshot fires: you keep the draft for a few seconds, with a kick of speed on top.', 'After that it needs a few seconds before it will wind up again.'],
          task: { t: 'Pull out to the side (D): the slingshot fires as you come off the wheel', ok: (S, P, a) => { S.prog = a.slingshots > S.x.ss ? '' : (a.charge || 0) < 0.15 ? 'it has unwound: sit on a wheel again until it is ready' : 'slingshot ' + pc(a.charge || 0); return a.slingshots > S.x.ss; } } },
        { title: 'The track drop', say: ['The banking stores speed. Ride up it and you slow a little; turn back down and gravity pays you back in a burst.', 'DROP IN appears in the middle of the screen with the speed you gained.'],
          task: { t: 'Ride up into the top half of the track (D), then drop straight back down to the black line (A)', ok: (S, P, a) => { if (a.h >= 0.55) S.x.up = true; const kmh = a.diveT > 0 ? a.diveBoost * 3.6 : 0; S.prog = !S.x.up ? 'keep going up (D)' : 'now drop (A)' + (kmh >= 1 ? ' · +' + Math.round(kmh) + ' km/h' : ''); return !!S.x.up && kmh >= 1.5 && a.h < 0.3; } } },
        { title: 'Chain them', point: 'chips', say: ['The two add up. Fire a slingshot by pulling out up the track, then drop straight back down, and you carry both bursts. The middle of the screen counts the combo.', 'You are back in the line to try it.'],
          go: (S, P, a) => { seats(4); a.charge = 0; a.throttle = 1.0; S.x.ss2 = a.slingshots; S.x.fire = undefined; },
          task: { t: 'Wind up the slingshot, pull out and up the track (D) to fire it, then drop back down (A) within a few seconds', ok: (S, P, a) => { if (S.x.ss2 === undefined) S.x.ss2 = a.slingshots; if (a.slingshots > S.x.ss2) { S.x.ss2 = a.slingshots; S.x.fire = R.time; S.x.up2 = false; } if (a.h >= 0.4) S.x.up2 = true; const live = S.x.fire !== undefined && R.time - S.x.fire < 8, kmh = a.diveT > 0 ? a.diveBoost * 3.6 : 0; S.prog = live ? 'slingshot fired: ' + (S.x.up2 ? 'now drop back down (A)' : 'keep going up (D)') + ' · ' + Math.max(0, Math.ceil(8 - (R.time - S.x.fire))) + ' s' : 'slingshot ' + pc(a.charge || 0) + (a.nb.lead && a.nb.leadGap < 3 ? '' : ' · get close behind a wheel'); return live && !!S.x.up2 && kmh >= 1.5; } } } ],
      fb: (S, P) => ['A slingshot, a drop, and the two chained. Your red bar is at ' + pc(P.active ? P.active.effort : 0) + ': most of that speed came from the rider in front and from the banking.', 'Top tip: use the slingshot to launch an attack or to come past in a sprint, and the drop to get back up to speed after swinging off.'] },
    { id: 'sling', short: 'Hand slings', title: 'Changes and the hand sling', mins: 'about 2 minutes', line: 'Call a change and throw your partner into the race.',
      text: ['In a Madison only one of your pair is racing. The other circles slowly at the top of the track, resting. This lesson is the change between them.'],
      sit: 'alone on the track, your partner resting above you', keys: 'R call a change · X hand sling · W / S effort · A / D steer', opts: { event: 'madison', minutes: 30 }, alone: true,
      start: (S, P) => { S.x.base = (P.slings.perfect || 0) + (P.slings.good || 0); },
      cards: [
        { at: 0, title: 'Calling a change', point: 'tank', say: ['Your partner is resting at the top of the track. The two small MATE bars beside your tank are their red bar and tank.', 'Press R to call a change. On the next pass your partner drops down in front of you.'] },
        { at: 1, title: 'The hand sling', say: ['A box appears on the track behind your partner. Ride into it and a timing bar comes up.', 'Press X as the marker crosses the gold for a perfect sling, which throws your partner in with extra speed. Green is good. Outside it you fumble and lose speed.'] },
        { at: 2, title: 'And back again', say: ['Now you are riding the other rider. Changes are how a pair stays fresh over a long race: call it, line up, time it.'] } ],
      tasks: [
        { t: 'Press R to call a change', ok: (S, P) => P.relay.called || !!R.qte },
        { t: 'Ride into the box behind your partner, then press X as the marker crosses the gold', ok: (S, P) => { const lq = R.lastQte; S.prog = lq && lq.quality !== 'perfect' && lq.quality !== 'good' ? 'last one: ' + lq.quality + ' · press R and try again' : ''; return (P.slings.perfect || 0) + (P.slings.good || 0) - S.x.base >= 1; } },
        { t: 'Once more: R to call, X on the gold', ok: (S, P) => { S.prog = P.relay.called || R.qte ? '' : 'press R'; return (P.slings.perfect || 0) + (P.slings.good || 0) - S.x.base >= 2; } } ],
      fb: (S, P) => ['Slings: ' + (P.slings.perfect || 0) + ' perfect, ' + (P.slings.good || 0) + ' good, ' + (P.slings.fumble || 0) + ' fumbled, ' + (P.slings.missed || 0) + ' missed.',
        'Top tip: change when the rider racing is tiring and the one resting has recovered, and before a sprint rather than during it.'] },
    { id: 'sprint', short: 'The bunch sprint', title: 'The bunch sprint', mins: 'under 1 minute', line: 'Four laps to the line with the whole field.',
      text: ['A bunch sprint is won by whoever has done least before it, and who starts it at the right moment.'],
      sit: 'fifth wheel in the line, four laps to go', keys: 'Space sprint · D pull out of the draft · A back down · W / S effort', opts: { startRider: 'S', event: 'scratch', laps: 4 },
      place: () => seats(4),      // fifth wheel, from the countdown on
      fail: (S, P) => { if (!R.finished) return ''; const x = SIM.eventResult(R).find(q => q.num === P.num); S.x.pos = x ? x.pos : 12; return S.x.pos > 6 ? 'You finished ' + ordn(S.x.pos) + '. Stay on a wheel until a lap and a half to go, then sprint all the way to the line.' : ''; },
      cards: [
        { before: 0, title: 'You are riding your sprinter', say: ['Each pair has a sprinter and a roller. The sprinter has the faster sprint, and a bigger kick at the start of it, but tires sooner at a hard, steady pace.', 'The first seconds of any sprint carry that extra kick. It takes about a minute to come back, so do not waste it before the finish.'] },
        { at: 0, title: 'Sit in', point: 'box', say: ['Stay behind a rider, near the front but not on it. The box at the top left counts down the distance to the finish.', 'Do nothing yet. Every second in the draft is energy saved for the sprint.'] },
        { at: 1, title: 'Go', point: 'box', say: ['A lap and a half to go: this is the moment.', 'Pull out if you need room, and hold Space all the way to the line.'] } ],
      tasks: [
        { t: 'Sit in the draft until a lap and a half to go', ok: (S, P, a) => { S.prog = Math.max(0, R.toSprint / SIM.LAP).toFixed(1) + ' laps to go'; return R.toSprint < 1.5 * SIM.LAP; } },
        { t: 'Now sprint (hold Space) all the way to the line, and finish in the first six', ok: (S, P, a) => { S.prog = Math.round(R.toSprint) + ' m to go'; return R.finished; } } ],
      fb: S => ['You finished ' + ordn(S.x.pos || 12) + ' of 12.', 'In a points race or a Madison the same sprint comes every 10 laps, for 5, 3, 2 and 1 points.', 'Top tip: go at about a lap and a half. Later and the riders who went first are gone; much earlier, with a tired rider, and you blow before the line.'] },
    { id: 'attack', short: 'Taking a lap', title: 'Attacking to take a lap', mins: 'about 2 minutes', line: 'Slingshot off a wheel, open a gap, then close the last 40 m to the bunch.',
      text: ['Races are won on laps before points. You take a lap by riding away from the front of the bunch and all the way round to the back of it.', 'This lesson does the two hard parts: getting away, and closing the last 40 metres.'],
      sit: 'third wheel in the line', keys: 'W / S effort · D pull out · A back down · Space sprint', opts: { startRider: 'R', event: 'scratch', laps: 600 }, script: true, limit: 330,
      setup: sc => { sc.v.bunch = 15.0; sc.v.away = 17.0; sc.seat = 2; },
      // the last stage: once a player is close, two riders counter-attack off the front and the bunch lifts its pace
      scene: sc => {
        if (sc.x.counter && !sc.x.gone) { sc.x.gone = true; const b = pups('bunch').slice(0, 4).sort((x, y) => (y.active.type === 'R') - (x.active.type === 'R')).slice(0, 2).sort((x, y) => y.active.dist - x.active.dist); launch(b[0], 'away', 0.3, 20, 0); launch(b[1], 'away', 0.3, 20, 0.4); sc.v.bunch = 16.1; sc.x.news = 'A counter-attack by ' + nms(b) + ' has launched'; say('counter', sc.x.news); }
        const me = R.player.active; if (me) sc.txt = !sc.x.cut ? (me.dist - frontOf('bunch') > 5 ? clearTxt([], me.dist - frontOf('bunch')) : '') : R.player.lapGain > (sc.x.lap0 || 0) ? '' : 'LAP CONCEDED to you · ' + Math.max(0, Math.round(tailOf('bunch') + SIM.LAP - me.dist - SIM.BIKE_LEN)) + ' m to go';
      },
      fail: (S, P, a) => S.k >= 3 && a && P.lapGain === S.x.lap0 && tailOf('bunch') + SIM.LAP - a.dist > 70 ? 'The bunch has ridden away from you. Hold a little over 100% to close most of the gap, and keep the sprint for the last few metres.' : '',
      cards: [
        { before: 0, title: 'You are riding your roller', say: ['The roller has the higher threshold: they can hold a hard pace for longer, which is what taking a lap needs.', 'Their sprint is shorter and has less kick than the sprinter\'s, so it is used here to get away and to finish the job, not to do all of it.'] },
        { at: 0, title: 'The launch', point: 'chips', say: ['The best way to get away is the slingshot from the last lesson. Sit close on the wheel in front with your effort at 100% and let it wind up.'] },
        { at: 1, title: 'Go', say: ['Pull out to the side and sprint. The slingshot fires as you come off the wheel.', 'Hold Space down and keep it down.'] },
        { at: 2, title: 'Open the gap', point: 'top', say: ['Keep sprinting. The line at the top of the screen shows how far clear of the bunch you are.', 'In this lesson the bunch lets you go. In a race it often will not.'] },
        { before: 3, title: 'Well done, you got the gap!', say: ['The bunch will likely begin to organise themselves and take turns chasing you down.', 'The hardest part of taking the lap is often closing the last 30 to 40 metres. You will have to ride hard, and you might have to use your sprint to close the last section quickly, as riders will begin counter-attacking out of the main group, which raises the pace.', 'We now skip ahead to the end of the chase: you are 40 metres from the back of the bunch.'] },
        { at: 3, title: 'Closing the gap', point: 'top', say: ['The top line now shows how far you have left to the back of the bunch.', 'Ride just over your threshold, 100 to 108%. Save the sprint for the end.'] },
        { before: 4, title: 'Counter-attack!', point: 'news', news: true, say: ['Now you are close, riders are counter-attacking out of the bunch, and that lifts its pace.', 'You can tell in two ways: the update at the top of the screen, and those riders pulsing on the map.'] },
        { at: 4, title: 'Sprint', point: 'top', say: ['This is the moment to sprint. Hold Space and close the last metres before the bunch rides away from you.'] } ],
      tasks: [
        { t: 'Sit close on the wheel in front at about 100% until the slingshot is ready', ok: (S, P, a) => { S.prog = 'slingshot ' + pc(a.charge || 0) + (a.nb.lead && a.nb.leadGap < 3 ? '' : ' · get close behind a wheel'); return (a.charge || 0) >= 0.97; }, then: (S, P, a) => { S.x.ss = a.slingshots; } },
        { t: 'Pull out to the side (D) and sprint (Space): the slingshot fires as you come off the wheel', ok: (S, P, a) => { S.prog = a.slingshots > S.x.ss ? '' : (a.charge || 0) < 0.15 ? 'it has unwound: sit on a wheel again until it is ready' : 'slingshot ' + pc(a.charge || 0); return a.slingshots > S.x.ss; } },
        { t: 'Keep sprinting until you are 25 m clear of the bunch', ok: (S, P, a) => { const d = a.dist - frontOf('bunch'); S.prog = (d > 0 ? Math.round(d) + ' m clear' : Math.round(-d) + ' m behind the front') + spent(a); return d >= 25; },
          late: true,
          then: (S, P, a) => {
            putAt(P, a, tailOf('bunch') + SIM.LAP - 40 - SIM.BIKE_LEN); a.h = LANE0; a.latV = 0; a.v = 16.4; a.effort = Math.min(a.effort, 0.2); a.blown = false; a.sprint = false; a.throttle = 1.02; a.charge = 0; a.jump = 1; a.jumpLock = false; S.blown = 0; S.wasBlown = false; S.x.lap0 = P.lapGain;
            if (!SC.x.cut) { SC.x.cut = true; SC.x.lap0 = P.lapGain; SC.v.bunch = 15.6; for (const t of pups('bunch')) { t.active.v = 15.6; t.pup.i = 0.95; } }
            S.msg = GV ? 'Some minutes later: you have ridden nearly all the way round, and the back of the bunch is 40 m in front of you.' : ''; } },
        { t: 'Ride just over your threshold (100 to 108%) to close the gap', ok: (S, P, a) => { const g = tailOf('bunch') + SIM.LAP - a.dist - SIM.BIKE_LEN; S.prog = Math.max(0, Math.round(g)) + ' m to the bunch · effort ' + pc(a.throttle) + (a.blown ? ' · BLOWN: ease off' : a.sprint ? ' · save the sprint for the last few metres' : a.throttle > 1.1 ? ' · a little too hard' : a.throttle < 1.0 ? ' · lift it over 100%' : ''); return g <= 12 || P.lapGain > S.x.lap0; },
          then: S => { SC.x.counter = true; S.msg = GV ? 'Riders are counter-attacking off the front of the bunch and the pace has gone up.' : ''; } },
        { t: 'Launch your sprint (Space) to close the final metres before other moves get away', ok: (S, P, a) => { const g = tailOf('bunch') + SIM.LAP - a.dist - SIM.BIKE_LEN; S.prog = P.lapGain > S.x.lap0 ? '' : Math.max(0, Math.round(g)) + ' m to the last wheel' + (a.blown ? ' · BLOWN: ease off' : a.sprint ? '' : ' · sprint now'); return P.lapGain > S.x.lap0; } } ],
      fb: S => [S.blown ? 'You blew up on the way in. A steadier effort over the first 25 m leaves more for the sprint.' : 'You closed the gap without blowing: the lap is yours.', 'In a real race the whole lap takes two or three minutes, and the bunch will chase.', 'Top tip: go when the bunch is easing, best of all just after a sprint, and with a partner fresh from a change.'] },
    { id: 'paceline', short: 'The pace line', title: 'Working in a pace line', mins: 'about 1 minute', line: 'Do your turn on the front, swing off, and drop back onto the last wheel.',
      text: ['A line of riders goes faster than any one of them, if each does a short turn on the front and then rests in the draft.', 'This lesson is one turn: lead, swing off, and get back on.'],
      sit: 'on the front of the line', keys: 'W / S effort · D swing up · A drop back down', opts: { event: 'points', laps: 150 },
      place: () => seats(0),      // on the front, from the countdown on
      start: (S, P, a) => { if (GV && a) { putAt(P, a, aheadOf(P) + 2.4); a.h = SIM.LANE.sprint; a.targetH = SIM.LANE.sprint; a.throttle = 1.0; } },      // two players: each is put on the front as it starts, to do their own turn
      // dropped: nobody within 15 m ahead for four seconds once the line has gone by
      fail: (S, P, a) => { if (!a || R.time < 1) return ''; const gap = Math.min(...R.teams.filter(t => t !== P && t.active).map(t => t.active.dist - a.dist).filter(d => d > 0).concat([999])); const none = R.teams.every(t => t === P || !t.active || t.active.dist > a.dist); if (none && gap > (S.k ? 15 : 30)) { if (S.x.dropT === undefined) S.x.dropT = R.time; } else S.x.dropT = undefined; return S.x.dropT !== undefined && R.time - S.x.dropT > 4 ? 'Dropped: the line got away before you were back on a wheel. Lift your effort to 100% as the last rider comes past you. Try again.' : ''; },
      cards: [
        { at: 0, title: 'Your turn', point: 'chips', say: ['You are on the front, in the wind, doing the work for everyone behind you.', 'A turn is 8 to 12 seconds at about 100%: steady, not a sprint.'] },
        { at: 1, title: 'Swing off wide', say: ['Your turn is done. Swing up the track, and go wide: at least half-way up. If you only move a little, the riders behind follow your wheel, because they think you are still leading.', 'The banking also does the work for you. It is further round up there, so you drop back down the line without having to brake.'] },
        { at: 2, title: 'Back on', point: 'radar', say: ['Ease off and let the line pass underneath you. Watch the radar: when the last rider has gone by, lift your effort and drop down onto their wheel.', 'Leave it too late and the line rides away.'] } ],
      tasks: [
        { t: 'Do a turn: lead the line for 8 seconds at about 100%', ok: (S, P, a, dt) => { const on = R.bunchOrder && R.bunchOrder[0] === P; const done = hold(S, on && a.throttle >= 0.92, dt, 8); if (!on) S.prog = 'get to the front of the line · ' + S.prog; return done; } },
        { t: 'Swing off wide: ride at least half-way up the track (D), then ease to 85% (S)', ok: (S, P, a) => { S.prog = a.h < 0.45 ? 'further up the track (D)' : a.throttle > 0.87 ? 'now ease to 85% (S)' : ''; return a.h >= 0.45 && a.throttle <= 0.87; } },
        { t: 'Let three riders through, then drop down (A) onto the last wheel', ok: (S, P, a) => { const p = SIM.roadOrder(R).indexOf(P); S.prog = p < 3 ? (3 - p) + ' more to come through' : a.h >= 0.3 ? 'now lift to 100% (W) and drop down onto the last wheel (A)' : a.draftRed > 0.08 ? '' : 'close up to the wheel in front'; return p >= 3 && a.h < 0.3 && a.draftRed > 0.08; } } ],
      fb: () => ['That is one turn. In a move that is working, everyone does the same, again and again.', 'Top tip: swing off wide. The banking drops you back down the line without braking, and it tells the riders behind that your turn is over.'] }
    ,
    // ---- tactics: five scenes in which the other riders are scripted (see pupStep) ----
    { id: 'chase', sect: 'tactics', short: 'Chasing down rivals', title: 'Chasing down rivals', mins: 'about 1 minute', line: 'A dangerous rival attacks. Go to the front and pull them back.',
      text: ['A dangerous rival is about to attack. You do not want them to get away, so you are going to chase them down.'],
      sit: 'in the line, fifth wheel', keys: 'W / S effort · D pull out · A back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 200,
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
      fail: (S, P, a) => SC.x.att && a && SC.x.att.active.dist - a.dist > 60 ? 'The attacker is 60 m clear and gone. Get to the front sooner, then hold 110 to 115% all the way across.' : '',
      cards: [
        { at: 0, title: 'Watch for it', point: 'radar', say: ['You are fifth wheel in the line. The attack will come from behind you: you will see it on the radar first, then on the track.'] },
        { before: 1, title: 'A dangerous rival has attacked', point: 'news', news: true, say: ['A dangerous rival has gone on the attack. We do not want them to get away.', 'The top line shows the move and its lead over the bunch, and the rider is pulsing on the map.'] },
        { at: 1, title: 'To the front', say: ['Do not sprint after them. First get to the front of the bunch: pull out, pass the riders ahead of you, and drop back down onto the black line.'] },
        { at: 2, title: 'The chase', point: 'effort', say: ['Now raise your pace to 110 to 115%. That is a chasing pace: hard enough to close the gap, steady enough to hold until you get there.', 'Pull them back steadily. A sprint fills the red bar in seconds, and a chaser who blows is going nowhere.'] } ],
      tasks: [
        { t: 'Sit in the line and watch for the attack', ok: (S, P, a) => { S.prog = 'watch the radar'; return !!SC.x.said; } },
        { t: 'Move to the front of the bunch: pull out (D), pass the line, drop back down (A)', ok: (S, P, a) => { if (!SC.x.said) { S.prog = 'sit in the line'; return false; } const n = pups('bunch').filter(t => t.active.dist > a.dist).length; S.prog = n ? n + ' still ahead of you' : ''; return n === 0; }, then: S => { S.x.t0 = R.time; S.x.band = 0; } },
        { t: 'Chase at 110 to 115% and hold it: pull the attacker back steadily', ok: (S, P, a, dt) => { const g = SC.x.att.active.dist - a.dist - SIM.BIKE_LEN, th = a.throttle; if (!a.sprint && th >= 1.08 && th <= 1.17) S.x.band += dt;
            S.prog = 'gap ' + Math.max(0, Math.round(g)) + ' m · effort ' + pc(th) + (a.blown ? ' · BLOWN: you went too hard' : a.sprint ? ' · no need to sprint' : th > 1.17 ? ' · too hard to hold' : th < 1.08 ? ' · lift it to 110%' : ' · hold that'); return !!SC.x.clear && g <= 3 && g > -3; } } ],
      fb: (S, P) => { const T = Math.max(1, R.time - (S.x.t0 || 0)); return ['You brought the attacker back in ' + Math.round(T) + ' seconds, ' + Math.round(100 * clamp((S.x.band || 0) / T, 0, 1)) + '% of them at chasing pace (110 to 115%). Your red bar is at ' + pc(P.active ? P.active.effort : 0) + '.',
        'Top tip: this tactic often works better with your roller, who has a higher threshold and can chase at speed for longer. If necessary, you can use your sprinter for it too.']; } },
    { id: 'mark', sect: 'tactics', short: 'Marking the moves', title: 'Marking the moves', mins: 'about 1 minute', line: 'Three strong riders go. Do not chase them: get on the back.',
      text: ['A group of strong riders is about to go. If they work together you will not be able to chase them all down, so you are going to go with them instead.'],
      sit: 'in the line, fourth wheel', keys: 'D pull out · Space sprint · W / S effort · A back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 200,
      setup: sc => { sc.v.bunch = 15.0; sc.v.move = 16.0; sc.seat = 3; },
      scene: sc => {
        if (!sc.x.mv && sc.t >= 0.3) { const me = R.player.active, all = pups('bunch').filter(t => !me || t.active.dist < me.dist - 3).slice(1), b = all.filter(t => t.active.type === 'R').slice(0, 3).concat(all.filter(t => t.active.type !== 'R')).slice(0, 3).sort((x, y) => y.active.dist - x.active.dist); sc.x.mv = b; b.forEach((t, i) => launch(t, 'move', 0.34, 16, 0.5 * i, true)); }
        const me2 = R.player.active;
        if (sc.x.mv && !sc.x.said && (!me2 || frontOf('move') > me2.dist - 1)) { sc.x.said = true; sc.x.news = nms(sc.x.mv) + ' have attacked together'; say('attack', sc.x.news); }
        if (sc.x.said) sc.txt = moveTxt(sc.x.mv, frontOf('move') - frontOf('bunch'));
      },
      on: a => { const L = a.nb.lead; return !!(L && L.team.pup && L.team.pup.grp === 'move' && a.nb.leadGap < 3.5 && a.draftRed > 0.08); },
      fail: (S, P, a) => SC.x.mv && a && tailOf('move') - a.dist > 45 ? 'The move has gone without you. Go as it comes past: pull out, sprint, and get onto the last wheel before the gap opens.' : '',
      cards: [
        { at: 0, title: 'Watch for it', point: 'radar', say: ['You are fourth wheel in the line. Three riders are about to attack together from behind you. Watch them arrive on the radar.'] },
        { before: 1, title: 'A strong move has gone', point: 'news', news: true, say: ['Three strong riders have attacked together. If they cooperate, you cannot chase all of them down alone.', 'So mark the move: get into it and follow. If it stays away, you are in it, and you have done none of the work.'] },
        { at: 1, title: 'Go with them', point: 'radar', say: ['They are coming past you on the outside right now. Pull out, sprint into the draft of the last rider, and sit on their wheel.'] },
        { at: 2, title: 'Sit on', point: 'chips', say: ['You are in the move. Now do nothing: stay on the back, in the draft, and do not take a turn on the front.', 'Marking also defends a lead. If you are already a lap up, a passenger who will not work often makes the others lose heart, and the move comes back.'] } ],
      tasks: [
        { t: 'Sit in the line and watch for the move', ok: (S, P, a) => { S.prog = 'watch the radar'; return !!SC.x.said; } },
        { t: 'Go with the move: as it comes past, pull out (D) and sprint (Space) onto the last wheel', ok: (S, P, a) => { if (!SC.x.said) { S.prog = 'sit in the line'; return false; } return LESSONS[TUTI].on(a) && frontOf('move') - frontOf('bunch') > 5; } },
        { t: 'Sit on the back of the move for 20 seconds without taking a turn', ok: (S, P, a, dt) => { const lead = a.dist > frontOf('move'), done = hold(S, LESSONS[TUTI].on(a), dt, 20); if (lead) S.prog = 'you are on the front: ease off and let them back past · ' + S.prog; else if (!LESSONS[TUTI].on(a)) S.prog = 'get back on the wheel · ' + S.prog; return done; } } ],
      fb: (S, P) => ['You are in the move and you did none of the work: your red bar is at ' + pc(P.active ? P.active.effort : 0) + '.',
        'Top tip: if you are ahead on laps, do the same to any strong move that could take the lap back. Sit in, do no turns, and let your poor cooperation spoil it.'] },
    { id: 'counter', sect: 'tactics', short: 'Counter-attacking', title: 'Counter-attacking', mins: 'under 1 minute', line: 'A rider takes a lap. Go the moment they are back in the bunch.',
      text: ['Once a rider has taken a lap they are often tired, and as the race resets there is a window of opportunity to counter-attack.'],
      sit: 'in the line, third wheel', keys: 'D pull out · Space sprint · W / S effort', opts: { event: 'scratch', laps: 600 }, script: true, limit: 120,
      setup: sc => { sc.v.bunch = 15.6; sc.v.lap = 17.5; sc.seat = 2; },
      open: sc => { const t = strongest(1)[0]; sc.x.lapper = t; sc.x.lap0 = t.lapGain; t.pup.grp = 'lap'; t.pup.i = 1.25; putAt(t, t.active, tailOf('bunch') + SIM.LAP - 26); },
      scene: sc => {
        const t = sc.x.lapper;
        if (!sc.x.told && sc.t > 0.5) { sc.x.told = true; say('lap', nm(t) + ' has nearly taken a lap'); }
        if (!sc.x.home && t.lapGain > sc.x.lap0) { sc.x.home = R.time; sc.x.news = nm(t) + ' has taken a lap!'; t.pup.grp = 'bunch'; sc.v.bunch = 14.8; }
        sc.txt = !sc.x.home ? nm(t) + ' · ' + Math.max(0, Math.round(tailOf('bunch') + SIM.LAP - t.active.dist - SIM.BIKE_LEN)) + ' m from taking a lap' : R.time - sc.x.home < 10 ? 'COUNTER WINDOW · ' + Math.ceil(10 - (R.time - sc.x.home)) + ' s' : '';
      },
      fail: (S, P, a) => !a ? '' : !SC.x.home && a.dist > frontOf('bunch') + 6 ? 'Too early. Wait in the line until the rider out front has reached the back of the bunch, then go.' : SC.x.home && S.k === 1 && R.time - SC.x.home > 10 ? 'Too late: the window is about 10 seconds. After that the bunch has settled and is watching again.' : '',
      cards: [
        { at: 0, title: 'Look at the map', point: 'map', say: ['A rider is about to take a lap. On the map they have a red ring, and they are nearly round to the back of the bunch. The top line shows how far they have left.', 'Wait in the line until they get there. Going early gives the game away.'] },
        { at: 1, title: 'The window is open', point: 'top', news: true, say: ['The lap is taken. The rider who took it is tired, the riders who chased are tired, and for about 10 seconds nobody is watching.', 'Counter-attacking just as a rider makes it back on is a good way to catch the bunch by surprise and take a lap yourself. The top line counts the window down. Go now.'] },
        { at: 2, title: 'Make it stick', point: 'top', say: ['You are past the front. Keep the sprint held until you are 20 metres clear, so nobody can get onto your wheel.'] } ],
      tasks: [
        { t: 'Watch the map: wait in the line until the rider out front reaches the back of the bunch', ok: (S, P, a) => { S.prog = 'wait'; return !!SC.x.home; } },
        { t: 'Counter-attack now: within 10 seconds, pull out (D) and sprint (Space) past the front of the bunch', ok: (S, P, a) => { const d = a.dist - frontOf('bunch'); S.prog = Math.max(0, Math.ceil(10 - (R.time - SC.x.home))) + ' s left · ' + (d > 0 ? Math.round(d) + ' m clear' : Math.round(-d) + ' m behind the front') + spent(a); if (d >= 2) S.x.went = R.time - SC.x.home; return d >= 2; } },
        { t: 'Keep sprinting until you are 20 m clear', ok: (S, P, a) => { const d = a.dist - frontOf('bunch'); S.prog = Math.max(0, Math.round(d)) + ' m clear' + spent(a); return d >= 20; } } ],
      fb: S => ['You were past the front ' + (S.x.went || 0).toFixed(1) + ' seconds after the lap was taken, and nobody reacted.',
        'Top tip: look for this every time a move is caught or a lap is taken. The riders who did the work are in the red, and the rest are looking at each other.'] },
    { id: 'group', sect: 'tactics', short: 'Working together', title: 'Working together in a small group', mins: 'about 2 minutes', line: 'Away with two others. Take your turns: three full rotations.',
      text: ['You have got away with two riders you are happy to work with, who are not a major threat to you. You want to cooperate and take the lap together.'],
      sit: 'clear of the bunch with two others, second in the line', keys: 'W / S effort · D swing up · A drop back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 260,
      setup: sc => { sc.v.bunch = 15.7; sc.v.move = 16.3; sc.turn = 7; sc.tight.move = true; sc.order = 1; },
      open: sc => groupOpen(sc),
      scene: (sc, dt) => { rotate('move', dt); sc.v.bunch = tailOf('move') - frontOf('bunch') < 30 ? 13.6 : 15.7; sc.txt = clearTxt(sc.x.grp, tailOf('move') - frontOf('bunch')); },
      start: S => { S.x.rot = 0; S.x.st = 'wait'; S.x.on = 0; S.x.coh = 1; S.x.front = 0; },
      fail: (S, P, a) => !a ? '' : S.x.coh <= 0 ? 'You did not do your share, so the others stopped working and the move is over. Each time you reach the front, do the full turn.' : tailOf('move') - a.dist > 30 ? 'You lost the wheels and the group has gone. Drop back down onto the last wheel before the gap opens.' : '',
      cards: [
        { at: 0, title: 'Through and off', point: 'top', say: ['The group rides quick turns, through and off. The rider on the front does a turn, swings up the track, and drops to the back while the next one leads.', 'When you reach the front, do a full turn: about 8 seconds at 100%. Then swing up wide, ease off, let the others through underneath, and drop onto the last wheel.'] },
        { at: 1, title: 'Do your share', point: 'radar', say: ['If you do not work enough, the other riders may stop working too, and the move will fail.', 'Same again. Use the radar as you drop back to see when the last rider has gone by.'] },
        { at: 2, title: 'But not more than your share', say: ['You do not want to be the only one pulling either. Once your 8 seconds are done, get off the front.', 'One more rotation.'] } ],
      tasks: [0, 1, 2].map(i => ({ t: ['First rotation: a full turn on the front (8 seconds at about 100%), swing up wide (D), ease off, and drop onto the last wheel (A)', 'Second rotation: the same again', 'Third rotation: and once more'][i], ok: (S, P, a, dt) => turnTrack(S, a, dt) })),
      fb: S => ['Three full rotations, with ' + Math.round(S.x.front || 0) + ' seconds on the front in all.', 'Top tip: short turns, everybody through, nobody on the front for long. The work is shared, so the speed stays high.'] },
    { id: 'sit', sect: 'tactics', short: 'Sitting on', title: 'Sitting on and bluffing', mins: 'about 2 minutes', line: 'Let the others do the work, but keep the group moving.',
      text: ['Sometimes what you want is to use no energy at all. Making the other riders do the work is a viable tactic, as long as you do just enough to keep the group moving.'],
      sit: 'clear of the bunch with two others, last in the line', keys: 'W / S effort · D swing up · A drop back down', opts: { event: 'scratch', laps: 600 }, script: true, limit: 300,
      setup: sc => { sc.v.bunch = 15.7; sc.v.move = 16.3; sc.turn = 6; sc.tight.move = true; sc.order = 2; sc.coh = 1; },
      open: sc => groupOpen(sc),
      scene: (sc, dt) => {
        const stall = sc.coh <= 0.45, g = pups('move'), top = frontOf('move'), led = HUM().some(P => P.active && inLane(P.active) && P.active.dist > top + 0.3 && P.active.dist < top + 25);
        if (stall !== !!sc.x.stall) { sc.x.stall = stall; sc.x.news = stall ? 'The group has stopped working: they are looking at each other' : 'The group is working again'; say(stall ? 'chase' : 'lap', sc.x.news); }
        // stalled: the two sit up where they are, on the black line, the second a little slower so a gap opens. They never move across a player, and they
        // ease further while a player is beside or just ahead of them and not yet down on the line, so there is always room to drop in at the front
        const near = HUM().some(P => P.active && !inLane(P.active) && P.active.dist > top - 3 && P.active.dist < top + 8);
        g.forEach((t, i) => { const u = t.pup; if (stall && !led) { if (u.mode !== 'loose') { u.mode = 'loose'; u.lane = LANE0; } u.slow = 0.4 * i + (near ? 1.2 : 0); } else if (u.mode === 'loose') { u.mode = 'line'; u.pull = 0; } });
        sc.v.bunch = tailOf('move') - frontOf('bunch') < 30 ? 13.6 : 15.7;      // the bunch is scenery here: it never catches the group
        rotate('move', dt);
        sc.txt = clearTxt(sc.x.grp, tailOf('move') - frontOf('bunch'));
      },
      start: S => { S.x.on = 0; S.x.work = 0; S.x.paid = false; S.x.missed = 0; S.x.full = 0; S.x.front = 0; },
      fail: (S, P, a) => !a ? '' : SC.coh <= 0 ? 'You bluffed once too often: nobody would work and the move is over. When the group stalls, do a full turn before you sit on again.' : tailOf('move') - a.dist > 30 ? 'You lost the wheels and the group has gone. Drop back down onto the last wheel before the gap opens.' : '',
      cards: [
        { at: 0, title: 'Bluffing', point: 'radar', say: ['The other two are riding through and off. Each time the rotation brings you to the front, pull off straight away: do not take a turn, and go to the back.', 'Every turn you miss costs the group some of its willingness to work. The task list shows the group cohesion.'] },
        { at: 1, title: 'The group has stalled', point: 'news', news: true, say: ['You have missed one turn too many. The others have sat up and the pace has dropped: they have stopped working.', 'Now you have to pay something back. Come round them, drop in at the front, and do a proper turn to get the group moving again.'] },
        { at: 2, title: 'Bluff again', say: ['It is rolling again, and you have bought yourself some room. Swing off, and when your turn comes round, miss it once more.'] } ],
      tasks: [
        { t: 'Bluff: each time you reach the front, swing up (D) straight away and drop to the back. Miss two turns', ok: (S, P, a, dt) => { const f = sitTrack(S, a, dt); S.prog = 'turns missed ' + Math.min(2, S.x.missed) + ' of 2 · group cohesion ' + pc(Math.max(0, SC.coh)) + (f ? ' · you are on the front: swing off now' : ''); return S.x.missed >= 2; }, then: S => { S.x.full = 0; } },
        { t: 'The others have stopped working. Come round them, drop down in front (A) and do a full turn: 6 seconds at about 100%', ok: (S, P, a, dt) => { const f = sitTrack(S, a, dt); S.prog = f ? 'on the front ' + Math.min(6, Math.floor(S.x.work)) + ' of 6 s' + (a.throttle < 0.95 ? ' · lift to 100%' : '') : (a.dist > frontOf('move') + 2.2 ? 'you are clear: drop down to the black line (A)' : 'ride past them, then drop down in front'); return S.x.full >= 1; }, then: S => { S.x.m0 = S.x.missed; } },
        { t: 'It is rolling again. Swing off, and when your turn comes round miss it once more, then sit on the last wheel', ok: (S, P, a, dt) => { const f = sitTrack(S, a, dt); S.prog = (S.x.missed > S.x.m0 ? 'get onto the last wheel' : f && S.x.paid ? 'turn done: swing up (D) and drop back' : f ? 'swing off now' : 'sit on') + ' · group cohesion ' + pc(Math.max(0, SC.coh)); return S.x.missed > S.x.m0 && !f && a.draftRed > 0.08; } } ],
      fb: (S, P) => ['You spent ' + Math.round(S.x.front || 0) + ' seconds on the front; the other two did ' + Math.round(SC.x.pupFront || 0) + ' between them. Your tank is at ' + Math.round(P.active ? P.active.reserve : 0) + '%.',
        'Top tip: do just enough to keep the group moving and you arrive at the finish with more left than anyone. Do too little and there is no group to sit on.'] }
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
  function tutEnd(S, L, P, how, why) { S.over = how; S.note = why || ''; S.prog = ''; try { S.fb = L.fb && !(how === 'fail' && L.script) ? L.fb(S, P) : []; } catch (e) { S.fb = []; } }      // a scripted lesson's closing lines are about having done it: the reason it failed says enough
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
    else if (R.time > (L.limit || 300)) tutEnd(S, L, P, 'fail', 'Time is up. Read the lesson again and have another go.');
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
  const TACTICS = ['There are several core tactics to winning a bike race. We will cover a few of them here.', 'Which is the right one to use is up to you: it is about choosing how you want to ride a race, and what you think is the most successful strategy to win.'];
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
    R = SIM.createRace(o); acc = 0; evSeen = 0; sling = call = false; RES = null; rode = -1; sixDone = null;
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
      h2h: !!R.rival, jump: !!R.opts.jump,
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
    return JSON.stringify({ events: ev, S: SIM.PLAYER_TEAM.S.name, R: SIM.PLAYER_TEAM.R.name, lessons: tutList(), tactics: TACTICS });
  }
  // a test door: one engine step with the given input, with everything the bridge tracks after a step (the call-outs, the lesson's tasks)
  function step(input) { if (!R || R.finished || (TS && TS.hold)) return; simStep(input || {}); cueTrack(); tutTrack(DT); if (GV) asGuest(() => { cueTrack(); tutTrack(DT); }); }
  root.SD = { testRider: null, step, tutGo, create, tick, slow, press, menu, prog, progLoad, progQuit, net, netCmd, netStat, get R() { return R; }, get NET() { return NET; }, get G() { return G; } };
})(typeof window !== 'undefined' ? window : globalThis);
