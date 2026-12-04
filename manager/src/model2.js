/* ============================================================
   SIX-DAY MANAGER — a meeting: six nights, fatigue, results, sponsors' moods, the money at the end; then training and the turn of the season.
   ============================================================ */
(() => {
  const D = MG.D, CFG = MG.CFG, { clamp, rnd, pick, rint, shuffle, ov, rname, staffLvl, lineup, squad, chem, addChem, deals, spOf, money, news, sat } = MG, { r1, has, GOALS } = MG._;
  const EVNAME = MG.EVNAME = { madison: 'Madison', points: 'Points race', elim: 'Elimination', teamelim: 'Team elimination', flying: 'Flying lap', tt500: '500 m time trial', scratch: 'Scratch' };
  const SOLO = MG.SOLO = { points: 'R', elim: 'S', scratch: 'S', flying: 'S', tt500: 'S' };      // one rider of the pair rides these; the letter is the usual choice
  const ord = MG.ord = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
  const eur = MG.eur = n => (n < 0 ? '−' : '') + '€' + Math.abs(Math.round(n)).toLocaleString('en');

  // the six nights: every night opens and closes with a Madison; the races in between rotate so each comes round
  const MID = [['points', 'flying'], ['elim', 'tt500'], ['teamelim', 'scratch'], ['points', 'flying'], ['elim', 'scratch', 'tt500'], ['teamelim', 'points', 'flying']];
  MG.nightProgramme = n => [{ event: 'madison', laps: 40, label: 'Opening Madison (40 laps)' }].concat(MID[n - 1].map(e => e === 'teamelim' ? { event: e, elimEvery: 5, label: EVNAME[e] } : { event: e, label: EVNAME[e] }),
    [{ event: 'madison', minutes: n === 6 ? 8 : 3, label: n === 6 ? 'The final Madison (8 minutes + 50 laps)' : 'Closing Madison (3 minutes + 50 laps)', closing: true }]);

  // engine slots: twelve teams, the player's is always the seventh (the engine's own rule)
  const SLOT_IDS = MG.SLOT_IDS = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'P', 'r7', 'r8', 'r9', 'r10', 'r11'];
  const rivalOf = (G, id) => G.rivals.find(t => t.id === id);
  const rivalData = id => D.RIVALS.find(t => t.id === id);
  MG.rivalData = rivalData;
  function teamInfo(G, id) {
    if (id === 'P') { const c = MG.teamCols(G); return { id, name: MG.teamName(G), short: MG.teamName(G), col: c[0], col2: c[1], boss: G.manager, me: true }; }
    const rv = rivalData(id); return { id, name: rv.a + ' – ' + rv.b, short: rv.short, col: rv.col, col2: '#ffffff', boss: rv.boss, line: rv.line, nat: rv.nat };
  }
  MG.teamInfo = teamInfo;

  // who actually rides tonight: the named pair, or a stand-in for anyone laid up
  function standIn(G, key, type) {
    const mt = G.mt; if (mt.standin[key] && G.riders[mt.standin[key]]) return G.riders[mt.standin[key]];
    const r = MG.genRider(G, type, -6.5, D.CITIES[mt.ci].nat, { age: rint(G, 19, 23) }); r.team = 'standin'; r.traits = []; mt.standin[key] = r.id; return r;
  }
  function ridersOf(G, id) {
    if (id === 'P') {
      const out = {}, sq = squad(G), used = [];
      for (const type of ['S', 'R']) {
        let r = G.riders[G.team[type]];
        if (!r || r.inj > 0) { const res = sq.filter(x => x.id !== G.team.S && x.id !== G.team.R && !x.inj && !used.includes(x.id)); r = res.find(x => x.type === type) || res[0] || standIn(G, 'P' + type, type); }
        used.push(r.id); out[type] = r;
      }
      return out;
    }
    const t = rivalOf(G, id);
    return { S: t.inj[0] > 0 ? standIn(G, id + 'S', 'S') : G.riders[t.S], R: t.inj[1] > 0 ? standIn(G, id + 'R', 'R') : G.riders[t.R] };
  }
  MG.ridersOf = ridersOf;

  // the numbers a rider takes to the track tonight: his own, shifted a little by form, mood, crowd, kit and the pair's understanding
  function effStats(G, r, tid, night, slotType) {
    const mt = G.mt, city = D.CITIES[mt.ci], isP = tid === 'P';
    let d = 0;
    if (isP) d += r.form * CFG.formShift + (r.morale - 50) / 50 * CFG.moraleShift;
    else { const t = rivalOf(G, tid); d += ((t.S === r.id ? t.form[0] : t.R === r.id ? t.form[1] : 0) || 0) * CFG.formShift; }
    if (has(r, 'diesel')) d += night <= 2 ? -CFG.traitShift : night >= 5 ? CFG.traitShift : 0;
    if (has(r, 'flyer')) d += night <= 2 ? CFG.traitShift : night >= 5 ? -CFG.traitShift : 0;
    if (has(r, 'local') && r.nat === city.nat) d += CFG.homeShift;
    if (has(r, 'finale') && night === 6) d += CFG.homeShift;
    if (isP && city.id === 'ghent') d += Math.min(1, G.fans / 12000) * CFG.crowdShift * (night === 6 ? 1 : 0.5);
    const st = {};
    for (const k of MG.STATS) st[k] = r.stats[k] + d;
    if (isP) {
      st.sling += (chem(G) - 30) / 10;
      const kit = staffLvl(G, 'mechanic') * 0.4 + G.fac.workshop * 0.3; st.hand += kit; st.tt += kit;
      if (G.flags.wheels) { st.tt += 0.8; st.top += 0.4; }
      if (mt.gear === 'big') { st.top += 1.5; st.acc -= 1.5; } else if (mt.gear === 'small') { st.acc += 1.5; st.top -= 1.2; }
      for (const b of G.team.buffs) if (b.who === 'both' || b.who === slotType) for (const k in b.stats) st[k] += b.stats[k];
    } else { st.sling += 3; st.hand += 0.8; st.tt += 0.8; }
    for (const k of MG.STATS) st[k] = r1(clamp(st[k], 15, 99));
    return st;
  }
  MG.effStats = effStats;
  const fatOf = (G, r) => { const f = G.mt.fat[r.id] || (G.mt.fat[r.id] = { n: 0, t: 6 }); return Math.min(CFG.fatCap, f.n + f.t); };
  MG.fatOf = fatOf;
  MG.tankOf = (G, r) => Math.round(Math.max(10, 100 - fatOf(G, r)));

  // the field handed to the race engine for one event
  function buildField(G, ev) {
    const mt = G.mt, o = (mt.orders[mt.ei] || {});
    return SLOT_IDS.map(id => {
      const info = teamInfo(G, id), rs = ridersOf(G, id), f = { id, name: info.short, col: info.col };
      for (const type of ['S', 'R']) { const r = rs[type]; f[type] = { rid: r.id, name: r.last, stats: effStats(G, r, id, mt.night, type), fat: fatOf(G, r) }; }
      if (id === 'P') f.aggr = 1; else f.aggrMul = rivalData(id).style;
      return f;
    });
  }
  MG.buildField = buildField;
  const sixLaps = x => x.laps + Math.floor(x.pts / 100);          // the engine's rule: a bonus lap for every 100 points
  function ranking(G) { const T = G.mt.table; return SLOT_IDS.map(id => ({ id, laps: sixLaps(T[id]), pts: T[id].pts })).sort((a, b) => (b.laps - a.laps) || (b.pts - a.pts) || (SLOT_IDS.indexOf(a.id) - SLOT_IDS.indexOf(b.id))); }
  MG.ranking = ranking;
  const myPos = G => ranking(G).findIndex(x => x.id === 'P') + 1;
  MG.myPos = myPos;
  function eventSpec(G) {
    const mt = G.mt, ev = MG.nightProgramme(mt.night)[mt.ei], o = mt.orders[mt.ei] || {};
    const spec = { event: ev.event, label: ev.label, plan: G.flags.combine === mt.night && ev.closing ? 'save' : (o.plan || 'plan'), standings: SLOT_IDS.map(id => ({ laps: sixLaps(mt.table[id]), points: mt.table[id].pts })), startRider: o.rider || SOLO[ev.event] || 'R', crashes: !!G.set.crashes,
      seed: ((G.seed0 >>> 3) + G.season * 7919 + G.mi * 997 + mt.night * 101 + mt.ei * 13 + (mt.retry || 0) * 7) % 1000003 };
    if (ev.laps) spec.laps = ev.laps; if (ev.minutes) spec.minutes = ev.minutes; if (ev.elimEvery) spec.elimEvery = ev.elimEvery;
    spec.field = buildField(G, ev);
    spec.goals = MG.raceGoals(G, spec);
    return spec;
  }
  MG.eventSpec = eventSpec;

  // ---------- training block before a meeting ----------
  const TRAIN = MG.TRAIN = {
    rest: { name: 'Rest', d: 'Feet up. Arrives fresh and happier, slightly sharper; learns nothing.' },
    sharpen: { name: 'Sharpen', d: 'The quick win: short, fast work to peak for this meeting. Best form, a little tired, no lasting gain.' },
    develop: { name: 'Develop', d: 'The long game: hard blocks on the stats in his development plan. Lasting gains; arrives tired and a touch flat.' }
  };
  // development plans: which stats a block of hard training goes into. A preset, or up to three stats of your own; optionally one stat let go to make room
  const PLANS = MG.DEV = {
    sprint: { name: 'Sprint points', build: ['acc', 'top', 'rec'], wish: ['sprints'], d: 'Jump, top speed and recovery between sprints.' },
    laps: { name: 'Lap taker', build: ['thr', 'stam', 'rec'], wish: ['laps', 'leader', 'madison'], d: 'The engine to go away and stay away.' },
    flying: { name: 'Flying lap', build: ['top', 'sprEnd', 'tt'], wish: ['flying', 'tt'], d: 'Top speed held for a whole timed lap.' },
    elim: { name: 'Eliminations', build: ['thr', 'hand', 'acc'], wish: ['elim'], d: 'Hold the pace, hold the line, jump to stay out of last.' },
    engine: { name: 'All-round engine', build: ['thr', 'stam', 'resil'], wish: ['topn', 'podium', 'clean', 'crowd'], d: 'Lasts the six nights: good for a high final place.' },
    custom: { name: 'Your own', build: [], wish: [], d: 'Choose up to three stats.' }
  };
  MG.defaultPlan = r => ({ id: r.type === 'S' ? 'sprint' : 'laps', build: PLANS[r.type === 'S' ? 'sprint' : 'laps'].build.slice(), drop: null });
  MG.planOf = r => { if (!r.plan) r.plan = MG.defaultPlan(r); if (!TRAIN[r.train || 'sharpen']) r.train = 'develop'; return r.plan; };
  // the preset that best matches what your sponsors want
  MG.planForSponsors = G => { const w = {}; for (const d of deals(G)) w[d.goal.id] = (w[d.goal.id] || 0) + (MG.slotKind(d.slot) === 'title' ? 3 : MG.slotKind(d.slot) === 'co' ? 2 : 1); let best = null, bv = 0; for (const k in PLANS) { const v = PLANS[k].wish.reduce((a, x) => a + (w[x] || 0), 0); if (v > bv) { bv = v; best = k; } } return best; };
  // what one block does to a rider's numbers: the average outcome (the real one varies a little)
  MG.trainEffect = (G, r, t) => {
    const p = MG.planOf(r), nf = MG.nextForm ? MG.nextForm(r, t) : { form: clamp(r.form * 0.5 + CFG.trainForm[t], -2, 2) }, out = { stats: {}, form: nf.form, ph: nf.ph, b: nf.b, fat: CFG.trainFat[t], morale: t === 'rest' ? 3 : 0 };
    if (t === 'develop' && p.build.length) {
      const g = trainGain(G, r) * (p.drop ? CFG.dropBonus : 1), each = Math.min(CFG.planCap * g, 3 * g / p.build.length);
      for (const k of p.build) out.stats[k] = each;
      if (p.drop) out.stats[p.drop] = -CFG.dropLoss * trainGain(G, r);
    }
    return out;
  };
  function trainGain(G, r) {
    const age = r.age, ageF = age <= 22 ? 1.6 : age <= 25 ? 1.2 : age <= 29 ? 0.8 : age <= 33 ? 0.4 : 0.15, potF = clamp((r.pot - ov(r)) / 6, 0.1, 1.2);
    let g = CFG.trainGain * ageF * potF * (1 + 0.15 * staffLvl(G, 'trainer') + 0.10 * G.fac.rollers) * (G.flags.platform ? 1.1 : 1);
    if (has(r, 'monk')) g *= 1.25;
    const partner = squad(G).find(x => x.id !== r.id && has(x, 'mentor') && (x.id === G.team.S || x.id === G.team.R)); if (partner) g *= 1.2;
    return g;
  }
  MG.trainGain = trainGain;
  function applyTraining(G) {
    const out = [];
    for (const r of squad(G)) {
      MG.planOf(r); const t = r.train || 'sharpen', e = MG.trainEffect(G, r, t);
      const ks = Object.keys(e.stats);
      if (ks.length) { for (const k of ks) r.stats[k] = r1(clamp(r.stats[k] + e.stats[k] * (e.stats[k] > 0 ? 0.8 + rnd(G) * 0.4 : 1), 20, 97)); out.push(rname(r) + ': ' + ks.filter(k => e.stats[k] > 0).map(k => MG.STAT_NAMES[k].toLowerCase() + ' +' + e.stats[k].toFixed(1)).join(', ') + (r.plan.drop ? '; ' + MG.STAT_NAMES[r.plan.drop].toLowerCase() + ' ' + e.stats[r.plan.drop].toFixed(1) : '')); }
      if (t === 'rest') r.morale = clamp(r.morale + 3, 0, 100);
      r.wage = Math.max(r.wage, 0);
    }
    return out;
  }

  // ---------- arriving at a meeting ----------
  function startMoney(G) {
    const city = D.CITIES[G.mi], L = lineup(G), c = CFG.startMoney;
    let m = c.base + c.rep * G.rep + c.pop * ((L.S ? L.S.pop : 3) + (L.R ? L.R.pop : 3)) / 2 + (L.S && L.S.nat === city.nat ? c.home : 0) + (L.R && L.R.nat === city.nat ? c.home : 0);
    return Math.round(m * (1 + 0.06 * staffLvl(G, 'commercial')) * city.purse / 100) * 100;
  }
  MG.startMoney = startMoney;
  function genPrimes(G) {
    const mt = G.mt, city = D.CITIES[mt.ci], prog = MG.nightProgramme(mt.night), n = 3 + (city.id === 'ghent' ? 2 : 0) + rint(G, 0, 1), mine = deals(G), out = [];
    const sprintLaps = shuffle(G, [10, 20, 30]);
    for (let i = 0; i < n; i++) {
      const own = mine.length && rnd(G) < 0.2 ? pick(G, mine).sid : null;
      const p = { amount: Math.round((100 + rnd(G) * 300) * city.purse / 50) * 50, donor: own ? spOf(own).name : pick(G, city.donors), own };
      if (i < 2 && sprintLaps.length) { p.ei = 0; p.kind = 'sprint'; p.lap = sprintLaps.pop(); } else { p.ei = rint(G, 1, prog.length - 1); p.kind = 'win'; }
      out.push(p);
    }
    mt.primes = out.sort((a, b) => (a.ei - b.ei) || ((a.lap || 99) - (b.lap || 99)));
  }
  function defaultOrders(G) {
    const mt = G.mt, prog = MG.nightProgramme(mt.night); mt.orders = {};
    prog.forEach((ev, i) => { mt.orders[i] = { rider: SOLO[ev.event] || 'R', plan: 'plan' }; });
  }
  function startMeeting(G) {
    if (MG.pickPair) MG.pickPair(G);
    if (MG.rivalSeason) MG.rivalSeason(G);
    const city = D.CITIES[G.mi];
    if (G.mi === 0 && !G.seasonGoal) MG.setSeasonGoal(G);
    if (MG.seasonBeforeTraining) MG.seasonBeforeTraining(G);
    const trainLog = applyTraining(G);
    G.pre = false; delete G.flags.combine;
    const mt = G.mt = { ci: G.mi, night: 1, ei: 0, phase: 'arrive', table: {}, fat: {}, results: [], promises: [], standin: {}, primes: [], orders: {}, rode: {}, goals: Object.assign({}, G.nextGoals || {}), gear: 'std', startFans: G.fans, startRep: G.rep, xNight: 0, feed: [], nights: [], retry: 0,
      ps: { wins: {}, top3: {}, nWins: 0, sprints: 0, laps: 0, primes: 0, primeCash: 0, prizeCash: 0, crashes: 0, moves: 0, ledNights: 0, top5Nights: 0, x: 0, events: 0 }, trainLog };
    for (const id of SLOT_IDS) mt.table[id] = { laps: 0, pts: 0 };
    const tired = Math.max(0, city.tired - G.fac.camper);
    for (const r of squad(G)) { if (r.outAt !== G.mi) r.inj = 0; MG.planOf(r); mt.fat[r.id] = { n: 0, t: CFG.trainFat[r.train || 'sharpen'] + tired + (r.wk || 0) }; r.wk = 0; mt.goals[r.id] = mt.goals[r.id] || { g: 'overall' };
      if (has(r, 'homesick')) r.morale = clamp(r.morale + (city.tired >= 2 ? -5 : city.tired === 0 ? 4 : 0), 0, 100); }
    for (const t of G.rivals) { t.form = MG.rivalForm ? MG.rivalForm(G, t) : [(rnd(G) * 2 - 1) * 1.5, (rnd(G) * 2 - 1) * 1.5]; t.inj = [0, 0]; for (const id of [t.S, t.R]) { mt.fat[id] = { n: 0, t: 2 + rnd(G) * 5 + (rivalData(t.id).nat === city.nat ? 0 : city.tired * 0.5) + (G.riders[id].wk || 0) }; G.riders[id].wk = 0; } }
    mt.startMoney = startMoney(G); money(G, mt.startMoney, 'Start money, ' + city.race, 'start');
    mt.travel = Math.round(city.travel * (1 - 0.15 * G.fac.camper)); money(G, -mt.travel, 'Travel and hotel, ' + city.name, 'travel');
    genPrimes(G); defaultOrders(G);
    if (MG.seasonArrive) MG.seasonArrive(G);
    G.phase = 'meeting';
    return mt;
  }
  MG.startMeeting = startMeeting;

  // ---------- one event's result comes back from the track ----------
  // H = { res: [{num,pos,laps,pts,time,placing,lapsToOverall}], sprints: [{lap, order:[num]}], moves: [{teams:[num], laps:[num]}], use: {num: [{used, rode, crashFat, crashes}, {…}]}, hurt: [{num, k}], over }
  function applyResult(G, spec, H) {
    const mt = G.mt, ev = MG.nightProgramme(mt.night)[mt.ei], city = D.CITIES[mt.ci], ps = mt.ps, X = CFG.expo, out = { notes: [], primes: [], prize: 0 };
    const idOf = num => SLOT_IDS[num - 1], me = H.res.find(x => x.num === 7);
    for (const x of H.res) { mt.table[idOf(x.num)].pts += x.placing; mt.table[idOf(x.num)].laps += x.lapsToOverall; }
    // fatigue: what each rider burned tonight stays in his legs (the engine's own six-day rule, with the soigneur's help for your pair)
    spec.field.forEach((f, i) => {
      const u = H.use[i + 1]; if (!u) return;
      ['S', 'R'].forEach((type, k) => {
        const r = G.riders[f[type].rid], ft = mt.fat[r.id] || (mt.fat[r.id] = { n: 0, t: 6 }), x = u[k];
        if (x.rode) { let add = x.used * (CFG.fatUse[0] - CFG.fatUse[1] * r.stats.resil / 100) + (x.crashFat || 0) * 0.5; if (has(r, 'iron')) add *= 0.85; if (f.id === 'P') { (mt.rode[r.id] || (mt.rode[r.id] = {}))[mt.night] = 1; } if (f.id === 'P') add *= (1 - 0.04 * staffLvl(G, 'soigneur')) * ((spec.goals && spec.goals[r.id] && spec.goals[r.id].fat) || 1); ft.n += add; }
        else ft.n = Math.max(0, ft.n - CFG.fatSkip);
      });
    });
    // injuries: a serious fall puts a rider out for a few nights
    for (const h of H.hurt || []) {
      const id = idOf(h.num), f = spec.field[h.num - 1], r = G.riders[f[h.k ? 'R' : 'S'].rid];
      let nights = rint(G, 2, 4); if (has(r, 'iron')) nights--; if (id === 'P') nights -= staffLvl(G, 'soigneur') >= 3 ? 1 : 0; nights = Math.max(1, nights);
      if (id === 'P') { if (r.team === 'P') { r.inj = nights; r.morale = clamp(r.morale - 6, 0, 100); } out.notes.push(rname(r) + ' is hurt in a fall and misses ' + nights + ' night' + (nights > 1 ? 's' : '') + '.'); news(G, rname(r) + ' goes down hard in the ' + EVNAME[ev.event].toLowerCase() + ' and is out for ' + nights + ' night' + (nights > 1 ? 's' : '') + '.', 'bad'); sat(G, 'sober', -3); }
      else { const t = rivalOf(G, id); t.inj[h.k] = nights; mt.feed.push({ k: 'crash', t: r.last + ' (' + teamInfo(G, id).short + ') is out for ' + nights + ' nights after a fall.' }); }
    }
    // the player's night: wins, sprints, laps, primes, exposure
    let x = 0; const mad = ev.event === 'madison';
    ps.events++;
    if (me.pos <= 3) { ps.top3[ev.event] = (ps.top3[ev.event] || 0) + 1; x += [X.win, X.second, X.third][me.pos - 1] * (mad ? X.madMul : 1); }
    if (me.pos === 1) {
      ps.wins[ev.event] = (ps.wins[ev.event] || 0) + 1; ps.nWins++; G.stats.wins++;
      out.prize = Math.round((mad ? CFG.eventPrize.madison : CFG.eventPrize.other) * city.purse); money(G, out.prize, 'Prize: ' + ev.label.split(' (')[0] + ', night ' + mt.night, 'prize'); ps.prizeCash += out.prize;
      for (const type of ['S', 'R']) { const r = G.riders[spec.field[6][type].rid]; if (r.team === 'P') { r.morale = clamp(r.morale + 2, 0, 100); r.wins++; r.pop = Math.min(99, r.pop + 1); } }
    }
    const sw = (H.sprints || []).filter(s => s.order[0] === 7).length; ps.sprints += sw; x += sw * X.sprint;
    const lw = (H.moves || []).filter(m => m.laps && m.laps.includes(7)).length; ps.laps += lw; x += lw * X.lap;
    const mv = (H.moves || []).filter(m => m.teams.includes(7)).length; ps.moves += mv; x += mv * X.move;
    { const js = spec.goals && Object.values(spec.goals).some(g => g.g === 'jersey'); if (js && !(SIM.EVENTS[spec.event] || {}).tt) { const bonus = 0.8 + mv * 1.2 + sw * 0.5; x += bonus; ps.flash = (ps.flash || 0) + bonus; } }      // daring racing is seen, whatever the result
    const cr = (H.use[7] || []).reduce((a, u) => a + (u.crashes || 0), 0); ps.crashes += cr; if (cr) mt.crashTonight = true;
    for (const p of mt.primes) if (p.ei === mt.ei && !p.done) {
      let num = null;
      if (p.kind === 'win') num = H.res[0].num; else { const s = (H.sprints || []).find(q => q.lap === p.lap); num = s ? s.order[0] : null; }
      p.done = true; p.to = num ? idOf(num) : null;
      if (num === 7) { money(G, p.amount, 'Prime from ' + p.donor, 'prize'); ps.primes++; ps.primeCash += p.amount; x += X.prime; if (p.own) sat(G, p.own, 3); }
      else if (p.own && num) sat(G, p.own, -1);
      out.primes.push(p);
    }
    showman(G, spec, sw + (me.pos === 1 ? 1 : 0));
    ps.x += x; mt.xNight += x;
    const row = { night: mt.night, ei: mt.ei, event: ev.event, label: ev.label, pos: me.pos, placing: me.placing, lapsTo: me.lapsToOverall, top: H.res.slice(0, 3).map(r => idOf(r.num)), time: me.time, x: r1(x), sprints: sw, laps: lw };
    mt.results.push(row); out.row = row; out.res = H.res.map(r => Object.assign({ id: idOf(r.num) }, r));
    mt.ei++; mt.retry = 0;
    if (mt.ei >= MG.nightProgramme(mt.night).length) endNight(G);
    return out;
  }
  MG.applyResult = applyResult;
  function showman(G, spec, n) { if (!n) return; for (const type of ['S', 'R']) { const r = G.riders[spec.field[6][type].rid]; if (has(r, 'showman')) G.fans = Math.round(G.fans * (1 + 0.006 * n)) + 4 * n; } }

  // ---------- the night is over ----------
  function goalMet(G, g) {
    const ps = G.mt.ps, w = ps.wins, t3 = ps.top3, pos = myPos(G), v = (a, ks) => ks.reduce((s, k) => s + (a[k] || 0), 0);
    switch (g.id) {
      case 'podium': return pos <= 3; case 'topn': return pos <= g.n;
      case 'sprints': return ps.sprints >= g.n; case 'laps': return ps.laps >= g.n; case 'eventwin': return ps.nWins >= g.n;
      case 'elim': return v(g.soft ? t3 : w, ['elim', 'teamelim']) > 0; case 'flying': return v(g.soft ? t3 : w, ['flying']) > 0;
      case 'tt': return v(g.soft ? t3 : w, ['flying', 'tt500']) > 0; case 'madison': return v(g.soft ? t3 : w, ['madison']) > 0;
      case 'clean': return ps.crashes === 0; case 'crowd': return (G.fans / G.mt.startFans - 1) * 100 >= g.n;
      case 'leader': return (g.soft ? ps.top5Nights : ps.ledNights) > 0;
    }
    return false;
  }
  MG.goalMet = goalMet;
  MG.goalFinal = g => ['podium', 'topn', 'clean', 'crowd'].includes(g.id);       // only known for certain when the meeting ends
  function endNight(G) {
    const mt = G.mt, ps = mt.ps, X = CFG.expo, pos = myPos(G), sum = { night: mt.night, pos, lines: [], sat: [] };
    if (pos === 1) { ps.ledNights++; mt.xNight += X.lead; } else if (pos <= 3) mt.xNight += X.top3;
    if (pos <= 5) ps.top5Nights++;
    // supporters
    const L = ridersOf(G, 'P'), home = D.CITIES[mt.ci].id === 'ghent' ? 2 : (L.S.nat === D.CITIES[mt.ci].nat || L.R.nat === D.CITIES[mt.ci].nat) ? 1.4 : 1;
    const gain = Math.round(mt.xNight * CFG.fansPerExpo * (1 + 0.15 * G.fac.cafe) * home * (1 + Math.sqrt(G.fans) / 45));
    G.fans += gain; sum.fans = gain;
    // sponsors watch the night
    for (const d of deals(G)) {
      const kind = MG.slotKind(d.slot), need = (0.6 + ((d.rep0 || G.rep) + G.rep) / 2 / 15) * CFG.satNeed[kind], dv = (clamp((mt.xNight - need) * 0.4, -1.0, 1.8) + (G.fac.vip ? 0.12 * G.fac.vip : 0)) * MG.mktWeight(spOf(d.sid), D.CITIES[mt.ci].nat);
      d.sat = clamp(d.sat + dv, 0, 100); sum.sat.push({ sid: d.sid, d: r1(dv) });
    }
    // promises made for tonight
    const nres = mt.results.filter(r => r.night === mt.night);
    for (const p of mt.promises.filter(p => p.night === mt.night && !p.done)) {
      const ok = p.kind === 'lap' ? nres.some(r => r.laps > 0) : p.kind === 'sprint' ? nres.some(r => r.sprints > 0) : p.kind === 'win' ? nres.some(r => r.pos === 1) : p.kind === 'top3' ? nres.some(r => r.pos <= 3) : p.kind === 'nocrash' ? !mt.crashTonight : false;
      p.done = true; const res = MG.applyEff(G, ok ? p.ok : p.fail, p.ctx || {});
      sum.lines.push((ok ? 'Promise kept: ' : 'Promise broken: ') + p.text + (res.length ? ' (' + res.join(', ') + ')' : ''));
    }
    addChem(G, 2 * ((has(L.S, 'hands') || has(L.R, 'hands')) ? 2 : 1) * ((has(L.S, 'mentor') || has(L.R, 'mentor')) ? 1.5 : 1));
    for (const b of G.team.buffs) if (b.nights) b.nights--;
    G.team.buffs = G.team.buffs.filter(b => b.season || b.nights > 0);
    sum.x = r1(mt.xNight); sum.table = ranking(G);
    sum.heads = MG.headlines ? MG.headlines(G, nres, pos) : [];
    for (const h of sum.heads) news(G, h, 'press');
    mt.nights.push(sum); mt.sum = sum;
    mt.phase = mt.night >= 6 ? 'final' : 'nightEnd';
    G.card = mt.night < 6 && MG.drawCard ? MG.drawCard(G, 'night') : null;
    return sum;
  }
  MG.PLANS = {
    massage: { name: 'Massage and an early night', d: 'The soigneur gets to work and the lights go out at one. A quarter less fatigue carried into tomorrow.' },
    sponsor: { name: "An evening at the sponsors' table", d: 'Smiles, handshakes and the same three questions. Your two biggest sponsors are pleased; the riders get to bed late.' },
    bar: { name: 'A drink with the supporters', d: "An hour in the supporters' bar. The fan club grows and spirits lift; the legs pay for it tomorrow." },
    brief: { name: 'Video and a tactical briefing', d: 'The pair go over tonight\'s Madisons together: their changeovers improve and they read the wheels better tomorrow.' }
  };
  function sleep(G, plan) {
    const mt = G.mt, L = ridersOf(G, 'P'), pair = [L.S, L.R], lines = [];
    let cut = 0;
    const tire = (r, d) => MG.tire(G, r, d);
    if (plan === 'massage') { cut = 0.10; lines.push('Massage and bed: both riders wake up fresher.'); }
    if (plan === 'sponsor') {
      const m = pair.reduce((a, r) => a + (has(r, 'charmer') ? 1.5 : has(r, 'shy') ? 0.5 : 1), 0) / 2;
      const ds = deals(G).sort((a, b) => b.fee - a.fee).slice(0, 2); for (const d of ds) d.sat = clamp(d.sat + 3.5 * m, 0, 100);
      for (const r of pair) { tire(r, 3); if (has(r, 'monk')) r.morale = clamp(r.morale - 2, 0, 100); }
      lines.push(ds.length ? 'An evening with ' + ds.map(d => spOf(d.sid).short).join(' and ') + ': they go home happy' + (m > 1.2 ? ' (your charmer worked the table)' : m < 0.8 ? ' (though one of your riders barely spoke)' : '') + '.' : 'There was no sponsor to entertain.');
    }
    if (plan === 'bar') {
      const bv = pair.some(r => has(r, 'bonvivant')); const g = Math.round(G.fans * 0.035 * (bv ? 2 : 1)) + 15; G.fans += g;
      for (const r of pair) { const b = has(r, 'bonvivant'); tire(r, b ? 7 : 4); r.morale = clamp(r.morale + (b ? 6 : 3), 0, 100); }
      lines.push('An hour in the supporters\' bar: ' + g + ' new members' + (bv ? ', and your bon vivant led the singing' : '') + '.');
    }
    if (plan === 'brief') { addChem(G, 3); G.team.buffs.push({ who: 'both', stats: { draft: 1.5 }, nights: 1, label: 'Briefed' }); lines.push('The pair went through the video together.'); }
    // sleep: most of tonight goes, the rest is carried through the week
    const base = clamp(CFG.fatCarry - 0.03 * staffLvl(G, 'soigneur') - 0.025 * G.fac.cabin, 0.2, 0.5);
    for (const id in mt.fat) {
      const r = G.riders[id]; if (!r) continue; const f = mt.fat[id], mine = r.team === 'P' || (mt.standin.PS === id || mt.standin.PR === id);
      let c = mine ? base - cut : 0.36; if (has(r, 'fragile')) c *= 1.15; if (has(r, 'iron')) c *= 0.9;
      f.t = (f.t + f.n) * c + ((mt.pend && mt.pend[id]) || 0); f.n = 0;
    }
    mt.pend = {};
    for (const r of squad(G)) if (r.inj > 0) r.inj--;
    for (const t of G.rivals) t.inj = t.inj.map(n => Math.max(0, n - 1));
    mt.plan = plan; mt.night++; mt.ei = 0; mt.xNight = 0; mt.crashTonight = false; mt.phase = 'night'; mt.sum = null;
    genPrimes(G); defaultOrders(G);
    return lines;
  }
  MG.sleep = sleep;
  MG.tire = (G, r, d) => { if (!r) return; if (G.mt) { G.mt.pend = G.mt.pend || {}; G.mt.pend[r.id] = (G.mt.pend[r.id] || 0) + d; } else r.wk = (r.wk || 0) + d; };

  // ---------- the meeting is over: the money, the sponsors, the standings ----------
  function endMeeting(G) {
    const mt = G.mt, city = D.CITIES[mt.ci], rk = ranking(G), pos = myPos(G), rep = { city: city.name, race: city.race, pos, items: [], lines: [], goals: [] };
    const add = (a, l, c) => { money(G, a, l, c); rep.items.push({ a: Math.round(a), l }); };
    rep.items.push({ a: mt.startMoney, l: 'Start money (paid on arrival)', paid: true }, { a: -mt.travel, l: 'Travel and hotel (paid on arrival)', paid: true });
    if (mt.ps.prizeCash + mt.ps.primeCash) rep.items.push({ a: mt.ps.prizeCash + mt.ps.primeCash, l: 'Race prizes and primes (paid on the night)', paid: true });
    add(CFG.purse[pos - 1] * city.purse, 'Final classification: ' + ord(pos), 'prize');
    for (const d of deals(G)) {
      add(d.fee, spOf(d.sid).short + ' — retainer', 'sponsors');
      // a sponsor judges every meeting; at meetings in its own markets the wish is worth more, in money and in mood
      const mw = MG.mktWeight(spOf(d.sid), city.nat);
      { const ok = goalMet(G, d.goal), bonus = Math.round(d.bonus * mw / 50) * 50; rep.goals.push({ sid: d.sid, text: MG.goalText(d.goal), ok, bonus, mw });
        if (ok) { add(bonus, spOf(d.sid).short + ' — bonus: ' + MG.goalText(d.goal).toLowerCase() + (mw > 1 ? ' (home market +' + Math.round((mw - 1) * 100) + '%)' : ''), 'sponsors'); d.sat = clamp(d.sat + 6 * mw, 0, 100); }
        else d.sat = clamp(d.sat - (d.style === 'bonus' ? 2 : 3) * mw, 0, 100); }
      const kind = MG.slotKind(d.slot), w = (kind === 'title' ? 1 : kind === 'co' ? 0.7 : 0.4) * mw, want = clamp(Math.round(11 - mt.startRep / 9.5), 2, 10);
      d.sat = clamp(d.sat + clamp((want - pos) * 1.1, -6, 6) * w * (city.id === 'ghent' ? 2 : 1) - 1, 0, 100);
      { const tier = spOf(d.sid).tier, cm = staffLvl(G, 'commercial'); if ((tier === 3 && cm < 1) || (tier === 4 && cm < 2)) { d.sat = clamp(d.sat - 2.5, 0, 100); d.neglect = true; } else d.neglect = false; }      // a big firm expects somebody to return its calls      // and a little wear every meeting: sponsors need looking after
    }
    const merch = G.fans * CFG.merch * (1 + 0.25 * G.fac.cafe); if (merch >= 50) add(merch, "Supporters' club: scarves, caps and subs", 'fans');
    if (G.fac.vip) add(CFG.vipIncome * G.fac.vip * city.purse, 'VIP table guests', 'fans');
    for (const r of squad(G)) add(-r.wage, 'Wages: ' + rname(r), 'riders');
    for (const role in G.staff) if (G.staff[role]) add(-G.staff[role].wage, 'Wages: ' + G.staff[role].name.split(' (')[0], 'staff');
    add(-CFG.kit, 'Tyres, kit and laundry', 'kit'); add(-CFG.fixed, 'Licences, insurance and the van', 'kit');
    if (G.cash < 0) { const i = Math.round(-G.cash * CFG.overdraft); add(-i, 'Overdraft interest', 'bank'); rep.lines.push('You are overdrawn. The bank charges ' + eur(i) + ' and would like a word.'); }
    // series, reputation, moods
    const pts = CFG.seriesPts.map(p => Math.round(p * city.series));
    rk.forEach((x, i) => { G.series[x.id] += pts[i]; });
    rep.seriesPts = pts[pos - 1];
    const target = 100 - (pos - 1) * 8.5; G.rep = r1(clamp(G.rep + (target - G.rep) * 0.25 * (city.id === 'ghent' ? 1.4 : 1), 3, 100));
    const want = clamp(Math.round(11 - mt.startRep / 9.5), 2, 10);
    for (const r of squad(G)) {
      let d = (want - pos) * 1.6 + (pos <= 3 ? 4 : 0);
      if (has(r, 'mercenary')) d = (mt.ps.prizeCash + mt.ps.primeCash + CFG.purse[pos - 1] * city.purse) / 1500 - 4;
      if (r.id !== G.team.S && r.id !== G.team.R) d = -2;        // a reserve who never rode
      r.morale = clamp(r.morale + d + (50 - r.morale) * 0.1, 0, 100);
      r.pop = clamp(r.pop + (pos <= 3 ? 2 : pos <= 6 ? 1 : 0), 0, 99);
    }
    if (pos === 1) { G.palmares.push({ s: G.season, t: city.race }); news(G, MG.teamName(G) + ' win the ' + city.race + '!', 'good'); }
    // sponsors who have had enough
    for (const d of deals(G)) {
      if (d.sat < 10) { MG.dropDeal(G, d.slot, 'has seen enough and tears up the contract'); rep.lines.push(spOf(d.sid).name + ' has walked away.'); }
      else if (d.sat < 25 && !d.warned) { d.warned = true; rep.lines.push(spOf(d.sid).owner + ' of ' + spOf(d.sid).short + ' is unhappy and says so. One more meeting like that and they are gone.'); news(G, spOf(d.sid).owner + ' (' + spOf(d.sid).short + ') is "reviewing the partnership".', 'bad'); }
      else if (d.sat >= 40) d.warned = false;
    }
    G.fans = Math.max(100, Math.round(G.fans * (mt.ps.x < 6 ? 0.96 : 0.99)));
    G.history.push({ s: G.season, m: G.mi, city: city.id, pos, top: rk.slice(0, 3).map(x => x.id), wins: mt.ps.nWins, table: rk });
    G.stats.meetings++;
    if (MG.seasonAfter) MG.seasonAfter(G);
    if (MG.rivalAfter) MG.rivalAfter(G);
    for (const k in mt.standin) delete G.riders[mt.standin[k]];
    rep.net = rep.items.reduce((a, x) => a + x.a, 0); rep.cash = G.cash; rep.rk = rk; rep.ps = mt.ps; rep.fans = G.fans - mt.startFans;
    G.lastReport = rep; G.mt = null; G.card = null; G.mi++;
    // between meetings: offers for empty places on the jersey, a new look at the market
    G.offers = G.offers.filter(o => { o.age = (o.age || 0) + 1; return o.age < 2; });
    for (const kind of ['title', 'co', 'minor']) if (MG.freeSlot(G, kind) && !G.offers.some(o => o.kind === kind) && rnd(G) < 0.6 + 0.1 * staffLvl(G, 'commercial')) G.offers = G.offers.concat(MG.makeOffers(G, kind, kind === 'title' ? 2 : 1 + (rnd(G) < 0.5 ? 1 : 0), {}));
    MG.refreshMarket(G, false);
    if (G.cash < CFG.foldAt) { G.phase = 'over'; G.over = 'The bank has called in the overdraft. The team folds ' + (G.mi < 6 ? 'before the next meeting' : 'at the end of the winter') + '.'; return rep; }
    if (G.mi >= 6) endSeason(G); else { G.phase = 'hub'; if (MG.drawCard) G.card = MG.drawCard(G, 'week'); }
    return rep;
  }
  MG.endMeeting = endMeeting;

  // ---------- the winter is over ----------
  function seriesTable(G) { return SLOT_IDS.map(id => ({ id, pts: G.series[id] })).sort((a, b) => (b.pts - a.pts) || (SLOT_IDS.indexOf(a.id) - SLOT_IDS.indexOf(b.id))); }
  MG.seriesTable = seriesTable;
  function ageRider(G, r) {
    r.age++;
    const g = CFG.GROUPS, bump = (ks, d) => { for (const k of ks) r.stats[k] = r1(clamp(r.stats[k] + d * (0.6 + rnd(G) * 0.8), 20, 97)); };
    if (r.age <= 24) { const f = clamp((r.pot - ov(r)) / 6, 0, 1); bump(g.speed, 0.5 * f); bump(g.engine, 0.5 * f); bump(g.craft, 0.4); }
    if (r.age >= 31) bump(g.speed, -(r.age - 30) * 0.28);
    if (r.age >= 33) bump(g.engine, -(r.age - 32) * 0.22);
    if (r.age >= 28 && r.age <= 34) bump(g.craft, 0.25);
  }
  function endSeason(G) {
    const tb = seriesTable(G), pos = tb.findIndex(x => x.id === 'P') + 1, S = { season: G.season, pos, table: tb, lines: [], left: [], renew: [] };
    money(G, CFG.seriesPrize[pos - 1], 'Winter series: ' + ord(pos) + ' overall', 'prize'); S.prize = CFG.seriesPrize[pos - 1];
    if (G.seasonGoal && G.sponsors.title) {
      const ok = pos <= G.seasonGoal.pos, t = G.sponsors.title;
      if (ok) { money(G, G.seasonGoal.bonus, spOf(t.sid).short + ' — season target met', 'sponsors'); t.sat = clamp(t.sat + 10, 0, 100); S.lines.push('Season target met (top ' + G.seasonGoal.pos + '): ' + spOf(t.sid).owner + ' pays a bonus of ' + eur(G.seasonGoal.bonus) + '.'); }
      else { t.sat = clamp(t.sat - (pos - G.seasonGoal.pos >= 3 ? 15 : 7), 0, 100); S.lines.push('Season target missed (top ' + G.seasonGoal.pos + ' was asked, you finished ' + ord(pos) + '). ' + spOf(t.sid).owner + ' is not pleased.'); }
    }
    if (pos === 1) G.palmares.push({ s: G.season, t: 'Winter series, overall' });
    // sponsors: contracts run down; the happy ones offer new terms, the unhappy ones leave
    G.offers = [];
    for (const d of deals(G)) {
      d.years--;
      if (d.years > 0) { d.sat = r1(d.sat + (55 - d.sat) * 0.3); continue; }
      const sp = spOf(d.sid), kind = MG.slotKind(d.slot);
      G.sponsors[d.slot] = null;
      if (d.sat >= 45) { const fee = Math.round(d.fee * (0.66 + d.sat / 150) / 100) * 100; G.offers.push({ sid: d.sid, kind, style: d.style, years: d.sat >= 70 ? 2 : 1, goal: MG.makeGoal(G, sp), fee, bonus: Math.round(fee * (d.style === 'bonus' ? 1.25 : 0.35) / 100) * 100, upfront: 0, renew: true, satWas: d.sat }); S.renew.push(sp.name); }
      else { S.left.push(sp.name); news(G, sp.name + ' will not renew. ' + sp.owner + ': "We wish the team every success elsewhere."', 'bad'); }
    }
    // riders: a year older; contracts run down
    for (const r of Object.values(G.riders)) { if (r.team === 'standin') { delete G.riders[r.id]; continue; } ageRider(G, r); }
    S.riders = [];
    for (const r of squad(G)) {
      r.years--; r.form = 0;
      if (r.age >= 36 && rnd(G) < 0.35 + 0.2 * (r.age - 36)) { S.riders.push(rname(r) + ' (' + r.age + ') retires.'); retire(G, r); continue; }
      if (r.years <= 0) {
        if (r.morale < 30) { S.riders.push(rname(r) + ' has had enough and leaves at the end of his contract.'); r.team = null; if (G.team.S === r.id) G.team.S = null; if (G.team.R === r.id) G.team.R = null; G.market.riders.push(r.id); }
        else { r.renew = Math.round(MG.askFor(G, r) * (r.morale >= 70 ? 0.95 : 1.1) / 100) * 100; S.riders.push(rname(r) + ' is out of contract and asks ' + eur(r.renew) + ' a meeting to stay.'); }
      }
    }
    // rivals: age, retire, change riders; their strength drifts
    for (const t of G.rivals) {
      t.q = clamp(t.q + (rnd(G) - 0.5) * 1.4 + (pos <= 3 ? 0.5 : 0.1), -5, 6.5); if (MG.rivalLevels) MG.rivalLevels(t);      // the others do not stand still, least of all when you start beating them
      const sq = MG.rivalSquad ? MG.rivalSquad(G, t) : { S: [t.S], R: [t.R] };
      for (const k of ['S', 'R']) for (let si = 0; si < sq[k].length; si++) {
        const r = G.riders[sq[k][si]]; if (!r) continue; r.years--;
        const gone = r.age >= 36 && rnd(G) < 0.5, moves = !gone && r.years <= 0 && rnd(G) < 0.35;
        if (gone || moves) {
          const n = MG.genRider(G, k, (MG.rivalSlotQ ? MG.rivalSlotQ(t, k, si) : t.q) + (rnd(G) - 0.5) * 1.2, rnd(G) < 0.8 ? rivalData(t.id).nat : pick(G, Object.keys(D.NAMES))); n.team = t.id; n.years = rint(G, 1, 3); sq[k][si] = n.id; if (!si) t[k] = n.id;
          if (gone) delete G.riders[r.id]; else { r.team = null; r.years = 0; r.wasRival = teamInfo(G, t.id).short; G.market.riders.push(r.id); S.lines.push(rname(r) + ' leaves ' + teamInfo(G, t.id).short + ' and is looking for a team.'); }
        } else if (r.years <= 0) r.years = rint(G, 1, 2);
      }
    }
    G.rep = r1(clamp(G.rep + (100 - (pos - 1) * 8.5 - G.rep) * 0.2, 3, 100));
    G.seasonEnd = S; G.history.push({ s: G.season, series: pos });
    G.season++; G.mi = 0; for (const id of SLOT_IDS) G.series[id] = 0;
    G.seen = {}; G.flags = {}; G.team.buffs = []; G.seasonGoal = null; G.pre = true;
    if (MG.seasonReset) MG.seasonReset(G);
    MG.refreshMarket(G, true); MG.autoPair(G);
    for (const kind of ['title', 'co', 'minor']) { const have = G.offers.filter(o => o.kind === kind).length, want = kind === 'title' ? (G.sponsors.title ? 0 : 3) : kind === 'co' ? (G.sponsors.co ? 0 : 2) : ['m1', 'm2', 'm3'].filter(s => !G.sponsors[s]).length; if (want > have) G.offers = G.offers.concat(MG.makeOffers(G, kind, want - have + (kind === 'minor' ? 1 : 0), {})); }
    G.phase = 'seasonEnd';
    return S;
  }
  function retire(G, r) { if (G.team.S === r.id) G.team.S = null; if (G.team.R === r.id) G.team.R = null; delete G.riders[r.id]; }
  // a rider out of contract: keep him on new terms, or let him go
  MG.renewRider = (G, id, years) => { const r = G.riders[id]; if (!r || !r.renew) return; r.wage = r.renew; r.years = years || 2; delete r.renew; r.morale = clamp(r.morale + 4, 0, 100); };
  MG.letGo = (G, id) => { const r = G.riders[id]; if (!r) return; delete r.renew; r.team = null; r.years = 0; if (G.team.S === id) G.team.S = null; if (G.team.R === id) G.team.R = null; G.market.riders.push(id); MG.autoPair(G); };
  // ready to travel? returns the reason if not
  // a place left empty is not fatal: the organiser lends a local amateur for the meeting, as he does for a rider who is hurt
  MG.shortHanded = G => MG.ridersFor ? Math.max(0, 2 - MG.ridersFor(G, Math.min(5, G.mi)).length) : (MG.autoPair(G), ['S', 'R'].filter(t => !G.team[t] || !G.riders[G.team[t]]).length);
  MG.ready = G => {
    const sq = squad(G); if (sq.some(r => r.renew)) return 'A rider is out of contract: renew him or let him go (Squad).';
    if (MG.planIssue) { const pi = MG.planIssue(G, G.mi); if (pi) return pi; }
    return '';
  };
})();
