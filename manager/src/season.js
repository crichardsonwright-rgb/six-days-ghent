/* ============================================================
   SIX-DAY MANAGER — the season: a plan for every rider (which meetings he rides, his training block before each,
   his goal at each, the meetings he is aiming at), and a form cycle of build, peak and trough.
   Racing builds a rider towards his peak faster than training does, so a rider raced too much too early peaks too soon.
   ============================================================ */
(() => {
  const D = MG.D, CFG = MG.CFG, { clamp, rnd, squad, rname, rint, pick } = MG;
  const F = CFG.form = {
    block: { rest: 0, sharpen: 20, develop: 12 },   // build added by the training block before a meeting
    night: 6,                                        // build added by each night he races (a full meeting: 36)
    peakAt: 100, rebuild: 15, start: 30,             // the build he brings into the winter, by his summer:
    summer: { race: 75, base: 30, off: 0 },          // racing the road all summer (sharp, but tired and no development), base miles (a development block), or a summer off (fresh mood)
    summerFat: 8,                                     // extra fatigue carried into London after a summer of racing
    lo: -0.6, hi: 1.2, peak: 2.5, peak2: 1.4, trough: -2.0       // form while building (rising with the build), at the winter's first peak, at any later peak, in a trough
  };
  CFG.formShift = 1.2;                               // each point of form adds this much to every stat on race nights
  const PH = MG.PHASE = { build: 'Building', peak: 'Peak', trough: 'Trough', troughNext: 'Building' };

  // ---------- the form cycle ----------
  MG.condOf = r => r.cond || (r.cond = { b: F.start, ph: 'build' });
  const formOf = (c, ph) => ph === 'peak' ? ((c.n || 1) > 1 ? F.peak2 : F.peak) : ph === 'trough' ? F.trough : F.lo + (F.hi - F.lo) * Math.min(c.b, F.peakAt) / F.peakAt;
  MG.formOfCond = formOf;
  function blockStep(c, t) { if (c.ph === 'build') c.b += F.block[t] || 0; }
  function meetingPhase(c) { if (c.ph === 'troughNext') c.ph = 'trough'; else if (c.ph === 'build' && c.b >= F.peakAt) { c.ph = 'peak'; c.n = (c.n || 0) + 1; } return c.ph; }
  function afterMeeting(c, nights) { if (c.ph === 'peak') c.ph = 'troughNext'; else if (c.ph === 'trough') { c.ph = 'build'; c.b = F.rebuild; } else c.b += F.night * nights; }
  // what his form would be at the next meeting after a given training block
  MG.nextForm = (r, t) => { const c = Object.assign({}, MG.condOf(r)); blockStep(c, t); const ph = meetingPhase(c); return { form: formOf(c, ph), ph, b: c.b }; };

  // ---------- the season plan ----------
  const N = 6;
  MG.splan = (G, rid) => {
    G.splan = G.splan || {};
    if (!G.splan[rid]) { const r = G.riders[rid], starter = G.team.S === rid || G.team.R === rid;
      G.splan[rid] = { race: Array(N).fill(!!starter), train: Array(N).fill(r && r.age <= 28 ? 'develop' : 'sharpen'), goal: Array(N).fill('overall'), ev: Array(N).fill(r && r.type === 'S' ? 'elim' : 'points'), target: Array(N).fill(false), summer: 'base' }; }
    if (!G.splan[rid].summer) G.splan[rid].summer = 'base';
    return G.splan[rid];
  };
  MG.tidyPlan = G => { G.splan = G.splan || {}; const ids = squad(G).map(r => r.id); for (const id in G.splan) if (!ids.includes(id)) delete G.splan[id]; for (const id of ids) MG.splan(G, id); };
  // forecast: his form at each meeting of the winter from where he is now, if the plan is followed
  MG.forecast = (G, rid, plan) => {
    const r = G.riders[rid], p = plan || MG.splan(G, rid), out = [];
    for (let m = 0; m < N; m++) {
      if (m < G.mi || (G.mt && m === G.mi)) { const l = (r.formLog || []).find(x => x.m === m); out.push(l ? Object.assign({ past: true }, l) : { m, past: true, ph: 'build', form: 0, rode: 0 }); continue; }
      out.push({ m });
    }
    const c = Object.assign({}, MG.condOf(r));
    if (G.mi === 0 && !G.mt) { c.b = F.summer[p.summer || 'base']; c.ph = 'build'; c.n = 0; }      // the winter not yet begun: he arrives as his summer leaves him
    if (G.mt && G.mt.ci === G.mi) { afterMeeting(c, p.race[G.mi] ? 6 : 0); }       // the meeting under way: assume he finishes it as planned
    for (let m = G.mt ? G.mi + 1 : G.mi; m < N; m++) {
      const out_ = r.outAt === m;
      blockStep(c, p.train[m]); const ph = meetingPhase(c), rides = p.race[m] && !out_;
      out[m] = { m, ph, form: formOf(c, ph), b: Math.round(c.b), race: rides, out: out_, target: p.target[m] };
      afterMeeting(c, rides ? 6 : 0);
    }
    return out;
  };
  // does the plan land his peak on a target? returns a short verdict for the planner
  MG.verdict = (G, rid) => {
    const p = MG.splan(G, rid), fc = MG.forecast(G, rid), tg = p.target.map((t, i) => t ? i : -1).filter(i => i >= 0 && i >= G.mi), pk = fc.filter(x => !x.past && x.ph === 'peak').map(x => x.m);
    if (!tg.length) return { ok: null, text: pk.length ? 'Peaks at ' + pk.map(m => D.CITIES[m].name).join(' and ') : 'No peak this winter' };
    const hit = tg.filter(m => pk.includes(m)), miss = tg.filter(m => !pk.includes(m));
    if (!miss.length) return { ok: true, text: 'Peaks on target at ' + hit.map(m => D.CITIES[m].name).join(' and ') + (hit.some(m => fc[m].form < F.peak) ? ' (a second peak: smaller)' : '') };
    const m = miss[0], early = pk.find(x => x < m), late = pk.find(x => x > m), trough = fc[m] && fc[m].ph === 'trough';
    return { ok: false, text: 'Misses ' + D.CITIES[m].name + (trough ? ': in a trough there' : early !== undefined ? ': peaks too early, at ' + D.CITIES[early].name : late !== undefined ? ': peaks too late, at ' + D.CITIES[late].name : ': not built up in time') };
  };
  // plan it for me: the race schedule (with his blocks as set) that lands a peak on his targets with the most racing
  MG.autoPlan = (G, rid) => {
    const p = MG.splan(G, rid), tg = p.target.map((t, i) => t ? i : -1).filter(i => i >= G.mi + (G.mt ? 1 : 0));
    if (!tg.length) return 'Mark a target meeting first.';
    const from = G.mi + (G.mt ? 1 : 0); let best = null;
    for (let mask = 0; mask < (1 << (N - from)); mask++) {
      const race = p.race.slice(); for (let m = from; m < N; m++) race[m] = !!(mask & (1 << (m - from)));
      for (const su of (from === 0 && !G.mt ? ['base', 'race', 'off'] : [p.summer])) for (const t of ['keep', 'sharpenLast']) {
        const train = p.train.slice(); if (t === 'sharpenLast') for (const m of tg) train[m] = 'sharpen';
        const fc = MG.forecast(G, rid, Object.assign({}, p, { race, train, summer: su })), hits = tg.filter(m => fc[m].ph === 'peak').length, pk = tg.reduce((x, m) => x + (fc[m].ph === 'peak' ? fc[m].form * 20 : 0), 0), rides = race.slice(from).filter(Boolean).length, onTarget = tg.filter(m => race[m]).length;
        const score = hits * 100 + pk + onTarget * 20 + rides * 3 - (t === 'sharpenLast' ? 1 : 0) - (su === 'base' ? 0 : 0.5);
        if (!best || score > best.score) best = { score, race, train, hits, su };
      }
    }
    p.race = best.race; p.train = best.train; if (best.su) p.summer = best.su;
    return best.hits === tg.length ? '' : 'No schedule lands every target: he peaks for ' + best.hits + ' of ' + tg.length + '.';
  };
  // who rides at a meeting, and whether the plan holds
  MG.ridersFor = (G, m) => squad(G).filter(r => MG.splan(G, r.id).race[m] && r.outAt !== m);
  MG.planIssue = (G, m) => { const rs = MG.ridersFor(G, m); if (rs.length > 2) return 'Too many riders for ' + D.CITIES[m].name + ': pick two in the season plan.'; return ''; };
  // the pair for the coming meeting, from the plan: the sprinter's place to a sprinter where there is one
  MG.pickPair = G => {
    let rs = MG.ridersFor(G, G.mi);
    const S = rs.find(r => r.type === 'S') || rs[0], R = rs.find(r => r !== S && r.type === 'R') || rs.find(r => r !== S);
    G.team.S = S ? S.id : null; G.team.R = R ? R.id : null;
    return rs.length;
  };

  // ---------- hooks into the meeting ----------
  // before the training block: each rider's block comes from the plan
  MG.seasonBeforeTraining = G => { MG.tidyPlan(G); for (const r of squad(G)) { const p = MG.splan(G, r.id); r.train = p.train[G.mi] || r.train || 'sharpen'; } };
  // after the block: the form cycle moves on, and sets his form for this meeting
  MG.seasonArrive = G => {
    for (const r of squad(G)) {
      const c = MG.condOf(r);
      if (G.mi === 0) { const su = MG.splan(G, r.id).summer || 'base'; c.b = F.summer[su]; c.ph = 'build'; c.n = 0; if (su === 'off') r.morale = clamp(r.morale + 6, 0, 100);
        if (su === 'race' && G.mt && G.mt.fat[r.id]) G.mt.fat[r.id].t += F.summerFat;
        if (su === 'base') { const e = MG.trainEffect(G, r, 'develop'); for (const k in e.stats) r.stats[k] = Math.round(clamp(r.stats[k] + e.stats[k], 20, 97) * 10) / 10; } }
      blockStep(c, r.train || 'sharpen'); const ph = meetingPhase(c);
      r.form = clamp(formOf(c, ph) + (rnd(G) - 0.5) * 0.5, -2.5, 2.8); r.phase = ph;
      r.formLog = (r.formLog || []).filter(x => x.m !== G.mi); r.formLog.push({ m: G.mi, ph, form: r.form, b: Math.round(c.b), rode: 0 });
      if (G.mt && G.mt.goals) { const p = MG.splan(G, r.id); G.mt.goals[r.id] = { g: p.goal[G.mi] || 'overall', ev: p.ev[G.mi] }; }
    }
  };
  // after the meeting: nights raced build him up; a bad fall late in the week can keep him out of the next meeting
  MG.seasonAfter = G => {
    const mt = G.mt;
    for (const r of squad(G)) {
      const nights = Object.keys((mt.rode || {})[r.id] || {}).length, c = MG.condOf(r);
      afterMeeting(c, nights);
      const l = (r.formLog || []).find(x => x.m === mt.ci); if (l) l.rode = nights;
      if (r.inj >= 2 && mt.ci < N - 1) { r.outAt = mt.ci + 1; MG.news(G, rname(r) + ' has not recovered from his fall and will miss ' + D.CITIES[mt.ci + 1].race + '.', 'bad'); }
      r.inj = 0;
    }
  };

  // ---------- the other teams: squads of up to four, rotated through the winter ----------
  // Each rival has a first-choice sprinter and roller and one or two reserves. Its manager plans the winter with the same form cycle
  // as yours: the big teams rest their leaders early, race the reserves, and bring the leaders to a peak for Ghent; the middling teams
  // aim at home and at Ghent; the small ones race their best men early. Their sponsors want them to shine at home.
  const HOME_OF = { GBR: 0, NED: 1, GER: 2, DEN: 4, BEL: 5 };
  CFG.rivalPeaks = true;
  CFG.rivalResQ = -2.5;                              // a reserve is this much below the team's level
  function pickTargets(prefs) { const out = []; for (const m of prefs) if (m != null && m >= 0 && m < N && out.every(x => Math.abs(x - m) >= 3)) out.push(m); return out.sort((a, b) => a - b); }
  function newRival(G, t, k, q) { const n = MG.genRider(G, k, q + (rnd(G) - 0.5) * 1.2, rnd(G) < 0.8 ? MG.rivalData(t.id).nat : pick(G, Object.keys(D.NAMES))); n.team = t.id; n.years = rint(G, 1, 3); return n.id; }
  // the squad: sq.S and sq.R, first choice first. Made on first need, so careers saved before squads existed carry on
  // ---------- budgets: what each team can spend on its squad ----------
  // Wages climb steeply with class (a rider ten points better costs about three times as much), but a team's budget does not:
  // the richest are about three times as well off as the poorest. So nobody can buy four stars. A team buys a squad of a shape
  // that suits its manager: one star and cheaper men round him, or four solid riders.
  CFG.budget = { exp: 0.7, grow: 1.38, w0: 9770, scale: 0.8 };     // budget ∝ (what a pair of its level would cost)^exp; a rider of level q costs about w0 × grow^q
  const SHAPES = { star: [2.6, -0.6, -2.4, -3.0], even: [0.6, 0.2, -1.4, -1.9] };
  const W = q => CFG.budget.w0 * Math.pow(CFG.budget.grow, q);
  MG.rivalBudget = q => { const full = q0 => 2 * W(q0) + 2 * W(q0 - 2.5); return Math.round(CFG.budget.scale * full(0) * Math.pow(full(q) / full(0), CFG.budget.exp) / 100) * 100; };
  // the level the team can afford for each place in its squad, from its budget and shape
  function squadLevels(t, n) {
    const off = SHAPES[t.shape].slice(0, n), B = MG.rivalBudget(t.q), unit = off.reduce((a, o) => a + W(o), 0);
    t.budget = B; t.x = Math.log(B / unit) / Math.log(CFG.budget.grow);
    return off.map(o => t.x + o);
  }
  MG.rivalLevels = t => { if (t.sq) t.levels = squadLevels(t, t.sq.S.length + t.sq.R.length); };
  MG.rivalSlotQ = (t, k, si) => { const lv = t.levels || [t.q, t.q, t.q - 2.5, t.q - 2.5]; const i = si === 0 ? (k === t.starType ? 0 : 1) : (k === t.starType ? 3 : 2); return lv[Math.min(i, lv.length - 1)]; };
  MG.rivalSquad = (G, t) => {
    if (t.sq) return t.sq;
    const rank = G.rivals.slice().sort((a, b) => b.q - a.q).indexOf(t), n = rank < 8 ? 4 : 3, rd = MG.rivalData(t.id) || {};
    t.shape = (rd.style || 1) >= 1.2 ? 'star' : 'even'; t.starType = rnd(G) < 0.5 ? 'S' : 'R';
    t.levels = squadLevels(t, n);
    for (const id of [t.S, t.R]) delete G.riders[id];        // the pair made with the career gives way to the squad the budget buys
    const sq = t.sq = { S: [], R: [] }, other = t.starType === 'S' ? 'R' : 'S';
    sq[t.starType].push(newRival(G, t, t.starType, t.levels[0])); sq[other].push(newRival(G, t, other, t.levels[1]));
    if (n === 4) { sq[other].push(newRival(G, t, other, t.levels[2])); sq[t.starType].push(newRival(G, t, t.starType, t.levels[3])); }
    else { const k = rnd(G) < 0.5 ? 'S' : 'R'; sq[k].push(newRival(G, t, k, t.levels[2])); }
    t.S = sq.S[0]; t.R = sq.R[0];
    return sq;
  };
  MG.rivalIds = (G, t) => { const sq = MG.rivalSquad(G, t); return sq.S.concat(sq.R); };
  // the plan for one type (sprinter or roller): which meetings the leader rides (the reserve rides the rest) and the blocks before each
  function planType(G, ids, w, tg) {
    const lead = G.riders[ids[0]], res = ids[1] ? G.riders[ids[1]] : null;
    const val = (r, fc, m) => MG.ov(r) + CFG.formShift * fc[m].form;
    let best = null;
    const masks = res ? [...Array(1 << N).keys()] : [(1 << N) - 1];
    for (const mask of masks) {
      const race = [...Array(N).keys()].map(m => !!(mask & (1 << m)));
      for (const su of ['base', 'race', 'off']) for (const sharpAt of [[], tg, tg.flatMap(m => [m - 1, m])]) {      // they develop their riders, and sharpen only for what they aim at
        const train = [...Array(N).keys()].map(m => sharpAt.includes(m) ? 'sharpen' : 'develop');
        const fl = MG.forecast(G, lead.id, { race, train, target: [], goal: [], ev: [], summer: su });
        const fr = res ? MG.forecast(G, res.id, { race: race.map(x => !x), train, target: [], goal: [], ev: [] }) : null;
        let score = su === 'race' ? -1.5 * w[0] : su === 'base' ? 0.15 * w.reduce((a, b) => a + b, 0) : 0;      // a summer of racing: tired in London; base miles: a little stronger all winter
        for (let m = 0; m < N; m++) score += w[m] * (race[m] ? val(lead, fl, m) : val(res, fr, m));
        if (!best || score > best.score) best = { score, race, train, summer: [su, 'base'] };
      }
    }
    return best;
  }
  MG.rivalSeason = G => {
    if (G.rivalPlanS === G.season) return;
    G.rivalPlanS = G.season;
    const mt = G.mt; G.mt = null;                     // plan from the start of the winter
    const rk = G.rivals.slice().sort((a, b) => b.q - a.q);
    rk.forEach((t, i) => {
      const nat = (MG.rivalData(t.id) || {}).nat, home = HOME_OF[nat], tier = i < 4 ? 'big' : i < 8 ? 'mid' : 'small';
      const prefs = tier === 'big' ? [5] : tier === 'mid' ? [home != null ? home : 3, 5] : [home != null && home <= 1 ? home : rint(G, 0, 1), home != null && home >= 3 ? home : 4];
      const targets = pickTargets(prefs), sq = MG.rivalSquad(G, t);
      // what each meeting is worth to them: the prize fund and series points, more where they aim, more at home for the sponsors
      const w = D.CITIES.map((c, m) => c.purse * (targets.includes(m) ? 4 : 1) * (m === home ? 1.2 : 1));
      t.plan = { tier, targets, home, w, S: null, R: null };
      for (const k of ['S', 'R']) { const ids = sq[k].filter(id => G.riders[id]).sort((a, b) => MG.ov(G.riders[b]) - MG.ov(G.riders[a])); sq[k] = ids; t.plan[k] = CFG.rivalPeaks ? planType(G, ids, w, targets) : { race: Array(N).fill(true), train: Array(N).fill('sharpen') }; }
    });
    G.mt = mt;
  };
  // at the start of a meeting: every rival rider's form cycle moves on, and the team names its pair
  MG.rivalForm = (G, t) => {
    if (!CFG.rivalPeaks) { const sq = MG.rivalSquad(G, t); t.S = sq.S[0]; t.R = sq.R[0]; t.ph = 'build'; return [(rnd(G) * 2 - 1) * 1.5, (rnd(G) * 2 - 1) * 1.5]; }
    const sq = MG.rivalSquad(G, t), form = [], push = t.plan.home === G.mi ? 0.3 : 0; let peak = false, trough = false;
    ['S', 'R'].forEach((k, j) => {
      const p = t.plan[k], ids = sq[k];
      ids.forEach((id, si) => { const r = G.riders[id], c = MG.condOf(r); if (G.mi === 0) { const su = (p.summer || [])[si] || 'base'; c.b = F.summer[su]; c.ph = 'build'; c.n = 0; r.wk = su === 'race' ? F.summerFat : 0; } blockStep(c, p.train[G.mi]); r.phase = meetingPhase(c); r.form = formOf(c, r.phase); });
      const who = G.riders[(p.race[G.mi] || !ids[1]) ? ids[0] : ids[1]];
      t[k] = who.id; form[j] = clamp(who.form + push + (rnd(G) - 0.5) * 0.6, -2.5, 2.8);
      if (who.phase === 'peak') peak = true; if (who.phase === 'trough') trough = true;
    });
    t.ph = peak ? 'peak' : trough ? 'trough' : 'build';
    if (peak && rnd(G) < 0.6) MG.news(G, pick(G, ['{T} are said to be flying this week.', 'Word in the cabins: {T} have come here to win.', '{T} have trained for this one all winter.']).replace('{T}', MG.rivalData(t.id).short), 'info');
    return form;
  };
  // after the meeting: those who raced built up; those who sat out did not
  MG.rivalAfter = G => { for (const t of G.rivals) for (const id of MG.rivalIds(G, t)) { const r = G.riders[id]; if (r) afterMeeting(MG.condOf(r), id === t.S || id === t.R ? 6 : 0); } };
  MG.seasonReset = G => { for (const r of Object.values(G.riders)) { r.cond = { b: F.start, ph: 'build' }; r.formLog = []; delete r.outAt; } G.splan = {}; };
})();
