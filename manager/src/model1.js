/* ============================================================
   SIX-DAY MANAGER — the management model (no DOM, no racing): riders, money, sponsors, staff, training, seasons.
   The race engine (SIM) is never changed. It is handed a field of riders and hands back results.
   ============================================================ */
const MG = { D: MGR_DATA, V: 1 };
(() => {
  const D = MG.D;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const r1 = x => Math.round(x * 10) / 10;
  MG.clamp = clamp;

  // ---------- tuning: every number that sets the balance of the management game ----------
  const CFG = MG.CFG = {
    startCash: 45000, startRep: 22, startFans: 400,
    foldAt: -45000, overdraft: 0.04,
    // the stat ranges the race engine was tuned on: [middle, half-width] by rider type
    MID: {
      S: { top: [85, 7], acc: [81, 9], thr: [54, 8], sprEnd: [49, 11], rec: [55, 15], stam: [51, 11], resil: [55, 15], draft: [67, 17], hand: [70, 20], sling: [65, 25], tt: [50, 20], derny: [50, 20] },
      R: { top: [57, 9], acc: [55, 10], thr: [82, 10], sprEnd: [90, 8], rec: [70, 15], stam: [81, 11], resil: [75, 15], draft: [62, 17], hand: [65, 20], sling: [65, 25], tt: [70, 20], derny: [67, 22] }
    },
    // how much each stat counts towards the one-number rating shown for a rider
    W: {      // from 720 test races on the engine: least squares of finishing place on each stat, by event (see the spec)
      S: { top: 0.28, thr: 0.17, rec: 0.12, sprEnd: 0.08, acc: 0.08, stam: 0.07, draft: 0.05, hand: 0.05, tt: 0.04, resil: 0.03, sling: 0.03 },
      R: { thr: 0.26, top: 0.14, stam: 0.14, tt: 0.08, rec: 0.08, sprEnd: 0.08, acc: 0.06, draft: 0.05, resil: 0.04, hand: 0.04, sling: 0.03 }
    },
    noise: 0.35,               // spread of each stat round the rider's level, as a share of the engine's half-width
    ovBase: 68, ovPer: 2.2,    // rating = 68 for an average pro, 2.2 per stat point above or below
    GROUPS: { speed: ['top', 'acc', 'sprEnd'], engine: ['thr', 'stam', 'rec', 'resil'], craft: ['hand', 'sling', 'draft', 'tt'] },
    trainGain: 0.34, trainFat: { rest: 0, sharpen: 3, develop: 7 }, trainForm: { rest: 0.8, sharpen: 1.6, develop: -0.4 },
    planCap: 2, dropBonus: 1.3, dropLoss: 0.6,      // a block's gain is three stats' worth, shared over the plan's stats (at most twice the usual on any one); letting one stat go adds 30% and costs it 0.6 of a block
    formShift: 0.6, moraleShift: 0.8, traitShift: 0.8, homeShift: 1.0, crowdShift: 0.8,
    wageBase: 2600, wageGrow: 1.14, signMul: 1.5,
    staffWage: l => Math.round(700 * Math.pow(l, 1.55) / 50) * 50,
    staffFee: l => Math.round(1500 * l * l / 100) * 100,
    fee: { title: [0, 7000, 10500, 17000, 27000], co: [0, 3400, 5200, 8500, 13000], minor: [0, 1200, 1900, 3000, 4400] },
    startMoney: { base: 1500, rep: 85, pop: 20, home: 1200 },
    purse: [12000, 8000, 5500, 4200, 3500, 3000, 2500, 2100, 1800, 1500, 1300, 1100],      // the team's share: riders and helpers split the rest, as they always have
    eventPrize: { madison: 400, other: 200 },
    seriesPts: [20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3],
    seriesPrize: [20000, 13000, 9000, 7000, 5500, 4500, 3500, 2800, 2300, 1900, 1600, 1300],
    merch: 0.4, vipIncome: 1200, kit: 2400, fixed: 1500,
    fatCarry: 0.40, fatUse: [0.30, 0.15], fatSkip: 4, fatCap: 85,
    aggr: { normal: 1.0 },
    expo: { win: 3, second: 2, third: 1, madMul: 1.5, sprint: 1, lap: 2.5, move: 0.4, prime: 1, lead: 4, top3: 2 },
    satNeed: { title: 1, co: 0.8, minor: 0.6 },
    fansPerExpo: 7
  };
  const STATS = MG.STATS = ['top', 'acc', 'thr', 'sprEnd', 'rec', 'stam', 'resil', 'draft', 'hand', 'sling', 'tt', 'derny'];
  MG.STAT_NAMES = { top: 'Top speed', acc: 'Acceleration', thr: 'Threshold', sprEnd: 'Sprint endurance', rec: 'Recovery', stam: 'Stamina', resil: 'Resilience', draft: 'Drafting', hand: 'Bike handling', sling: 'Hand sling', tt: 'Time trial', derny: 'Derny' };

  // ---------- random numbers: the state lives in the save, so a loaded game carries on the same ----------
  function rnd(G) { G.rs = (G.rs + 0x6D2B79F5) | 0; let t = Math.imul(G.rs ^ (G.rs >>> 15), 1 | G.rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const pick = (G, a) => a[Math.floor(rnd(G) * a.length)];
  const rint = (G, a, b) => a + Math.floor(rnd(G) * (b - a + 1));
  function shuffle(G, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(G) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  MG.rnd = rnd; MG.pick = pick; MG.rint = rint; MG.shuffle = shuffle;

  // ---------- riders ----------
  function ovOf(type, stats) { const W = CFG.W[type], M = CFG.MID[type]; let s = 0; for (const k in W) s += W[k] * (stats[k] - M[k][0]); return CFG.ovBase + CFG.ovPer * s; }
  const ov = r => ovOf(r.type, r.stats);
  MG.ov = ov;
  function wageFor(r) {
    const o = ov(r), age = r.age;
    let w = CFG.wageBase * Math.pow(CFG.wageGrow, o - 60) * (1 + r.pop / 220);
    if (age <= 22) w *= 0.8; if (age >= 34) w *= 0.85;
    if (r.traits.includes('mercenary')) w *= 1.2;
    return Math.max(1200, Math.round(w / 100) * 100);
  }
  MG.wageFor = wageFor;
  function newName(G, nat) {
    const N = D.NAMES[nat] || D.NAMES.BEL;
    for (let i = 0; i < 40; i++) { const f = pick(G, N.f), l = pick(G, N.l); if (!Object.values(G.riders).some(r => r.last === l)) return [f, l]; }
    return [pick(G, N.f), pick(G, N.l)];
  }
  function genRider(G, type, q, nat, o) {
    o = o || {};
    const M = CFG.MID[type], stats = {};
    for (const k of STATS) stats[k] = r1(clamp(M[k][0] + q + (rnd(G) * 2 - 1) * M[k][1] * CFG.noise, 20, 97));
    const age = o.age || rint(G, 21, 34), nm = newName(G, nat);
    const r = { id: 'x' + (G.nid++), first: nm[0], last: nm[1], nat, type, age, stats, traits: [], morale: 60, form: 0, pop: 0, team: null, years: 0, wage: 0, inj: 0, train: 'sharpen', wins: 0 };
    const o0 = ov(r);
    r.pot = r1(o0 + (age < 28 ? (28 - age) * (0.35 + rnd(G) * 0.95) : 0) + 0.5);
    if (o.pot) r.pot = r1(Math.max(r.pot, o0 + o.pot));
    const all = Object.keys(D.TRAITS).filter(t => (t !== 'mentor' || age >= 30) && !(t === 'diesel' && r.traits.includes('flyer')));
    const n = rnd(G) < 0.3 ? 2 : 1;
    while (r.traits.length < n) { const t = pick(G, all); if (r.traits.includes(t)) continue; if ((t === 'diesel' && r.traits.includes('flyer')) || (t === 'flyer' && r.traits.includes('diesel')) || (t === 'shy' && r.traits.includes('charmer')) || (t === 'charmer' && r.traits.includes('shy')) || (t === 'iron' && r.traits.includes('fragile')) || (t === 'fragile' && r.traits.includes('iron'))) continue; r.traits.push(t); }
    r.pop = Math.round(clamp(8 + (o0 - 60) * 2.4 + rnd(G) * 14 + (r.traits.includes('showman') ? 10 : 0), 2, 95));
    r.wage = wageFor(r);
    G.riders[r.id] = r;
    return r;
  }
  MG.genRider = genRider;
  const rname = r => r.first + ' ' + r.last;
  MG.rname = rname;
  const has = (r, t) => r.traits.includes(t);

  // ---------- the player's set-up ----------
  const staffLvl = (G, role) => (G.staff[role] ? G.staff[role].level : 0);
  MG.staffLvl = staffLvl;
  const lineup = G => ({ S: G.riders[G.team.S], R: G.riders[G.team.R] });
  MG.lineup = lineup;
  const squad = G => Object.values(G.riders).filter(r => r.team === 'P');
  MG.squad = squad;
  const chemKey = (a, b) => [a, b].sort().join('|');
  function chem(G) { const k = chemKey(G.team.S, G.team.R); if (G.chem[k] === undefined) G.chem[k] = 30; return G.chem[k]; }
  function addChem(G, d) { const k = chemKey(G.team.S, G.team.R); G.chem[k] = clamp(chem(G) + d, 0, 100); }
  MG.chem = chem; MG.addChem = addChem;
  const deals = G => ['title', 'co', 'm1', 'm2', 'm3'].map(s => G.sponsors[s]).filter(Boolean);
  MG.deals = deals;
  const spOf = id => D.SPONSORS.find(s => s.id === id);
  MG.spOf = spOf;
  function teamName(G) {
    const t = G.sponsors.title, c = G.sponsors.co;
    if (t && c) return spOf(t.sid).short + '–' + spOf(c.sid).short;
    if (t) return spOf(t.sid).name;
    if (c) return spOf(c.sid).name;
    return 'Team ' + G.manager + ' (no sponsor)';
  }
  MG.teamName = teamName;
  function teamCols(G) {
    const t = G.sponsors.title, c = G.sponsors.co;
    const a = t ? spOf(t.sid).col : c ? spOf(c.sid).col : ['#d8dee9', '#4c566a'];
    return [a[0], c && t ? spOf(c.sid).col[0] : a[1]];
  }
  MG.teamCols = teamCols;

  // ---------- money ----------
  function money(G, amount, label, cat) {
    amount = Math.round(amount); if (!amount) return;
    G.cash += amount;
    G.ledger.push({ s: G.season, m: G.mi, a: amount, l: label, c: cat || (amount > 0 ? 'in' : 'out') });
    if (G.ledger.length > 400) G.ledger.splice(0, G.ledger.length - 400);
  }
  MG.money = money;
  function news(G, text, kind) { G.news.unshift({ s: G.season, m: G.mi, n: G.mt ? G.mt.night : 0, t: text, k: kind || 'info' }); if (G.news.length > 80) G.news.length = 80; }
  MG.news = news;

  // ---------- new career ----------
  function newCareer(o) {
    o = o || {};
    const G = { v: MG.V, rs: (o.seed || Math.floor(Math.random() * 2e9)) | 0, nid: 1, season: 1, mi: 0, phase: 'setup', manager: o.name || 'De Ploegleider', diff: o.diff || 'normal',
      cash: CFG.startCash, rep: CFG.startRep, fans: CFG.startFans, riders: {}, team: { S: null, R: null, buffs: [], gear: 'std' }, chem: {},
      staff: { trainer: null, soigneur: null, mechanic: null, commercial: null, scout: null }, fac: { rollers: 0, cabin: 0, workshop: 0, camper: 0, vip: 0, cafe: 0 },
      sponsors: { title: null, co: null, m1: null, m2: null, m3: null }, offers: [], rivals: [], market: { riders: [], staff: [] },
      series: {}, mt: null, history: [], news: [], ledger: [], seen: {}, flags: {}, palmares: [], set: { crashes: true, speed: 8 }, seasonGoal: null, card: null, stats: { meetings: 0, wins: 0 } };
    G.seed0 = G.rs;
    if (G.diff === 'easy') { G.cash += 25000; G.rep += 6; }
    if (G.diff === 'hard') { G.cash -= 10000; }
    const dq = G.diff === 'easy' ? -1.0 : G.diff === 'hard' ? 0.8 : 0;
    for (const rv of D.RIVALS) {
      const t = { id: rv.id, q: rv.q + dq, S: null, R: null, form: [0, 0], inj: [0, 0] };
      const s = genRider(G, 'S', t.q + (rnd(G) - 0.5) * 1.2, rnd(G) < 0.8 ? rv.nat : pick(G, Object.keys(D.NAMES))), r = genRider(G, 'R', t.q + (rnd(G) - 0.5) * 1.2, rnd(G) < 0.8 ? rv.nat : pick(G, Object.keys(D.NAMES)));
      s.team = r.team = rv.id; s.years = rint(G, 1, 3); r.years = rint(G, 1, 3); t.S = s.id; t.R = r.id;
      G.rivals.push(t); G.series[rv.id] = 0;
    }
    G.series.P = 0;
    // three sprinters and three rollers to choose a first pair from: a youngster with a future, a solid pro, a fading name
    G.setup = { S: [], R: [], sponsors: [] };
    for (const type of ['S', 'R']) {
      const young = genRider(G, type, -4.2, 'BEL', { age: rint(G, 20, 22), pot: 7 }), pro = genRider(G, type, -2.4, pick(G, ['BEL', 'BEL', 'NED']), { age: rint(G, 26, 29) }), old = genRider(G, type, -1.2, pick(G, ['BEL', 'NED', 'GER', 'GBR']), { age: rint(G, 33, 35) });
      old.pop = Math.min(95, old.pop + 18); old.wage = wageFor(old);
      for (const x of [young, pro, old]) { x.years = 2; G.setup[type].push(x.id); }
    }
    // three first backers, all small and local
    G.setup.sponsors = makeOffers(G, 'title', 3, { tiers: [1, 2, 2], first: true });
    refreshMarket(G, true);
    return G;
  }
  MG.newCareer = newCareer;
  function finishSetup(G, sId, rId, offerIdx) {
    for (const id of G.setup.S.concat(G.setup.R)) if (id !== sId && id !== rId) { G.market.riders.push(id); }
    G.riders[sId].team = 'P'; G.riders[rId].team = 'P'; G.team.S = sId; G.team.R = rId;
    for (const id of [sId, rId]) money(G, -Math.round(G.riders[id].wage * 0.5), 'Signing-on: ' + rname(G.riders[id]), 'riders');
    signDeal(G, G.setup.sponsors[offerIdx]);
    // the two old hands who come with the team
    G.staff.soigneur = { name: D.STAFF_NAMES.soigneur[0][0], blurb: D.STAFF_NAMES.soigneur[0][1], level: 1, wage: CFG.staffWage(1) };
    G.staff.mechanic = { name: D.STAFF_NAMES.mechanic[0][0], blurb: D.STAFF_NAMES.mechanic[0][1], level: 1, wage: CFG.staffWage(1) };
    delete G.setup;
    G.offers = makeOffers(G, 'co', 1, {}); G.offers = G.offers.concat(makeOffers(G, 'minor', 2, {}));
    setSeasonGoal(G);
    if (MG.rivalSquad) G.rivals.forEach(t => MG.rivalSquad(G, t));      // the other teams name their reserves
    G.phase = 'preseason';
    news(G, 'A new team on the boards: ' + teamName(G) + ' will ride the winter series, starting in London.', 'good');
    return G;
  }
  MG.finishSetup = finishSetup;

  // ---------- sponsors ----------
  const SLOTS = MG.SLOTS = { title: 'Title sponsor', co: 'Co-sponsor', m1: 'Sleeve', m2: 'Shorts', m3: 'Helmet' };
  const slotKind = s => (s === 'title' || s === 'co' ? s : 'minor');
  MG.slotKind = slotKind;
  const taken = G => deals(G).map(d => d.sid).concat(G.offers.map(o => o.sid));
  function maxTier(G) { return clamp(1 + Math.floor((G.rep + 4) / 26), 1, 4); }      // local firms from the start, regional ones from a reputation of 48, the big names from 74
  MG.maxTier = maxTier;
  // the goals a sponsor can set for a meeting. soft = the version a small team is asked for
  const GOALS = MG.GOALS = {
    podium: { t: g => 'Finish on the podium', soft: 'topn' },
    topn: { t: g => 'Finish in the top ' + g.n },
    sprints: { t: g => 'Win ' + g.n + ' Madison sprint' + (g.n > 1 ? 's' : '') },
    laps: { t: g => 'Take ' + g.n + ' lap' + (g.n > 1 ? 's' : '') + ' on the field' },
    eventwin: { t: g => 'Win ' + g.n + ' race' + (g.n > 1 ? 's' : '') + ' of any kind' },
    elim: { t: g => g.soft ? 'Finish in the first three of an elimination' : 'Win an elimination' },
    flying: { t: g => g.soft ? 'Set a top-three flying lap' : 'Set the fastest flying lap of a night' },
    tt: { t: g => g.soft ? 'Finish in the first three of a time trial' : 'Win a time trial (flying lap or 500 m)' },
    madison: { t: g => g.soft ? 'Finish in the first three of a Madison' : 'Win a Madison' },
    clean: { t: g => 'Get through all six nights without a crash' },
    crowd: { t: g => 'Grow the supporters\' club by ' + g.n + '%' },
    leader: { t: g => g.soft ? 'Be in the top five after any night' : 'Lead the standings after any night' }
  };
  function makeGoal(G, sp, extra) {
    const usedGoals = deals(G).map(d => d.goal.id).concat(G.offers.map(o => o.goal.id), (extra || [])), fresh = sp.likes.filter(x => !usedGoals.includes(x) && !(x === 'podium' && G.rep < 45 && usedGoals.includes('topn')));      // sponsors rarely all want the same thing
    let id = pick(G, fresh.length ? fresh : sp.likes); const rep = G.rep, g = { id, soft: rep < 45 };
    if (id === 'podium' && rep < 45) { g.id = id = 'topn'; }
    if (id === 'topn') g.n = clamp(Math.round(11.5 - rep / 9), 3, 10);
    if (id === 'sprints') g.n = 2 + Math.floor(rep / 28);
    if (id === 'laps') g.n = 1 + Math.floor(rep / 30);
    if (id === 'eventwin') g.n = 1 + Math.floor(rep / 28);
    if (id === 'crowd') g.n = rep < 45 ? 25 : 12;
    return g;
  }
  MG.goalText = g => GOALS[g.id].t(g);
  // how much a sponsor cares about a meeting in a given country: its primary market in full, the second at 60%, the third at 40%, anywhere else 15%
  MG.MKT_W = [1.5, 1.3, 1.15]; MG.MKT_OUT = 1;      // a sponsor judges every meeting; its own markets count extra (primary +50%, secondary +30%, tertiary +15%)
  MG.mktWeight = (sp, nat) => { const i = (sp.markets || ['BEL']).indexOf(nat); return i < 0 ? MG.MKT_OUT : MG.MKT_W[i] || MG.MKT_OUT; };
  MG.NAT_SHORT = { BEL: 'Belgium', NED: 'Netherlands', GER: 'Germany', DEN: 'Denmark', GBR: 'Britain' };
  MG.meetingsIn = sp => MG.D.CITIES.filter(c => (sp.markets || []).includes(c.nat)).map(c => c.name);
  MG.makeGoal = makeGoal;
  function makeOffers(G, kind, n, o) {
    const out = [], used = taken(G).concat((G.setup && G.setup.sponsors || []).map(x => x.sid)), mt = o.tiers ? 4 : maxTier(G);
    const pool = shuffle(G, D.SPONSORS.filter(s => !used.includes(s.id) && (o.tiers || s.tier <= mt) && (kind !== 'minor' || s.tier <= 3)));
    const cm = 1 + 0.07 * staffLvl(G, 'commercial');
    for (let i = 0; i < n && pool.length; i++) {
      let sp;
      if (o.tiers) { const k = pool.findIndex(s => s.tier === o.tiers[i]); sp = pool.splice(k < 0 ? 0 : k, 1)[0]; } else sp = pool.shift();
      const base = CFG.fee[kind][sp.tier] * (0.86 + rnd(G) * 0.28) * cm * (0.62 + G.rep / 150);
      const style = o.first ? ['steady', 'bonus', 'upfront'][i % 3] : pick(G, ['steady', 'steady', 'bonus', 'upfront']);
      const off = { sid: sp.id, kind, style, years: style === 'upfront' ? 2 : rint(G, 1, 2), goal: makeGoal(G, sp, out.map(x => x.goal.id).concat((G.setup && G.setup.sponsors || []).map(x => x.goal.id))) };
      // cash up front: about two meetings' money on signing, then two thirds of the retainer and a small bonus, locked for two seasons. Level with a steady deal over the first season, a fifth behind over two
      off.fee = Math.round(base * (style === 'steady' ? 1 : style === 'bonus' ? 0.72 : 0.65) / 100) * 100;
      off.bonus = Math.round(off.fee * (style === 'steady' ? 0.3 : style === 'bonus' ? 1.25 : 0.3) / 100) * 100;
      off.upfront = style === 'upfront' ? Math.round(base * 2.1 / 500) * 500 : 0;
      out.push(off);
    }
    return out;
  }
  MG.makeOffers = makeOffers;
  function freeSlot(G, kind) { return kind === 'minor' ? ['m1', 'm2', 'm3'].find(s => !G.sponsors[s]) : (G.sponsors[kind] ? null : kind); }
  MG.freeSlot = freeSlot;
  function signDeal(G, off) {
    const slot = freeSlot(G, off.kind); if (!slot || deals(G).some(d => d.sid === off.sid)) return false;
    G.sponsors[slot] = { sid: off.sid, slot, fee: off.fee, bonus: off.bonus, years: off.years, goal: off.goal, sat: off.renew ? Math.max(58, Math.min(75, off.satWas || 58)) : 58, style: off.style, since: G.season, rep0: G.rep, warned: false };
    if (off.upfront) money(G, off.upfront, 'Signing payment: ' + spOf(off.sid).name, 'sponsors');
    G.offers = G.offers.filter(x => x !== off);
    news(G, spOf(off.sid).name + ' signs as ' + SLOTS[slot].toLowerCase() + '. ' + spOf(off.sid).owner + ': "' + spOf(off.sid).nl + '!"', 'good');
    return true;
  }
  MG.signDeal = signDeal;
  function sat(G, who, d, why) {
    if (!d) return;
    const list = who === 'all' ? deals(G) : who === 'sober' || who === 'party' ? deals(G).filter(x => spOf(x.sid).mood === who) : typeof who === 'string' && G.sponsors[who] ? [G.sponsors[who]] : deals(G).filter(x => x.sid === who);
    for (const x of list) x.sat = clamp(x.sat + d, 0, 100);
  }
  MG.sat = sat;
  function dropDeal(G, slot, why) {
    const d = G.sponsors[slot]; if (!d) return;
    news(G, spOf(d.sid).name + ' ' + (why || 'pulls out as ' + SLOTS[slot].toLowerCase()) + '.', 'bad');
    G.sponsors[slot] = null;
  }
  MG.dropDeal = dropDeal;
  function setSeasonGoal(G) {
    const t = G.sponsors.title; if (!t) { G.seasonGoal = null; return; }
    const pos = clamp(Math.round(11 - G.rep / 9.5), 2, 10);
    G.seasonGoal = { pos, bonus: Math.round(t.fee * 1.5 / 500) * 500 };
  }
  MG.setSeasonGoal = setSeasonGoal;

  // ---------- staff and facilities ----------
  function staffCands(G, role) {
    const names = shuffle(G, D.STAFF_NAMES[role].filter(n => !G.staff[role] || G.staff[role].name !== n[0])).slice(0, 3), top = clamp(2 + Math.floor(G.rep / 25), 2, 5);
    return names.map((n, i) => { const level = clamp(rint(G, 1, top), 1, 5); return { role, name: n[0], blurb: n[1], level, wage: CFG.staffWage(level), fee: CFG.staffFee(level) }; });
  }
  function refreshMarket(G, full) {
    // free agents: let the old ones go, bring in new faces
    for (const id of G.market.riders) if (G.riders[id] && !G.riders[id].team && rnd(G) < (full ? 1 : 0.35)) { delete G.riders[id]; }
    G.market.riders = G.market.riders.filter(id => G.riders[id] && !G.riders[id].team);
    const want = full ? 10 : 7, sc = staffLvl(G, 'scout');
    while (G.market.riders.length < want) {
      const type = rnd(G) < 0.5 ? 'S' : 'R', nat = rnd(G) < 0.45 ? 'BEL' : pick(G, Object.keys(D.NAMES));
      const r = genRider(G, type, -5 + rnd(G) * 5.6 + (rnd(G) < 0.12 ? 1.5 : 0), nat, {}); r.years = 0; G.market.riders.push(r.id);
    }
    // the scout's finds: youngsters with room to grow
    G.market.youth = (G.market.youth || []).filter(id => G.riders[id] && !G.riders[id].team && rnd(G) < 0.5);
    for (let i = G.market.youth.length; i < sc; i++) {
      const r = genRider(G, rnd(G) < 0.5 ? 'S' : 'R', -5.5 + rnd(G) * 1.5 + sc * 0.25, rnd(G) < 0.7 ? 'BEL' : pick(G, Object.keys(D.NAMES)), { age: rint(G, 19, 21), pot: 6 + sc * 0.8 + rnd(G) * 3 });
      G.market.youth.push(r.id);
    }
    G.market.staff = []; for (const role in D.STAFF_ROLES) G.market.staff = G.market.staff.concat(staffCands(G, role));
  }
  MG.refreshMarket = refreshMarket;
  function hire(G, cand) {
    if (G.cash < cand.fee) return 'You cannot cover the signing fee.';
    money(G, -cand.fee, 'Hired ' + cand.name + ' (' + D.STAFF_ROLES[cand.role].name.toLowerCase() + ')', 'staff');
    G.staff[cand.role] = { name: cand.name, blurb: cand.blurb, level: cand.level, wage: cand.wage };
    G.market.staff = G.market.staff.filter(c => c !== cand);
    return '';
  }
  MG.hire = hire;
  function fire(G, role) { const s = G.staff[role]; if (!s) return; money(G, -s.wage, 'Pay-off: ' + s.name, 'staff'); G.staff[role] = null; }
  MG.fire = fire;
  function upgrade(G, f) {
    const lvl = G.fac[f]; if (lvl >= 3) return 'Already at the top level.';
    const c = D.FACILITIES[f].cost[lvl]; if (G.cash < c) return 'Not enough in the bank.';
    money(G, -c, D.FACILITIES[f].name + ' — level ' + (lvl + 1), 'facilities'); G.fac[f]++; return '';
  }
  MG.upgrade = upgrade;

  // ---------- signing and releasing riders ----------
  function askFor(G, r) { return Math.round(wageFor(r) * (0.9 + G.rep / 250) * (r.team && r.team !== 'P' ? 1.15 : 1) / 100) * 100; }      // a team with a name is asked for more
  MG.askFor = askFor;
  // will he come? a rider far better than the team's standing wants convincing
  function willing(G, r) { const need = clamp((ov(r) - 62) * 6, 0, 92); return G.rep + 10 >= need; }
  MG.willing = willing;
  function signRider(G, id, years) {
    const r = G.riders[id]; if (!r) return 'He has gone elsewhere.';
    if (G.phase !== 'preseason' && squad(G).length >= 2) return 'The signing window is shut until the pre-season. Your squad is fixed for the winter.';
    if (squad(G).length >= 4) return 'The squad is full: four riders is the limit. Release someone first.';
    if (!willing(G, r)) return rname(r) + ' is not interested in a team of your standing yet.';
    const w = askFor(G, r), fee = Math.round(w * CFG.signMul);
    if (G.cash < fee) return 'You cannot cover the signing-on fee of €' + fee.toLocaleString('en') + '.';
    money(G, -fee, 'Signing-on: ' + rname(r), 'riders');
    r.team = 'P'; r.wage = w; r.years = years || 2; r.morale = 65; delete r.wasRival; autoPair(G);
    G.market.riders = G.market.riders.filter(x => x !== id); if (G.market.youth) G.market.youth = G.market.youth.filter(x => x !== id);
    news(G, rname(r) + ' (' + (r.type === 'S' ? 'sprinter' : 'roller') + ', ' + r.age + ') signs for ' + teamName(G) + '.', 'good');
    if (MG.splan) MG.splan(G, id);
    return '';
  }
  MG.signRider = signRider;
  function releaseRider(G, id) {
    const r = G.riders[id]; if (!r || r.team !== 'P') return 'Not your rider.';
    if (G.phase !== 'preseason') return 'Riders can only be released in the pre-season.';
    if (G.team.S === id || G.team.R === id) return 'He is in the starting pair. Change the pair first.';
    money(G, -r.wage * Math.max(1, r.years), 'Pay-off: ' + rname(r), 'riders');
    r.team = null; r.years = 0; G.market.riders.push(id);
    return '';
  }
  MG.releaseRider = releaseRider;
  // fill an empty place in the pair from the squad: the right type first, then anyone
  function autoPair(G) {
    for (const t of ['S', 'R']) { if (G.team[t] && G.riders[G.team[t]] && G.riders[G.team[t]].team === 'P') continue; G.team[t] = null;
      const other = G.team[t === 'S' ? 'R' : 'S'], free = squad(G).filter(r => r.id !== other && r.id !== G.team.S && r.id !== G.team.R), r = free.find(x => x.type === t) || free[0]; if (r) G.team[t] = r.id; }
  }
  MG.autoPair = autoPair;
  // haggling over an offer: once only. A commercial manager improves the odds; a sponsor pushed too hard may walk away
  function haggle(G, off) {
    if (off.haggled) return 'They have made their final offer.';
    off.haggled = true; const x = rnd(G), p = 0.35 + 0.1 * staffLvl(G, 'commercial');
    if (x < p) { off.fee = Math.round(off.fee * 1.1 / 100) * 100; off.bonus = Math.round(off.bonus * 1.1 / 100) * 100; return 'They go up a tenth: ' + MG.eur(off.fee) + ' a meeting.'; }
    if (x > 0.88) { G.offers = G.offers.filter(o => o !== off); return spOf(off.sid).owner.split(',')[0] + ' takes offence and withdraws the offer.'; }
    return '"That is the offer." It does not move.';
  }
  MG.haggle = haggle;
  function setPair(G, sId, rId) {
    if (sId === rId) return 'Two different riders, please.';
    G.team.S = sId; G.team.R = rId; chem(G); return '';
  }
  MG.setPair = setPair;

  MG._ = { r1, has, slotKind, GOALS };
})();
