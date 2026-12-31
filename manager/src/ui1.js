/* ============================================================
   SIX-DAY MANAGER — screens: the shell, a new career, the office between meetings.
   Words are kept short on the page; the detail lives in pop-out boxes (data-tip) that open on hover, focus or tap.
   ============================================================ */
(() => {
  if (typeof document === 'undefined') return;
  const D = MG.D, CFG = MG.CFG, { clamp, ov, rname, staffLvl, squad, deals, spOf, eur, ord } = MG;
  const $ = id => document.getElementById(id);
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const UI = MG.UI = { G: null, tab: 'office', setup: { step: 0, name: '', diff: 'normal', S: null, R: null, sp: null }, open: {}, view: null };
  const SAVE = 'sixdays-manager-1';
  let mem = null;
  MG.save = () => { const s = JSON.stringify(UI.G); mem = s; try { localStorage.setItem(SAVE, s); } catch (e) {} };
  MG.load = () => { let s = mem; try { s = localStorage.getItem(SAVE) || mem; } catch (e) {} if (!s) return null; try { const g = JSON.parse(s); return g && g.v === MG.V ? g : null; } catch (e) { return null; } };
  // moving a career between two copies of the game (the Claude artifact and the GitHub page keep separate saves)
  MG.saveText = () => { let s = mem; try { s = localStorage.getItem(SAVE) || mem; } catch (e) {} return s || ''; };
  MG.importSave = text => {
    let g; try { g = JSON.parse(String(text || '').trim()); } catch (e) { return 'That is not a saved career: copy all of the text from the other copy of the game.'; }
    if (!g || !g.riders || !g.team) return 'That is not a saved career.';
    if (g.v !== MG.V) return 'That save comes from a different version of the manager.';
    const s = JSON.stringify(g); mem = s; try { localStorage.setItem(SAVE, s); } catch (e) {} return '';
  };
  MG.wipe = () => { mem = null; try { localStorage.removeItem(SAVE); } catch (e) {} };

  // ---------- small pieces ----------
  const ICON = {
    euro: '<path d="M17 6a6 6 0 1 0 0 12M5 10h8M5 14h8"/>', star: '<path d="M12 4l2.5 5.2 5.5.8-4 4 1 5.6L12 17l-5 2.6 1-5.6-4-4 5.5-.8z"/>', fans: '<circle cx="9" cy="9" r="3"/><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5M16 6a3 3 0 0 1 0 6M18 14c2 .6 3 2.300 3 5"/>',
    office: '<path d="M4 20V8l8-4 8 4v12M9 20v-6h6v6"/>', squad: '<circle cx="6" cy="16" r="3.500"/><circle cx="18" cy="16" r="3.500"/><path d="M6 16l4-8h5l3 8M10 8H7M14 8l-2 8"/>', jersey: '<path d="M8 4l-5 3 2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0z"/>', staff: '<path d="M14 6l4 4-9 9H5v-4zM13 7l4 4"/>', market: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>', table: '<path d="M5 20V10M12 20V4M19 20v-7"/>', money: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.500"/>',
    bed: '<path d="M3 18V8M3 14h18v4M7 14v-3h7a3 3 0 0 1 3 3"/>', glass: '<path d="M6 4h12l-1 7a5 5 0 0 1-10 0zM12 16v4M8 20h8"/>', beer: '<path d="M6 8h9v11H6zM15 10h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2M6 8a3 3 0 0 1 9 0"/>', video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>', play: '<path d="M7 5l12 7-12 7z"/>', flash: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', bike: '<circle cx="6" cy="16" r="3.500"/><circle cx="18" cy="16" r="3.500"/><path d="M6 16l4-8h5l3 8M10 8H7M14 8l-2 8"/>'
  };
  const ic = (n, s) => '<svg width="' + (s || 16) + '" height="' + (s || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[n] || '').replace(/\.(\d)00/g, '.$1') + '</svg>';
  const tipAttr = (t, head) => ' data-tip="' + esc((head ? head + '|' : '') + t) + '" tabindex="0"';
  const info = (t, head) => '<span class="mg-i"' + tipAttr(t, head) + ' role="note" aria-label="More information">i</span>';
  const dot = c => '<span class="mg-dot" style="background:' + c + '"></span>';
  const meter = (v, cls) => '<div class="mg-meter ' + (cls || (v < 25 ? 'bad' : v < 45 ? 'warn' : '')) + '"><i style="width:' + clamp(v, 0, 100) + '%"></i></div>';
  const btn = (a, label, o) => { o = o || {}; let d = ''; for (const k in o.d || {}) d += ' data-' + k + '="' + esc(o.d[k]) + '"'; return '<button class="mg-btn ' + (o.cls || '') + '" data-a="' + a + '"' + d + (o.off ? ' disabled' : '') + (o.tip ? ' data-tip="' + esc(o.tip) + '"' : '') + '>' + label + '</button>'; };
  const seg = (c, opts, cur, d) => { let ds = ''; for (const k in d || {}) ds += ' data-' + k + '="' + esc(d[k]) + '"'; return '<span class="mg-seg">' + opts.map(o => '<button data-a="' + c + '" data-v="' + o[0] + '"' + ds + (o[0] === cur ? ' class="on"' : '') + (o[2] ? ' data-tip="' + esc(o[2]) + '"' : '') + '>' + o[1] + '</button>').join('') + '</span>'; };
  const pips = (n, of) => '<span class="mg-pips">' + Array.from({ length: of }, (x, i) => '<i class="' + (i < n ? 'on' : '') + '"></i>').join('') + '</span>';
  const typeName = t => (t === 'S' ? 'Sprinter' : 'Roller');
  const formWord = f => f > 1.2 ? 'flying' : f > 0.4 ? 'good' : f > -0.4 ? 'ordinary' : f > -1.2 ? 'flat' : 'poor';
  const moraleWord = m => m >= 80 ? 'delighted' : m >= 62 ? 'content' : m >= 45 ? 'so-so' : m >= 28 ? 'unhappy' : 'wants out';
  const satWord = s => s >= 80 ? 'delighted' : s >= 60 ? 'pleased' : s >= 42 ? 'watching' : s >= 25 ? 'unhappy' : 'about to walk';
  function potText(G, r) { const sc = staffLvl(G, 'scout'), p = r.pot; if (r.age >= 28) return Math.round(Math.max(p, ov(r))); if (sc >= 3) return Math.round(p); if (sc >= 1) return Math.round(p - 2) + '–' + Math.round(p + 2); return '?'; }
  const traits = r => r.traits.map(t => '<span class="mg-tag"' + tipAttr(D.TRAITS[t].d, D.TRAITS[t].name) + '>' + D.TRAITS[t].name + '</span>').join('');
  const light = h => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150; };
  function jersey(G, w) {
    const c = MG.teamCols(G), s = k => G.sponsors[k] ? spOf(G.sponsors[k].sid) : null, t = s('title'), co = s('co');
    const tc = light(c[0]) ? '#1d2a31' : '#ffffff', tc2 = light(c[1]) ? '#1d2a31' : '#ffffff';
    const txt = (x, y, str, col, size) => '<text x="' + x + '" y="' + y + '" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, Arial, sans-serif" font-weight="700" font-size="' + size + '" fill="' + col + '">' + esc(str) + '</text>';
    const fit = (str, max, size) => Math.min(size, Math.floor(max / Math.max(1, str.length) * 1.65));
    let h = '<svg class="mg-jersey" viewBox="0 0 200 190" width="' + (w || 150) + '" role="img" aria-label="Team jersey">';
    h += '<path d="M60 12 L18 34 L4 84 L34 94 L44 66 L46 176 L154 176 L156 66 L166 94 L196 84 L182 34 L140 12 Q100 34 60 12 Z" fill="' + c[0] + '" stroke="#06101a" stroke-width="3" stroke-linejoin="round"/>';
    h += '<path d="M46 104 L154 104 L154 132 L46 132 Z" fill="' + c[1] + '"/><path d="M11 60 L37 70 L33 84 L7 75 Z" fill="' + c[1] + '"/><path d="M189 60 L163 70 L167 84 L193 75 Z" fill="' + c[1] + '"/>';
    h += '<path d="M60 12 Q100 34 140 12 Q100 46 60 12 Z" fill="' + c[1] + '" stroke="#06101a" stroke-width="2"/>';
    h += t ? txt(100, 87, t.short.toUpperCase(), tc, fit(t.short, 100, 21)) : txt(100, 86, 'YOUR NAME HERE', tc, 12);
    if (co) h += txt(100, 125, co.short.toUpperCase(), tc2, fit(co.short, 100, 17));
    const m = ['m1', 'm2', 'm3'].map(s).filter(Boolean);
    if (m[0]) h += txt(100, 150, m[0].short, tc, fit(m[0].short, 96, 12));
    if (m[1]) h += txt(100, 166, m[1].short, tc, fit(m[1].short, 96, 12));
    if (m[2]) h += txt(100, 60, m[2].short, tc, fit(m[2].short, 80, 11));
    return h + '</svg>';
  }
  // a sponsor's advertising board: name and slogan in their colours; the story behind them is in the pop-out
  function board(sp, mini) {
    return '<div class="mg-board' + (mini ? ' mini' : '') + (sp.name.length > 24 ? ' long' : '') + '" style="--c1:' + sp.col[0] + ';--c2:' + sp.col[1] + ';--t:' + (light(sp.col[0]) ? '#101c22' : '#fff') + '"' + tipAttr(sp.sector.charAt(0).toUpperCase() + sp.sector.slice(1) + '. ' + sp.blurb + ' Slogan: "' + sp.en + '".', sp.name) + '><b>' + esc(mini ? sp.short : sp.name) + '</b>' + (mini ? '' : '<i>"' + esc(sp.nl) + '"</i>') + '</div>';
  }
  MG.ui = { $, esc, dot, meter, btn, seg, pips, ic, info, tipAttr, board, typeName, formWord, moraleWord, satWord, potText, traits, jersey };
  function toast(msg) { const t = document.createElement('div'); t.className = 'mg-toast'; t.textContent = msg; $('mg').appendChild(t); setTimeout(() => t.remove(), 3200); }
  MG.toast = toast;

  // ---------- rider card ----------
  const KEYSTAT = MG.KEYSTAT = { S: ['top', 'thr', 'rec', 'acc'], R: ['thr', 'top', 'stam', 'tt'] };
  // what each number does on the track, from the engine's own rules and from 720 test races (which races it decides)
  const STAT_TIP = MG.STAT_TIP = {
    top: 'His speed in a full sprint (64 to 75 km/h). The biggest single number for a sprinter: sprints, the flying lap, the scratch, and the points race for a roller.',
    acc: 'How hard he can jump. Decides who gets the gap in a sprint, in the scratch and when a move goes.',
    thr: 'Threshold: the pace he can hold without going into the red. The roller\'s key number. Decides points races, eliminations and long attacks.',
    sprEnd: 'How long a full sprint lasts before he blows (5 to 13 seconds). Counts most in the flying lap and long sprints.',
    rec: 'How fast the red clears after an effort (30 seconds down to 12). Lets him go again for the next sprint or the next move. Big in the Madison.',
    stam: 'The size of his tank for a night: 7 to 17 minutes flat out at threshold. Counts in long Madisons.',
    resil: 'How much tiredness he carries from race to race and night to night.',
    draft: 'How much he saves sitting in a wheel (28 to 40%).',
    hand: 'Bike handling: fewer crashes, and more speed from a dive off the banking. Counts in the eliminations and the scratch.',
    sling: 'Hand sling: a wider timing window, so more good and perfect changes. Counts most when you ride the races yourself.',
    tt: 'Time trial: less drag riding alone, up to about 3% more speed. The flying lap, the 500 m, and staying away when a move goes.'
  };
  function statRow(G, r, k, v, rel, extra) {
    const key = KEYSTAT[r.type].includes(k);
    return '<div class="mg-stat' + (key ? ' key' : '') + '"><span' + tipAttr(STAT_TIP[k] + (key ? ' One of the four numbers that matter most for a ' + (r.type === 'S' ? 'sprinter.' : 'roller.') : ''), MG.STAT_NAMES[k]) + '>' + MG.STAT_NAMES[k] + '</span><b>' + Math.round(v) + '</b>' + (extra || meter(rel, 'blue')) + '</div>';
  }
  MG.ui.statRow = statRow;
  const relOf = (r, k, v) => clamp((v - (CFG.MID[r.type][k][0] - 14)) / 28 * 100, 3, 100);
  MG.ui.relOf = relOf;
  function statBars(G, r, keys) {
    let h = '';
    const order = KEYSTAT[r.type].concat(MG.STATS.filter(k => !KEYSTAT[r.type].includes(k)));
    for (const k of keys || order) { if (k === 'derny') continue; const v = r.stats[k]; h += statRow(G, r, k, v, relOf(r, k, v)); }
    return h;
  }
  function riderCard(G, r, o) {
    o = o || {}; const rate = Math.round(ov(r)), mine = r.team === 'P';
    let h = '<div class="mg-card' + (o.pick ? ' pk' : '') + (o.sel ? ' sel' : '') + '"' + (o.pick ? ' role="button" tabindex="0" data-a="' + o.pick + '" data-id="' + r.id + '"' : '') + '>';
    h += '<div class="rc-top"><div class="rc-type ' + r.type + '"' + tipAttr(r.type === 'S' ? 'Wins sprints, eliminations and the flying lap. Top speed matters most.' : 'Holds the pace, takes laps, rides the points race. Threshold matters most.', typeName(r.type)) + '>' + r.type + '</div><div style="min-width:0"><h4>' + esc(rname(r)) + '</h4><div class="sub">' + r.age + ' · ' + (D.NAT_NAME[r.nat] || r.nat) + (r.inj ? ' · <span class="neg b">hurt, ' + r.inj + ' night' + (r.inj > 1 ? 's' : '') + '</span>' : '') + '</div></div>';
    h += '<div class="rc-ov" style="--v:' + clamp((ov(r) - 52) / 28 * 100, 4, 100) + '"' + tipAttr('68 is an average professional. The best pairs are in the mid seventies.', 'Rating') + '>' + rate + '</div></div>';
    h += '<div>' + traits(r) + '</div>';
    h += '<div class="rc-bars">' + statBars(G, r) + '</div>';
    h += '<div class="rc-facts"><div' + tipAttr('Paid every meeting.' + (o.ask ? ' Signing-on is one and a half times this.' : ''), o.ask ? 'He asks' : 'Wage') + '><small>' + (o.ask ? 'Asks' : 'Wage') + '</small><b>' + eur(o.ask || r.wage) + '</b></div><div' + tipAttr(staffLvl(G, 'scout') || r.age >= 28 ? 'The rating he can reach with training.' : 'How good can he become? Hire a scout to find out.', 'Potential') + '><small>Could be</small><b>' + potText(G, r) + '</b></div><div' + tipAttr('Popular riders bring start money and supporters.', 'Crowd appeal') + '><small>Appeal</small><b>' + r.pop + '</b></div>';
    if (mine) h += '<div><small>Contract</small><b>' + (r.renew ? '<span class="neg">ended</span>' : r.years + (r.years === 1 ? ' yr' : ' yrs')) + '</b></div><div' + tipAttr('Mood shifts his numbers by up to a point either way. Results, money and how you treat him move it.', 'Mood') + '><small>Mood</small><b>' + moraleWord(r.morale) + '</b></div><div' + tipAttr('Form shifts his numbers by up to 1.2. Sharpen to peak; building work leaves him flat.', 'Form') + '><small>Form</small><b>' + formWord(r.form) + '</b></div>';
    h += '</div>';
    if (o.foot) h += o.foot;
    return h + '</div>';
  }
  MG.ui.riderCard = riderCard;

  // ---------- title and new career ----------
  function scrTitle() {
    const sv = MG.load();
    let h = '<div class="mg-title"><div class="mg-hero" style="width:100%"><div class="eyebrow">London · Rotterdam · Bremen · Berlin · Copenhagen · Ghent</div><h1 style="font:700 clamp(54px,11vw,112px)/.86 var(--disp);text-transform:uppercase;margin:0">Six-Day <b style="color:var(--boards)">Manager</b></h1><div class="lede" style="color:#d7e6e6;font-size:18px">Two riders. One winter. A name on the jersey to keep happy.</div>';
    h += '<div class="mg-row">' + (sv ? btn('continue', ic('play') + ' Carry on · ' + esc(MG.teamName(sv)) + ', winter ' + sv.season, { cls: 'go' }) : '') + btn('new', sv ? 'New team' : ic('play') + ' Start a team', { cls: sv ? '' : 'go' }) + (MG.ride && MG.ride.ok() && !MG.APP ? btn('exit', 'Racing game') : '') + btn('saveMove', 'Move a save', { cls: 'quiet', tip: 'Copy your career out of this copy of the game, or bring one in from another (the Claude artifact and the GitHub page keep separate saves).' }) + '</div>';
    if (UI.move) {
      const txt = MG.saveText();
      h += '<div class="mg-p" style="margin-top:12px;text-align:left"><div class="mg-row between"><h3 style="margin:0">Move a save</h3>' + btn('saveMove', 'Close', { cls: 'sm quiet' }) + '</div>';
      h += '<div class="mg-cols"><div><p class="small"><b>Take it out.</b> Copy all of this text, then open the other copy of the game and paste it under "Bring it in".</p>' + (txt ? '<textarea id="mgExport" readonly rows="5" style="width:100%;font:11px monospace">' + esc(txt) + '</textarea><div class="mg-row">' + btn('saveCopy', 'Copy', { cls: 'sm' }) + btn('saveFile', 'Download as a file', { cls: 'sm quiet' }) + '</div>' : '<p class="dim small">There is no saved career in this copy.</p>') + '</div>';
      h += '<div><p class="small"><b>Bring it in.</b> Paste the text here, or open a saved file. It replaces any career saved in this copy.</p><textarea id="mgImport" rows="5" style="width:100%;font:11px monospace" placeholder="Paste the saved career here"></textarea><div class="mg-row">' + btn('saveIn', 'Load this career', { cls: 'sm go' }) + '<label class="mg-btn sm quiet" style="cursor:pointer">Open a file<input type="file" accept=".json,.txt,application/json,text/plain" data-c="saveOpen" hidden></label></div></div></div></div>';
    }
    h += '</div>';
    h += '<div class="mg-row"><span class="mg-tag blue">' + ic('play', 13) + ' Watch every race</span><span class="mg-tag blue">' + ic('flash', 13) + ' Or skip to the result</span><span class="mg-tag blue">' + ic('bike', 13) + ' Or ride it yourself</span>' + info('Every result comes from a real race on the game\'s own engine, with your riders in it.', 'Real races') + '</div></div>';
    return h;
  }
  function scrSetup() {
    const G = UI.G, st = UI.setup, steps = ['You', 'Sprinter', 'Roller', 'Sponsor'];
    let h = '<div class="mg-wrap"><div class="mg-steps">' + steps.map((s, i) => '<span class="' + (i === st.step ? 'on' : i < st.step ? 'done' : '') + '">' + (i + 1) + ' · ' + s + '</span>').join('') + '</div>';
    if (st.step === 0) {
      h += '<div class="mg-p"><h2>Who runs this team?</h2><p><input type="text" id="mgName" maxlength="24" placeholder="Your name" aria-label="Your name" value="' + esc(st.name) + '"></p><h3 style="margin-top:16px">How hard a winter?</h3><div class="mg-grid">';
      for (const d of [['easy', 'Kermis', 'Softer field · €25,000 extra'], ['normal', 'Zesdaagse', 'The winter as intended'], ['hard', 'De Blauwe Trein', 'Stronger rivals · tighter bank']])
        h += '<div class="mg-card pk' + (st.diff === d[0] ? ' sel' : '') + '" role="button" tabindex="0" data-a="diff" data-v="' + d[0] + '"><h4>' + d[1] + '</h4><div class="sub">' + d[2] + '</div></div>';
      h += '</div><div class="mg-row end" style="margin-top:14px">' + btn('setupNext', 'Pick a sprinter ▸', { cls: 'go' }) + '</div></div>';
    } else if (st.step === 1 || st.step === 2) {
      const type = st.step === 1 ? 'S' : 'R';
      h += '<div class="mg-p"><h2>Pick your ' + (type === 'S' ? 'sprinter' : 'roller') + info('A youngster with a future, a solid professional, and an old name on the way down. Hover over anything on a card for more.', 'Three will sign') + '</h2><div class="mg-grid">';
      G.setup[type].forEach((id, i) => { const r = G.riders[id]; h += riderCard(G, r, { pick: 'pickRider', sel: st[type] === id, foot: '<div class="mg-row between"><span class="mg-tag gold">' + ['The prospect', 'The professional', 'The old name'][i] + '</span><span class="small dim">signing-on ' + eur(r.wage * 0.5) + '</span></div>' }); });
      h += '</div><div class="mg-row between" style="margin-top:14px">' + btn('setupBack', '◂ Back') + btn('setupNext', type === 'S' ? 'Pick a roller ▸' : 'Find a sponsor ▸', { cls: 'go', off: !st[type] }) + '</div></div>';
    } else {
      h += '<div class="mg-p"><h2>First name on the jersey' + info('Each pays a retainer every meeting, and a bonus when its wish for the meeting comes true. Bigger firms come when the team has a reputation.', 'Sponsors') + '</h2><div class="mg-grid">';
      G.setup.sponsors.forEach((o, i) => { h += offerCard(G, o, { pick: 'pickSponsor', i, sel: st.sp === i }); });
      h += '</div><div class="mg-row between" style="margin-top:14px">' + btn('setupBack', '◂ Back') + btn('setupDone', 'Sign and open the office ▸', { cls: 'go', off: st.sp == null }) + '</div></div>';
    }
    return h + '</div>';
  }
  const STYLE = { steady: ['Steady', 'The best retainer every meeting, and a small bonus.'], bonus: ['Bonus deal', 'A lower retainer, and a big bonus whenever the wish comes true.'], upfront: ['Cash up front', 'Money now, less over the deal.'] };
  function styleTip(o) {
    if (o.style !== 'upfront') return STYLE[o.style][1];
    const steady = Math.round(o.fee / 0.65 / 100) * 100, a = o.upfront + o.fee * 12, b = steady * 12;
    return eur(o.upfront) + ' on signing, then ' + eur(o.fee) + ' a meeting where a steady deal from them would pay about ' + eur(steady) + ', and a smaller bonus. Locked for two seasons, so no better terms as your reputation grows. Over the two seasons: about ' + eur(a) + ' against ' + eur(b) + '. Worth it when you need the cash now.';
  }
  // ---------- sponsor markets ----------
  const MKT_NAME = { BEL: 'Belgium', NED: 'Netherlands', GER: 'Germany', GBR: 'Britain', DEN: 'Denmark' }, MKT_RANK = ['primary', 'secondary', 'tertiary'];
  const mktCities = nat => D.CITIES.filter(c => c.nat === nat).map(c => c.name);
  MG.ui.wishWhere = sp => { const ms = (sp.markets || ['BEL']).slice(0, 3); return 'Every meeting · ' + ms.map((n, i) => '+' + Math.round((MG.MKT_W[i] - 1) * 100) + '% ' + mktCities(n).join('/')).join(', '); };
  MG.ui.mktChips = sp => { const ms = sp.markets || ['BEL']; return '<span class="mg-tag"' + tipAttr('Where the firm is from. ' + (ms.length > 1 ? 'A bigger firm: it pays extra for results wherever it sells.' : 'A local firm: results count everywhere, but most at home.'), 'Home') + '>' + esc(sp.city || 'Ghent') + '</span>' + ms.map((n, i) => '<span class="mg-tag ' + (i === 0 ? 'gold' : '') + '"' + tipAttr((MKT_RANK[i] || 'other') + ' market: ' + (mktCities(n).join(' and ') || 'no meeting') + '. Their wish is judged at every meeting, but here the bonus and their mood count +' + Math.round((MG.MKT_W[i] - 1) * 100) + '%.', MKT_NAME[n] || n) + '>' + n + (i === 0 ? ' ★' : '') + '</span>').join(''); };
  function offerCard(G, o, x) {
    x = x || {}; const sp = spOf(o.sid), kind = o.kind === 'minor' ? 'Small sponsor' : MG.SLOTS[o.kind];
    let h = '<div class="mg-card' + (x.pick ? ' pk' : '') + (x.sel ? ' sel' : '') + '"' + (x.pick ? ' role="button" tabindex="0" data-a="' + x.pick + '" data-i="' + x.i + '"' : '') + '>' + board(sp);
    h += '<div class="mg-row between"><div class="mg-fee">' + eur(o.fee) + ' <small>a meeting</small></div><div><span class="mg-tag">' + kind + '</span>' + (o.renew ? '<span class="mg-tag green">renewal</span>' : '') + '</div></div>';
    h += '<div><span class="mg-tag blue"' + tipAttr(styleTip(o), STYLE[o.style][0]) + '>' + STYLE[o.style][0] + '</span><span class="mg-tag">' + o.years + ' season' + (o.years > 1 ? 's' : '') + '</span>' + MG.ui.mktChips(sp) + (o.upfront ? '<span class="mg-tag green">+' + eur(o.upfront) + ' on signing</span>' : '') + '</div>';
    h += '<div class="mg-row nowrap" style="align-items:flex-start"' + tipAttr('Judged over the six nights of every meeting. Granted: the bonus is paid and they are pleased. Missed: a little less pleased. In their markets the bonus and the mood swing are bigger, so aim for those meetings to win them over.', 'Their wish') + '><span style="color:var(--amber);flex:none;margin-top:2px">' + ic('target', 18) + '</span><div><div class="small dim" style="text-transform:uppercase;letter-spacing:.08em;font-size:10.5px">' + MG.ui.wishWhere(sp) + '</div><div class="small">' + esc(MG.goalText(o.goal)) + '</div><div class="small dim">bonus ' + eur(o.bonus) + ' each time</div></div></div>';
    if (x.foot) h += x.foot;
    return h + '</div>';
  }
  MG.ui.offerCard = offerCard;

  // ---------- the office (between meetings) ----------
  const TABS = [['office', 'Office'], ['plan', 'Season plan', 'table'], ['squad', 'Squad'], ['training', 'Training', 'flash'], ['sponsors', 'Sponsors', 'jersey'], ['staff', 'Staff & base'], ['market', 'Riders'], ['table', 'Standings'], ['money', 'Money']];
  function pipsFor(G) {
    const p = {};
    if (squad(G).some(r => r.renew) || MG.shortHanded(G)) p.squad = '!';
    if (['title', 'co', 'minor'].some(k => MG.freeSlot(G, k) && G.offers.some(o => o.kind === k))) p.sponsors = G.offers.length;
    if (G.card && !G.card.done) p.office = '!';
    return p;
  }
  function scrHub() {
    const G = UI.G, pp = pipsFor(G);
    MG.tidyPlan(G); for (const r of squad(G)) { const t = MG.splan(G, r.id).train[G.mi]; if (t) r.train = t; }
    if (G.phase === 'preseason') { const bad = [0, 1, 2, 3, 4, 5].some(m => MG.planIssue(G, m)) || squad(G).some(r => MG.verdict(G, r.id).ok === false); if (bad) pp.plan = '!'; }
    const tabs = TABS.map(t => '<button data-a="tab" data-v="' + t[0] + '"' + (UI.tab === t[0] ? ' class="on"' : '') + '>' + ic(t[2] || t[0]) + t[1] + (pp[t[0]] ? '<span class="pip">' + pp[t[0]] + '</span>' : '') + '</button>').join('');
    return { tabs, body: '<div class="mg-wrap">' + ({ office: G.phase === 'preseason' ? tabPreseason : tabOffice, plan: tabPlan, squad: tabSquad, training: tabTraining, sponsors: tabSponsors, staff: tabStaff, market: tabMarket, table: tabTable, money: tabMoney }[UI.tab] || tabOffice)(G) + '</div>' };
  }
  function cardHtml(G) {
    const c = G.card; if (!c) return '';
    const card = MG.cardOf(c.id), ctx = c.ctx;
    let h = '<div class="mg-p mg-dilemma"><h3>Something has come up</h3><div class="mg-mid">' + esc(MG.fill(G, card.title, ctx)) + '</div><div class="q">' + esc(MG.fill(G, card.text, ctx)) + '</div>';
    if (c.done) h += '<div class="res">' + esc(c.done.text) + '</div>' + (c.done.res.length ? '<div>' + c.done.res.map(x => '<span class="mg-tag ' + (/−|down|displeased|more tired/.test(x) ? 'red' : 'green') + '">' + esc(x) + '</span>').join('') + '</div>' : '');
    else h += '<div class="choices">' + card.opts.map((o, i) => btn('card', esc(MG.fill(G, o.l, ctx)), { d: { i } })).join('') + '</div>';
    return h + '</div>';
  }
  MG.ui.cardHtml = cardHtml;
  function newsHtml(G, n) { return '<div class="mg-news">' + (G.news.slice(0, n).map(x => '<div class="' + x.k + '">' + esc(x.t) + '</div>').join('') || '<div>Nothing yet.</div>') + '</div>'; }
  function nightSteps(G) { return '<div class="mg-steps">' + D.CITIES.map((c, i) => '<span class="' + (i === G.mi ? 'on' : i < G.mi ? 'done' : '') + '"' + tipAttr(c.race + ' · ' + c.month + (c.purse !== 1 ? ' · prize fund ×' + c.purse : '') + (c.series > 1 ? ' · series points ×' + c.series : ''), c.name) + '>' + c.name + '</span>').join('') + '</div>'; }
  function tabOffice(G) {
    const city = D.CITIES[G.mi], why = MG.ready(G), pend = G.card && !G.card.done, L = MG.lineup(G), sh = MG.shortHanded(G);
    let h = '<div class="mg-hero"><div class="eyebrow">Winter ' + G.season + ' · meeting ' + (G.mi + 1) + ' of 6 · ' + city.month + '</div><h2>' + esc(city.race) + '</h2><div class="quote">' + esc(city.colour) + '</div>';
    h += '<div><span class="mg-tag gold"' + tipAttr('Prize money here against a normal meeting.', 'Prize fund') + '>Prizes ×' + city.purse + '</span>' + (city.series > 1 ? '<span class="mg-tag gold">Series points ×' + city.series + '</span>' : '') + '<span class="mg-tag green"' + tipAttr('Paid by the organiser on arrival. Grows with reputation, crowd appeal and riders racing at home.', 'Start money') + '>Start money ' + eur(MG.startMoney(G)) + '</span><span class="mg-tag red">Travel ' + eur(Math.round(city.travel * (1 - 0.15 * G.fac.camper))) + '</span></div>';
    h += '<div class="mg-row">' + btn('travel', 'Travel to ' + city.name + ' ▸', { cls: 'go', off: !!why || pend }) + (why ? '<span class="mg-tag red">' + esc(why) + '</span>' : pend ? '<span class="mg-tag gold">Something has come up below</span>' : '') + '</div>' + nightSteps(G) + '</div>';
    h += '<div class="mg-cols"><div class="mg-stack">' + cardHtml(G);
    const empty = ['title', 'co', 'm1', 'm2', 'm3'].filter(s => !G.sponsors[s]).length, need = squad(G).some(r => r.renew);
    const row = (tab, st, title, sub) => '<button data-a="tab" data-v="' + tab + '"><span class="st ' + st + '">' + (st === '' ? '✓' : '!') + '</span><span><b>' + title + '</b><br><small>' + sub + '</small></span><span class="dim">▸</span></button>';
    h += '<div class="mg-p"><h3>Before you travel</h3><div class="mg-check">';
    h += row('sponsors', empty ? (G.offers.length ? 'warn' : '') : '', 'Jersey: ' + (5 - empty) + ' of 5 places sold', empty ? (G.offers.length ? G.offers.length + ' offer' + (G.offers.length > 1 ? 's' : '') + ' waiting' : 'No offers yet') : 'Full house');
    h += row('squad', need || sh ? 'bad' : '', sh ? (sh === 2 ? 'No riders' : 'One rider short') : need ? 'A contract has ended' : 'Pair: ' + esc(L.S.last) + ' / ' + esc(L.R.last), sh ? 'A local amateur will stand in' : 'Training: ' + squad(G).map(r => esc(r.last) + ' ' + MG.TRAIN[MG.planOf(r) && r.train || 'sharpen'].name.toLowerCase()).join(', '));
    if (G.seasonGoal && G.sponsors.title) h += row('table', '', 'Target: top ' + G.seasonGoal.pos + ' in the series', esc(spOf(G.sponsors.title.sid).owner.split(',')[0]) + ' pays ' + eur(G.seasonGoal.bonus) + ' if you make it');
    if (G.cash < 0) h += row('money', 'bad', 'Overdrawn', 'The bank closes the team at ' + eur(CFG.foldAt));
    h += '</div></div>';
    if (G.lastReport) h += '<div class="mg-p"><h3>Last meeting</h3><div class="mg-row between"><div><span class="mg-big">' + ord(G.lastReport.pos) + '</span> <span class="dim">' + esc(G.lastReport.race) + '</span></div><div><span class="mg-tag ' + (G.lastReport.net >= 0 ? 'green' : 'red') + '">' + (G.lastReport.net >= 0 ? '+' : '') + eur(G.lastReport.net) + '</span><span class="mg-tag gold">' + G.lastReport.seriesPts + ' series pts</span>' + btn('showReport', 'Accounts', { cls: 'sm' }) + '</div></div>' + G.lastReport.lines.map(l => '<p class="neg small" style="margin-top:6px">' + esc(l) + '</p>').join('') + '</div>';
    h += '<div class="mg-p"><h3>Winter series</h3>' + seriesTable(G, 6) + '</div></div>';
    h += '<div class="mg-stack"><div class="mg-p"><div class="mg-row nowrap" style="align-items:center;gap:14px">' + jersey(G, 130) + '<div style="min-width:0;flex:1"><div class="mg-mid">' + esc(MG.teamName(G)) + '</div><div class="small dim" style="margin-bottom:8px">' + (L.S ? esc(L.S.last) : '—') + ' / ' + (L.R ? esc(L.R.last) : '—') + '</div>';
    h += '<div class="small dim">Reputation' + info('Decides which sponsors and riders will talk to you. It follows your results.', 'Reputation') + '</div>' + meter(G.rep, 'blue') + '<div class="small dim" style="margin-top:6px">Pair\'s understanding' + info('Grows every night the two ride together. Makes their hand slings surer.', 'Understanding') + '</div>' + meter(L.S && L.R ? MG.chem(G) : 0, 'blue') + '</div></div></div>';
    h += '<div class="mg-p mg-paper"><div class="mast">De Pistekrant<small>all the news from the boards</small></div>' + newsHtml(G, 6) + '</div></div></div>';
    return h;
  }
  function tabPreseason(G) {
    MG.tidyPlan(G);
    const sq = squad(G), empty = ['title', 'co', 'm1', 'm2', 'm3'].filter(s => !G.sponsors[s]).length, need = sq.some(r => r.renew);
    const issues = D.CITIES.map((c, m) => MG.planIssue(G, m)).filter(Boolean), vs = sq.map(r => [r, MG.verdict(G, r.id)]), miss = vs.filter(x => x[1].ok === false), noT = sq.filter(r => !MG.splan(G, r.id).target.some(Boolean));
    const why = need ? 'A rider is out of contract' : issues[0] || '';
    let h = '<div class="mg-hero"><div class="eyebrow">Pre-season · winter ' + G.season + '</div><h2>Plan the winter</h2><div class="quote">Sign your riders now: the squad is fixed once the winter starts. Then choose where each man rides and where he should peak.</div>';
    h += '<div><span class="mg-tag ' + (sq.length >= 4 ? 'green' : 'gold') + '">Squad ' + sq.length + ' / 4</span><span class="mg-tag">Six meetings, London to Ghent</span></div>';
    h += '<div class="mg-row">' + btn('startWinter', 'Start the winter: to ' + D.CITIES[G.mi].name + ' ▸', { cls: 'go', off: !!why, tip: 'Locks the squad until the next pre-season.' }) + (why ? '<span class="mg-tag red">' + esc(why) + '</span>' : '') + '</div>' + nightSteps(G) + '</div>';
    const row = (tab, st, title, sub) => '<button data-a="tab" data-v="' + tab + '"><span class="st ' + st + '">' + (st === '' ? '✓' : '!') + '</span><span><b>' + title + '</b><br><small>' + sub + '</small></span><span class="dim">▸</span></button>';
    h += '<div class="mg-cols"><div class="mg-stack"><div class="mg-p"><h3>Pre-season checklist</h3><div class="mg-check">';
    h += row('market', sq.length < 4 ? 'warn' : '', 'Squad: ' + sq.length + ' of 4', sq.length < 4 ? 'The signing window is open. It shuts when the winter starts.' : 'Full. Releases are only possible now.');
    if (need) h += row('squad', 'bad', 'A contract has ended', 'Renew him or let him go');
    h += row('plan', issues.length ? 'bad' : miss.length || noT.length ? 'warn' : '', 'Season plan', issues.length ? esc(issues[0]) : miss.length ? esc(miss[0][0].last) + ': ' + esc(miss[0][1].text) : noT.length ? noT.length + ' rider' + (noT.length > 1 ? 's have' : ' has') + ' no target meeting' : 'Every rider peaks where you want him');
    h += row('training', '', 'Long-term development', sq.map(r => esc(r.last) + ': ' + (MG.DEV[MG.planOf(r).id] || { name: 'custom' }).name.toLowerCase()).join(', '));
    h += row('sponsors', empty ? 'warn' : '', 'Jersey: ' + (5 - empty) + ' of 5 places sold', G.offers.length ? G.offers.length + ' offer' + (G.offers.length > 1 ? 's' : '') + ' waiting' : 'No offers yet');
    h += '</div></div></div><div class="mg-stack"><div class="mg-p"><h3>Who peaks where' + info('Built from the season plan. Change it on the Season plan tab.', 'Peaks') + '</h3>' + (sq.map(r => { const fc = MG.forecast(G, r.id), pk = fc.map((x, m) => x.ph === 'peak' ? D.CITIES[m].name : null).filter(Boolean), v = MG.verdict(G, r.id); return '<div class="mg-row between" style="margin:6px 0"><span><span class="rc-type ' + r.type + '" style="display:inline-grid;width:20px;height:20px;font-size:13px;border-radius:5px;vertical-align:-3px;margin-right:6px">' + r.type + '</span><b>' + esc(r.last) + '</b></span><span><span class="mg-tag gold">' + (pk.length ? 'Peak: ' + pk.join(', ') : 'No peak') + '</span><span class="mg-tag ' + (v.ok === true ? 'green' : v.ok === false ? 'red' : '') + '">' + esc(v.text) + '</span></span></div>'; }).join('') || '<p class="dim">No riders yet.</p>') + '</div>';
    h += '<div class="mg-p mg-paper"><div class="mast">De Pistekrant<small>all the news from the boards</small></div>' + newsHtml(G, 4) + '</div></div></div>';
    return h;
  }
  function seriesTable(G, n) {
    const tb = MG.seriesTable(G); let h = '<div class="mg-scroll"><table><tr><th>#</th><th>Team</th><th class="n">Points</th></tr>';
    tb.forEach((x, i) => { const t = MG.teamInfo(G, x.id); if (n && i >= n && x.id !== 'P') return; h += '<tr class="' + (x.id === 'P' ? 'me' : '') + '"><td>' + (i + 1) + '</td><td class="t"' + (t.line ? tipAttr(t.line, t.name) : '') + '>' + dot(t.col) + esc(t.short) + '</td><td class="n">' + x.pts + '</td></tr>'; });
    return h + '</table></div>';
  }
  MG.ui.seriesTable = seriesTable;
    // ---------- the season planner ----------
  const LINE_COL = ['#d9a865', '#39b9f2', '#3fd08f', '#e46ee1'];
  const PH_LAB = { peak: 'Peak', trough: 'Trough', build: '' };
  const GOAL_OPTS = [['overall', 'Win the overall'], ['points', 'Sprint for points'], ['jersey', 'Show the jersey'], ['allin:madison', 'All in: Madisons'], ['allin:points', 'All in: points race'], ['allin:elim', 'All in: elimination'], ['allin:teamelim', 'All in: team elimination'], ['allin:scratch', 'All in: scratch'], ['allin:flying', 'All in: flying lap'], ['allin:tt500', 'All in: 500 m']];
  const BLOCK_SHORT = { rest: 'Rest', sharpen: 'Sharpen', develop: 'Develop' };
  function formChart(G, rows) {
    const W = 640, H = 190, x0 = 54, x1 = W - 20, y = f => 20 + (2.8 - f) / 5.6 * (H - 50), X = m => x0 + (x1 - x0) * m / 5;
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="mg-chart" role="img" aria-label="Form forecast for the winter">';
    for (const [f, l] of [[2.5, 'Peak'], [0, 'Normal'], [-2, 'Trough']]) s += '<line x1="' + x0 + '" x2="' + x1 + '" y1="' + y(f) + '" y2="' + y(f) + '" class="' + (f === 0 ? 'mid' : 'grid') + '"/><text x="' + (x0 - 8) + '" y="' + (y(f) + 4) + '" text-anchor="end" class="ax">' + l + '</text>';
    D.CITIES.forEach((c, m) => { s += '<text x="' + X(m) + '" y="' + (H - 8) + '" text-anchor="middle" class="ax' + (m === G.mi ? ' now' : '') + '">' + c.name + '</text>'; if (m === G.mi) s += '<rect x="' + (X(m) - 34) + '" y="10" width="68" height="' + (H - 34) + '" rx="6" class="nowband"/>'; });
    rows.forEach((row, i) => {
      const col = LINE_COL[i % 4], pts = row.fc.map((x, m) => [X(m), y(x.form || 0), x]);
      s += '<polyline fill="none" stroke="' + col + '" stroke-width="2.5" stroke-linejoin="round" points="' + pts.map(p => p[0] + ',' + p[1]).join(' ') + '"' + (row.dim ? ' opacity=".35"' : '') + '/>';
      pts.forEach(([px, py, x], m) => {
        const rides = x.past ? x.rode > 0 : x.race;
        if (x.ph === 'peak') s += '<circle cx="' + px + '" cy="' + py + '" r="8" fill="' + col + '" stroke="#fff" stroke-width="2"/>';
        else if (x.ph === 'trough') s += '<circle cx="' + px + '" cy="' + py + '" r="6" fill="#050c10" stroke="#f04a4a" stroke-width="2.5"/>';
        else s += '<circle cx="' + px + '" cy="' + py + '" r="' + (rides ? 4.5 : 3) + '" fill="' + (rides ? col : '#050c10') + '" stroke="' + col + '" stroke-width="2"/>';
        if (row.plan.target[m]) s += '<text x="' + px + '" y="' + (py - 13) + '" text-anchor="middle" class="star" fill="' + col + '">★</text>';
      });
    });
    return s + '</svg>';
  }
  function tabPlan(G) {
    MG.tidyPlan(G);
    const sq = squad(G).sort((a, b) => (a.type < b.type ? 1 : -1)), rows = sq.map(r => ({ r, plan: MG.splan(G, r.id), fc: MG.forecast(G, r.id), v: MG.verdict(G, r.id) }));
    const locked = m => m < G.mi || (G.mt && m <= G.mi);
    let h = '<div class="mg-p"><div class="mg-row between"><h3 style="margin:0">The winter plan' + info('Each rider builds towards a peak. Training blocks build him slowly (develop 12, sharpen 20, rest nothing); racing builds him fastest (36 for a full meeting). His summer sets where he starts. When the build is full he peaks for one meeting, then drops into a trough for the next, then builds again; a second peak in the same winter is smaller. Race a man too much before his target and he peaks too early. The other teams plan too, with squads of three or four bought on a budget. Mark the meetings he is aiming at with a star, choose where he rides, and watch the line.', 'Form, peaks and troughs') + '</h3><span class="small dim">● rides · ○ sits out · ★ target · big dot peak · red ring trough</span></div>';
    h += '<div class="mg-chartwrap">' + formChart(G, rows) + '</div><div class="mg-row" style="margin-top:6px">' + rows.map((x, i) => '<span class="mg-tag"><span class="mg-dot" style="background:' + LINE_COL[i % 4] + '"></span>' + esc(x.r.last) + '</span>').join('') + '</div></div>';
    h += '<div class="mg-p"><div class="mg-scroll"><table class="planner"><tr><th></th><th class="c su"' + tipAttr('How he spends the summer before the winter. Road racing: he arrives sharp (a peak in Rotterdam is possible) but tired for London, and gets no development. Base miles: a development block, and he arrives building. Summer off: fresh in mind, but he starts from scratch.', 'The summer') + '>Summer</th>' + D.CITIES.map((c, m) => '<th class="c' + (m === G.mi ? ' now' : '') + '"' + tipAttr(c.race + ' · ' + c.month + (c.series > 1 ? ' · series points ×1.5' : ''), c.name) + '>' + c.name + '</th>').join('') + '</tr>';
    rows.forEach((x, i) => {
      const r = x.r, p = x.plan;
      h += '<tr class="who"><td colspan="8"><div class="mg-row between"><span><span class="mg-dot" style="background:' + LINE_COL[i % 4] + '"></span><span class="rc-type ' + r.type + '" style="display:inline-grid;width:20px;height:20px;font-size:13px;border-radius:5px;vertical-align:-3px;margin-right:6px">' + r.type + '</span><b>' + esc(rname(r)) + '</b> <span class="small dim">' + Math.round(ov(r)) + ' · ' + r.age + '</span></span><span class="mg-row"><span class="mg-tag ' + (x.v.ok === true ? 'green' : x.v.ok === false ? 'red' : '') + '">' + esc(x.v.text) + '</span>' + btn('spAuto', 'Plan it for me', { cls: 'sm', d: { id: r.id }, tip: 'Finds the meetings he should ride so that he peaks at his starred targets, riding as much as that allows.' }) + '</span></div></td></tr>';
      const cell = (m, inner) => '<td class="c' + (m === G.mi ? ' now' : '') + (locked(m) ? ' past' : '') + '">' + inner + '</td>';
      const suLock = G.mi > 0 || !!G.mt, SU = { race: 'Road racing', base: 'Base miles', off: 'Summer off' }, blank = '<td class="c su"></td>';
      h += '<tr><th class="rl">Rides</th>' + blank + x.fc.map((f, m) => cell(m, locked(m) ? (f.rode ? '<span class="pk on">●</span>' : r.outAt === m ? '<span class="small neg">hurt</span>' : '<span class="pk">○</span>') : r.outAt === m ? '<span class="small neg"' + tipAttr('Still hurt from a fall: he cannot ride here.', 'Injured') + '>hurt</span>' : '<button class="pk' + (p.race[m] ? ' on' : '') + '" data-a="spRace" data-id="' + r.id + '" data-m="' + m + '" aria-label="Rides at ' + D.CITIES[m].name + '">' + (p.race[m] ? '●' : '○') + '</button>')).join('') + '</tr>';
      h += '<tr><th class="rl"' + tipAttr('The training block in the week before each meeting. Develop builds his stats (and his form slowly); sharpen builds his form fastest; rest freshens him and lifts his mood.', 'Block before') + '>Block</th><td class="c su">' + (suLock ? '<span class="small dim">' + SU[p.summer || 'base'] + '</span>' : '<button class="blk su-' + (p.summer || 'base') + '" data-a="spSummer" data-id="' + r.id + '">' + SU[p.summer || 'base'] + '</button>') + '</td>' + p.train.map((t, m) => cell(m, locked(m) ? '<span class="small dim">' + BLOCK_SHORT[t] + '</span>' : '<button class="blk ' + t + '" data-a="spTrain" data-id="' + r.id + '" data-m="' + m + '">' + BLOCK_SHORT[t] + '</button>')).join('') + '</tr>';
      h += '<tr><th class="rl">Goal</th>' + blank + p.goal.map((g, m) => { const v = g === 'allin' ? 'allin:' + p.ev[m] : g; return cell(m, locked(m) ? '<span class="small dim">' + (GOAL_OPTS.find(o => o[0] === v) || ['', ''])[1] + '</span>' : '<select data-c="spGoal" data-id="' + r.id + '" data-m="' + m + '" aria-label="Goal at ' + D.CITIES[m].name + '">' + GOAL_OPTS.map(o => '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>'); }).join('') + '</tr>';
      h += '<tr><th class="rl">Target</th>' + blank + p.target.map((t, m) => cell(m, locked(m) ? (t ? '★' : '') : '<button class="tg' + (t ? ' on' : '') + '" data-a="spTarget" data-id="' + r.id + '" data-m="' + m + '" aria-label="Target ' + D.CITIES[m].name + '">★</button>')).join('') + '</tr>';
      h += '<tr class="fr"><th class="rl">Form</th>' + blank + x.fc.map((f, m) => cell(m, f.ph === 'peak' ? '<span class="mg-tag gold">Peak</span>' : f.ph === 'trough' ? '<span class="mg-tag red">Trough</span>' : '<span class="small">' + MG.ui.formWord(f.form || 0) + '</span>')).join('') + '</tr>';
    });
    h += '<tr class="tot"><th class="rl">Riders</th><td class="c su"></td>' + D.CITIES.map((c, m) => { const rs = locked(m) ? [] : MG.ridersFor(G, m), n = rs.length, types = rs.map(r => r.type).sort().join(''); return locked(m) ? '<td class="c past"></td>' : '<td class="c' + (m === G.mi ? ' now' : '') + '"><span class="mg-tag ' + (n === 2 && types === 'RS' ? 'green' : n > 2 || n === 0 ? 'red' : 'gold') + '"' + tipAttr(n === 2 && types === 'RS' ? 'A sprinter and a roller: as it should be.' : n === 2 ? 'Two riders of the same type: one rides in the other\'s place.' : n > 2 ? 'Only two ride a meeting. Take one out.' : n === 1 ? 'One rider: the organiser lends a local amateur for the other place.' : 'Nobody: two local amateurs will ride.', 'At ' + c.name) + '>' + (n ? types.split('').join('+') : '0') + '</span></td>'; }).join('') + '</tr>';
    h += '</table></div></div>';
    return h;
  }
  // ---------- training ----------
  const T_IC = { rest: 'bed', sharpen: 'flash', develop: 'table' };
  function modifiers(G, r) {
    const out = [], f = r.form || 0, m = (r.morale - 50) / 50 * CFG.moraleShift, fs = f * CFG.formShift, sgn = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1);
    out.push(['Form', sgn(fs), 'Form ' + MG.ui.formWord(f) + ': every number ' + sgn(fs) + ' on race nights. Sharpen and rest lift it; hard development leaves him flat.']);
    out.push(['Mood', sgn(m), 'Mood ' + MG.ui.moraleWord(r.morale) + ': every number ' + sgn(m) + ' on race nights. Results, money and how you treat him move it. A reserve who never rides loses a little each meeting.']);
    for (const t of r.traits) { const T = D.TRAITS[t]; if (['diesel', 'flyer', 'local', 'finale', 'iron', 'fragile', 'monk', 'mentor', 'hands'].includes(t)) out.push([T.name, '', T.d]); }
    if (G.team.S === r.id || G.team.R === r.id) out.push(['Understanding', Math.round(MG.chem(G)), 'How well the pair know each other. Adds to the hand sling on race nights. Grows every night they ride together.']);
    return out.map(x => '<span class="mg-tag ' + (x[1] && x[1][0] === '+' ? 'green' : x[1] && x[1][0] === '−' ? 'red' : 'blue') + '"' + tipAttr(x[2], x[0]) + '>' + x[0] + (x[1] !== '' ? ' ' + x[1] : '') + '</span>').join('');
  }
  function deck(G, r, e) {
    const order = MG.KEYSTAT[r.type].concat(MG.STATS.filter(k => !MG.KEYSTAT[r.type].includes(k) && k !== 'derny'));
    return order.map(k => {
      const v = r.stats[k], d = e.stats[k] || 0, a = MG.ui.relOf(r, k, Math.min(v, v + d)), b = MG.ui.relOf(r, k, Math.max(v, v + d));
      const bar = '<div class="mg-meter tb"><i style="width:' + a + '%"></i>' + (d ? '<u class="' + (d > 0 ? 'up' : 'down') + '" style="left:' + a + '%;width:' + Math.max(1.5, b - a) + '%"></u>' : '') + '</div>';
      return MG.ui.statRow(G, r, k, v + d, 0, bar + '<em class="' + (d > 0 ? 'pos' : d < 0 ? 'neg' : '') + '">' + (d ? (d > 0 ? '+' : '−') + Math.abs(d).toFixed(1) : '') + '</em>');
    }).join('');
  }
  function optSummary(G, r, t) {
    const e = MG.trainEffect(G, r, t), gains = Object.keys(e.stats).filter(k => e.stats[k] > 0), loss = Object.keys(e.stats).filter(k => e.stats[k] < 0);
    return '<div class="small"><b>Form</b> ' + MG.ui.formWord(e.form) + '</div><div class="small"><b>Arrives</b> ' + Math.max(10, 100 - e.fat) + '% tank</div><div class="small dim">' + (gains.length ? gains.map(k => MG.STAT_NAMES[k] + ' +' + e.stats[k].toFixed(1)).join(', ') + (loss.length ? '; ' + MG.STAT_NAMES[loss[0]] + ' ' + e.stats[loss[0]].toFixed(1) : '') : t === 'develop' ? 'Choose a plan below' : 'No lasting change') + '</div>';
  }
  function tabTraining(G) {
    const sq = squad(G).sort((a, b) => (G.team.S === a.id || G.team.R === a.id ? -1 : 1) - (G.team.S === b.id || G.team.R === b.id ? -1 : 1)), suit = MG.planForSponsors(G), city = D.CITIES[Math.min(5, G.mi)];
    let h = '<div class="mg-p"><div class="mg-row between"><h3 style="margin:0">Training before ' + esc(city.race) + info('One block per rider between meetings. Sharpen is the quick win: he arrives in his best form for this meeting and keeps nothing. Develop is the long game: lasting gains in the stats of his plan, but he arrives tired and a little flat. Rest freshens him up and lifts his mood. Hover over a choice to see what it does to his numbers.', 'Training') + '</h3>' + (suit ? '<span class="mg-tag gold"' + tipAttr('Your sponsors\' wishes point to the ' + MG.DEV[suit].name + ' plan. Developing riders that way helps grant them.', 'Your sponsors') + '>' + ic('target', 13) + ' Sponsors favour: ' + MG.DEV[suit].name + '</span>' : '') + '</div></div>';
    for (const r of sq) {
      const p = MG.planOf(r), cur = r.train || 'sharpen', room = Math.max(0, r.pot - ov(r)), starter = G.team.S === r.id || G.team.R === r.id;
      h += '<div class="mg-p tr-card"><div class="rc-top"><div class="rc-type ' + r.type + '">' + r.type + '</div><div style="min-width:0"><h4 style="margin:0;font:700 24px/1 var(--disp);text-transform:uppercase">' + esc(rname(r)) + '</h4><div class="small dim">' + r.age + ' · ' + (starter ? 'in the pair' : 'reserve') + ' · room to grow ' + (staffLvl(G, 'scout') || r.age >= 28 ? Math.round(room) : '?') + '</div></div><div class="rc-ov" style="--v:' + clamp((ov(r) - 52) / 28 * 100, 4, 100) + '"' + tipAttr('68 is an average professional. The best pairs are in the mid seventies.', 'Rating') + '>' + Math.round(ov(r)) + '</div></div>';
      h += '<div style="margin:8px 0">' + modifiers(G, r) + '</div>';
      h += '<div class="tr-opts" data-rid="' + r.id + '">' + Object.keys(MG.TRAIN).map(t => '<button class="tr-opt' + (t === cur ? ' on' : '') + '" data-a="train" data-id="' + r.id + '" data-v="' + t + '" data-show="' + t + '" data-tip="' + esc(MG.TRAIN[t].name + '|' + MG.TRAIN[t].d) + '"><span class="tr-ic">' + ic(T_IC[t], 20) + '</span><b>' + MG.TRAIN[t].name + '</b>' + optSummary(G, r, t) + '</button>').join('') + '</div>';
      h += '<div class="tr-plan"><div class="small dim" style="margin-bottom:4px">Development plan' + info('Where his Develop blocks go. A block is worth about three stats\' growth, shared over the plan: one or two stats grow faster than three. Letting one stat go adds 30% to the rest and costs that stat a little each block. Young riders with room to grow gain most; past 30 there is little to gain.', 'Development plan') + '</div><div class="mg-row">' + Object.keys(MG.DEV).map(k => '<button class="mg-btn sm' + (p.id === k ? ' on' : '') + '" data-a="devPlan" data-id="' + r.id + '" data-v="' + k + '" data-tip="' + esc(MG.DEV[k].name + '|' + MG.DEV[k].d + (MG.DEV[k].build.length ? ' Builds ' + MG.DEV[k].build.map(x => MG.STAT_NAMES[x].toLowerCase()).join(', ') + '.' : '')) + '">' + MG.DEV[k].name + (k === suit ? ' ' + ic('target', 12) : '') + '</button>').join('') + '</div>';
      if (p.id === 'custom') h += '<div class="mg-row" style="margin-top:6px"><span class="small dim">Build (up to 3):</span>' + MG.STATS.filter(k => k !== 'derny').map(k => '<button class="mg-btn sm' + (p.build.includes(k) ? ' on' : '') + '" data-a="planStat" data-id="' + r.id + '" data-v="' + k + '">' + MG.STAT_NAMES[k] + '</button>').join('') + '</div>';
      h += '<div class="mg-row" style="margin-top:6px"><span class="small dim">Let go</span><select data-c="planDrop" data-id="' + r.id + '" aria-label="Stat to let go"><option value="">Nothing</option>' + MG.STATS.filter(k => k !== 'derny' && !p.build.includes(k)).map(k => '<option value="' + k + '"' + (p.drop === k ? ' selected' : '') + '>' + MG.STAT_NAMES[k] + '</option>').join('') + '</select></div></div>';
      h += '<div class="tr-decks" data-rid="' + r.id + '" data-cur="' + cur + '" data-view="' + cur + '">' + Object.keys(MG.TRAIN).map(t => '<div class="rc-bars tr-deck" data-for="' + t + '">' + deck(G, r, MG.trainEffect(G, r, t)) + '</div>').join('') + '</div>';
      h += '</div>';
    }
    return '<div class="mg-stack">' + h + '</div>';
  }
  function tabSquad(G) {
    const sq = squad(G).sort((a, b) => (a.type < b.type ? 1 : -1)), L = MG.lineup(G);
    const rs = MG.ridersFor(G, Math.min(5, G.mi)), here = D.CITIES[Math.min(5, G.mi)].name;
    let h = '<div class="mg-p"><div class="mg-row between"><h3 style="margin:0">Riding at ' + here + info('Who rides each meeting is set in the season plan. Only two ride; with one, the organiser lends a local amateur.', 'The pair') + '</h3>' + btn('tab', 'Season plan ▸', { cls: 'sm', d: { v: 'plan' } }) + '</div><div class="mg-pair" style="margin-top:10px"><div><b>' + (rs[0] ? esc(rname(rs[0])) + ' <span class="small dim">' + rs[0].type + '</span>' : '<span class="dim">a local amateur</span>') + '</b></div>';
    h += '<div class="lk"' + tipAttr('Grows every night they ride together. Makes their hand slings surer.', 'Understanding') + '><b>' + (L.S && L.R ? Math.round(MG.chem(G)) : '—') + '</b>understanding</div>';
    h += '<div><b>' + (rs[1] ? esc(rname(rs[1])) + ' <span class="small dim">' + rs[1].type + '</span>' : '<span class="dim">a local amateur</span>') + '</b></div></div>' + (G.phase === 'preseason' ? '' : '<p class="small dim" style="margin-top:8px">The squad is fixed until the next pre-season.</p>') + '</div><div class="mg-grid">';
    for (const r of sq) {
      MG.planOf(r);
      MG.planOf(r); let foot = '<div class="mg-row"><button class="mg-btn sm" data-a="tab" data-v="training">' + ic('flash', 14) + ' Training: ' + MG.TRAIN[r.train || 'sharpen'].name + ((r.train === 'develop') ? ' · ' + MG.DEV[r.plan.id].name : '') + '</button></div>';
      if (r.renew) foot += '<div class="mg-row">' + btn('renew', 'Renew · ' + eur(r.renew), { cls: 'sm', d: { id: r.id }, tip: 'Two more seasons at this wage per meeting.' }) + btn('letgo', 'Let go', { cls: 'sm quiet', d: { id: r.id } }) + '</div>';
      else { const n = MG.splan(G, r.id).race.filter(Boolean).length, out = !rs.includes(r); foot += '<div class="mg-row"><span class="mg-tag' + (out ? '' : ' green') + '"' + tipAttr('A rider who sits a meeting out loses a little mood, but he does not tire and his form cycle slows down.', 'Sitting out') + '>' + (out ? 'Sits out ' + here : 'Rides ' + here) + '</span><span class="mg-tag">' + n + ' of 6 meetings</span>' + (r.outAt != null && r.outAt >= G.mi ? '<span class="mg-tag red">Hurt: misses ' + D.CITIES[r.outAt].name + '</span>' : '') + (G.phase === 'preseason' ? btn('release', 'Release', { cls: 'sm quiet', d: { id: r.id }, tip: 'Pay-off ' + eur(r.wage * Math.max(1, r.years)) + '.' }) : '') + '</div>'; }
      h += riderCard(G, r, { foot });
    }
    return h + '</div>';
  }
  const MOOD_TIP = 'Moves every night with how much the jersey is seen: wins, sprints, laps taken, leading. Also with your final place, their wish, and how you treat them. Under 25 they complain. Under 10 they walk. Happy sponsors renew for more.';
  function dealRow(G, d) {
    const sp = spOf(d.sid);
    return '<tr><td class="t" style="width:34%">' + board(sp, true) + '<div style="margin-top:3px">' + MG.ui.mktChips(sp) + '</div><div class="small dim" style="margin-top:3px">' + MG.SLOTS[d.slot] + ' · ' + d.years + (d.years === 1 ? ' season' : ' seasons') + ' left</div></td><td class="n"><b style="font:700 20px/1 var(--disp)">' + eur(d.fee) + '</b></td><td><div class="small dim" style="font-size:10.5px;text-transform:uppercase;letter-spacing:.08em">' + MG.ui.wishWhere(sp) + '</div><div class="small">' + esc(MG.goalText(d.goal)) + '</div><div class="small dim">bonus ' + eur(d.bonus) + '</div></td><td style="min-width:120px"><div class="mg-row nowrap">' + meter(d.sat) + '</div><div class="small dim">' + satWord(d.sat) + (d.neglect ? ' · <span class="neg"' + tipAttr('A regional firm expects a commercial manager to look after it; a big one, a good one (level 2).', 'Feels neglected') + '>neglected</span>' : '') + '</div></td></tr>';
  }
  function tabSponsors(G) {
    const ds = deals(G), empty = ['title', 'co', 'm1', 'm2', 'm3'].filter(s => !G.sponsors[s]);
    let h = '<div class="mg-cols"><div class="mg-stack"><div class="mg-p"><h3>On the jersey' + info(MOOD_TIP, 'Sponsors\' moods') + '</h3>';
    h += ds.length ? '<div class="mg-scroll"><table class="deals"><tr><th>Sponsor</th><th class="n">A meeting</th><th>Wish</th><th>Mood</th></tr>' + ds.map(d => dealRow(G, d)).join('') + '</table></div>' : '<p class="dim">Nobody yet. The jersey is plain.</p>';
    if (empty.length) h += '<div style="margin-top:8px">' + empty.map(s => '<span class="mg-tag">' + MG.SLOTS[s] + ': for sale</span>').join('') + '</div>';
    h += '</div><div class="mg-p"><h3>Offers' + info('New offers arrive between meetings when a place is empty. Results and a commercial manager bring more, and bigger. You can ask each for more once: it may work, do nothing, or lose the offer.', 'Offers') + '</h3>' + (G.offers.length ? '<div class="mg-grid">' + G.offers.map((o, i) => { const slot = MG.freeSlot(G, o.kind); return offerCard(G, o, { foot: '<div class="mg-row">' + btn('sign', slot ? 'Sign' : 'No free place', { cls: 'sm on', off: !slot, d: { i } }) + (o.haggled ? '' : btn('haggle', 'Ask for more', { cls: 'sm', d: { i }, tip: 'Once only. They may go up a tenth, refuse, or walk away.' })) + btn('decline', 'Decline', { cls: 'sm quiet', d: { i } }) + '</div>' }); }).join('') + '</div>' : '<p class="dim">None on the table.</p>') + '</div></div>';
    h += '<div class="mg-stack"><div class="mg-p c">' + jersey(G, 210) + '<div class="mg-mid" style="margin-top:6px">' + esc(MG.teamName(G)) + '</div></div>';
    h += '<div class="mg-p"><h3>Who will talk to you' + info('Reputation opens the door to bigger firms: regional ones from 48, the big names from 74.', 'Size of sponsor') + '</h3><div class="mg-row between"><span class="small dim">Corner shop</span><span class="small dim">Local</span><span class="small dim">Regional</span><span class="small dim">Big name</span></div>' + meter(G.rep, 'blue') + '<div class="small" style="margin-top:6px">Reputation ' + Math.round(G.rep) + ' · up to <b>' + ['', 'corner-shop', 'local', 'regional', 'big-name'][MG.maxTier(G)] + '</b> firms</div></div>';
    return h + '</div></div>';
  }
  const ROLE_IC = { trainer: 'flash', soigneur: 'bed', mechanic: 'staff', commercial: 'money', scout: 'market' };
  function tabStaff(G) {
    let h = '<div class="mg-p"><h3>Staff</h3><div class="mg-grid">';
    for (const role in D.STAFF_ROLES) {
      const s = G.staff[role], cands = G.market.staff.filter(c => c.role === role);
      h += '<div class="mg-card"><div class="mg-row between"><h4' + tipAttr(D.STAFF_ROLES[role].d, D.STAFF_ROLES[role].name) + '><span style="color:var(--boards)">' + ic(ROLE_IC[role], 18) + '</span> ' + D.STAFF_ROLES[role].name + '</h4>' + pips(s ? s.level : 0, 5) + '</div>';
      h += s ? '<div class="mg-row between"><span' + tipAttr(s.blurb, s.name) + '><b>' + esc(s.name.split(' (')[0]) + '</b><div class="small dim">' + eur(s.wage) + ' a meeting</div></span>' + btn('fire', 'Let go', { cls: 'sm quiet', d: { role } }) + '</div>' : '<div class="dim">Nobody</div>';
      if (cands.length) h += '<details' + (UI.open['st' + role] ? ' open' : '') + ' data-o="st' + role + '"><summary>' + cands.length + ' candidates</summary>' + cands.map(c => '<div class="mg-row between" style="margin-top:8px"><span' + tipAttr(c.blurb, c.name) + '><b class="small">' + esc(c.name.split(' (')[0]) + '</b> ' + pips(c.level, 5) + '<div class="small dim">' + eur(c.wage) + ' a meeting · ' + eur(c.fee) + ' to sign</div></span>' + btn('hire', s ? 'Swap' : 'Hire', { cls: 'sm', off: G.cash < c.fee, d: { i: G.market.staff.indexOf(c) } }) + '</div>').join('') + '</details>';
      h += '</div>';
    }
    h += '</div></div><div class="mg-p"><h3>The base</h3><div class="mg-grid">';
    for (const f in D.FACILITIES) { const F = D.FACILITIES[f], l = G.fac[f];
      h += '<div class="mg-card"><div class="mg-row between"><h4' + tipAttr(F.d, F.name) + '>' + F.name + '</h4>' + pips(l, 3) + '</div><div class="mg-row between">' + (l < 3 ? '<span class="mg-fee" style="font-size:22px">' + eur(F.cost[l]) + '</span>' + btn('upgrade', l ? 'Improve' : 'Build', { cls: 'sm', off: G.cash < F.cost[l], d: { f } }) : '<span class="mg-tag green">Complete</span>') + '</div></div>'; }
    return h + '</div></div>';
  }
  function tabMarket(G) {
    const row = (id, youth) => { const r = G.riders[id]; if (!r) return ''; const ask = MG.askFor(G, r), ok = MG.willing(G, r), fee = ask * CFG.signMul, full = squad(G).length >= 4 || (G.phase !== 'preseason' && squad(G).length >= 2);
      return riderCard(G, r, { ask, foot: '<div class="mg-row">' + btn('signRider', !ok ? 'Not interested' : full ? (G.phase !== 'preseason' ? 'Window shut' : 'Squad full') : G.cash < fee ? 'Too dear' : 'Sign · ' + eur(fee), { cls: 'sm' + (ok && !full && G.cash >= fee ? ' on' : ''), off: !ok || G.cash < fee || full, d: { id }, tip: !ok ? 'He wants a team with a bigger reputation.' : 'Two seasons. Signing-on fee ' + eur(fee) + ', then ' + eur(ask) + ' every meeting.' }) + (youth ? '<span class="mg-tag green">Scout\'s find</span>' : '') + (r.wasRival ? '<span class="mg-tag">ex-' + esc(r.wasRival) + '</span>' : '') + '</div>' }); };
    let h = '<div class="mg-p"><div class="mg-row between"><h3 style="margin:0">Riders for hire' + info('Signing costs one and a half meetings\' wage, then the wage every meeting. A rider far better than your standing will not come yet.' + (staffLvl(G, 'scout') ? '' : ' Hire a scout to find youngsters and see how good they can become.'), 'Signing riders') + '</h3><span class="mg-tag">Squad ' + squad(G).length + ' / 4</span></div>' + (G.phase === 'preseason' ? '<p class="small" style="margin-top:6px"><span class="mg-tag green">Window open</span> Sign now: the squad is fixed once the winter starts.</p>' : '<p class="small" style="margin-top:6px"><span class="mg-tag red">Window shut</span> You can sign riders again in the pre-season.</p>') + '</div><div class="mg-grid">';
    h += (G.market.youth || []).map(id => row(id, true)).join('') + G.market.riders.slice().sort((a, b) => ov(G.riders[b]) - ov(G.riders[a])).map(id => row(id)).join('');
    return h + '</div>';
  }
  function tabTable(G) {
    let h = '<div class="mg-p"><h3>The winter</h3><div class="mg-route">' + D.CITIES.map((c, i) => { const hs = G.history.find(x => x.s === G.season && x.m === i); return '<div class="' + (i === G.mi ? 'on' : '') + '"' + tipAttr(c.race + ' · ' + c.month + (hs ? ' · won by ' + MG.teamInfo(G, hs.top[0]).short : ''), c.name) + '><b>' + c.name + '</b><span>' + (hs ? ord(hs.pos) : i === G.mi ? '▸' : '') + '</span><small>' + (c.series > 1 ? 'pts ×1.5' : c.month.split(' ').pop()) + '</small></div>'; }).join('') + '</div></div>';
    h += '<div class="mg-cols even"><div class="mg-stack"><div class="mg-p"><h3>Winter series' + info('Points by final place at each meeting: 20, 16, 13, 11, 10, 9 and so on. Ghent counts one and a half times.', 'Series points') + '</h3>' + seriesTable(G) + '</div>';
    if (G.palmares.length) h += '<div class="mg-p"><h3>Honours</h3>' + G.palmares.map(p => '<span class="mg-tag gold">Winter ' + p.s + ' · ' + esc(p.t) + '</span>').join('') + '</div>';
    h += '</div><div class="mg-p"><h3>The other eleven</h3><table>' + G.rivals.map(t => { const i = MG.teamInfo(G, t.id), s = G.riders[t.S], r = G.riders[t.R], all = MG.rivalIds ? MG.rivalIds(G, t).map(id => G.riders[id]).filter(Boolean) : [s, r]; return '<tr><td class="t"' + tipAttr(i.line + ' Manager: ' + i.boss + '. Squad of ' + all.length + ': ' + all.map(x => x.last + ' (' + x.type + ' ' + Math.round(ov(x)) + ')').join(', ') + '. Wage budget ' + (t.budget ? eur(t.budget) + ' a meeting, ' : '') + (t.shape === 'star' ? 'spent on a star and cheaper men round him' : 'spread over solid riders') + '. They rotate the squad through the winter.', i.name) + '>' + dot(i.col) + '<b>' + esc(i.short) + '</b> <span class="mg-tag">' + i.nat + '</span><span class="mg-tag">' + all.length + ' riders</span><div class="small dim">' + all.map(x => '<span' + (x === s || x === r ? '' : ' style="opacity:.6"') + '>' + esc(x.last) + ' ' + Math.round(ov(x)) + '</span>').join(' · ') + '</div></td><td class="n"><b style="font:700 22px/1 var(--disp)">' + Math.round((ov(s) + ov(r)) / 2) + '</b></td></tr>'; }).join('') + '</table></div></div>';
    return h;
  }
  function reportHtml(rep) {
    return '<table>' + rep.items.map(x => '<tr><td class="t">' + esc(x.l) + '</td><td class="n ' + (x.a < 0 ? 'neg' : 'pos') + '">' + eur(x.a) + '</td></tr>').join('') + '<tr class="me"><td class="t">The meeting made</td><td class="n">' + eur(rep.net) + '</td></tr></table>';
  }
  MG.ui.reportHtml = reportHtml;
  function tabMoney(G) {
    const cats = {}; for (const l of G.ledger) if (l.s === G.season) cats[l.c] = (cats[l.c] || 0) + l.a;
    const names = { sponsors: 'Sponsors', start: 'Start money', prize: 'Prizes, primes', fans: 'Supporters', riders: 'Riders', staff: 'Staff', travel: 'Travel', kit: 'Kit and van', facilities: 'The base', bank: 'Bank', misc: 'Incidents' };
    const keys = Object.keys(names).filter(k => cats[k]), max = Math.max(1, ...keys.map(k => Math.abs(cats[k])));
    const per = squad(G).reduce((a, r) => a + r.wage, 0) + Object.values(G.staff).filter(Boolean).reduce((a, s) => a + s.wage, 0) + CFG.kit + CFG.fixed, inc = deals(G).reduce((a, d) => a + d.fee, 0);
    let h = '<div class="mg-cols even"><div class="mg-stack"><div class="mg-p"><h3>In the bank' + info('Everything is settled at the end of each meeting. At ' + eur(CFG.foldAt) + ' the bank closes the team.', 'The bank') + '</h3><div class="mg-big ' + (G.cash < 0 ? 'neg' : '') + '" style="font-size:54px">' + eur(G.cash) + '</div><div style="margin-top:8px"><span class="mg-tag green">Retainers ' + eur(inc) + ' a meeting</span><span class="mg-tag red">Wages and bills ' + eur(per) + '</span></div></div>';
    h += '<div class="mg-p"><h3>This winter</h3>' + (keys.length ? keys.map(k => '<div class="mg-hb"><span>' + names[k] + '</span><div><div class="bar ' + (cats[k] < 0 ? 'out' : '') + '" style="width:' + Math.max(2, Math.abs(cats[k]) / max * 100) + '%"></div></div><span class="v ' + (cats[k] < 0 ? 'neg' : 'pos') + '">' + eur(cats[k]) + '</span></div>').join('') : '<p class="dim">Nothing yet.</p>') + '</div></div>';
    h += '<div class="mg-p"><h3>' + (G.lastReport ? esc(G.lastReport.race) : 'Accounts') + '</h3>' + (G.lastReport ? reportHtml(G.lastReport) : '<p class="dim">The first statement comes after London.</p>') + '</div></div>';
    return h;
  }
  MG.ui.scr = { scrTitle, scrSetup, scrHub };
})();
