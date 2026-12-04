// plays whole seasons with a simple manager, on the real engine or the fast stand-in, and reports the numbers that matter for balance
const { MG, SIM } = require('./load.js');
const arg = k => { const a = process.argv.find(x => x.startsWith(k + '=')); return a ? a.split('=')[1] : null; };
const fast = !!arg('fast'), seasons = +(arg('seasons') || 1), seed = +(arg('seed') || 1), style = arg('style') || 'sensible', quiet = !!arg('quiet');
const G = MG.newCareer({ seed, diff: arg('diff') || 'normal' });
if (arg('rp') === '0') MG.CFG.rivalPeaks = false;
if (arg('rlo')) MG.CFG.form.rlo = +arg('rlo'); if (arg('fs')) MG.CFG.formShift = +arg('fs');
const planMode = arg('plan') || 'all';
MG.finishSetup(G, G.setup.S[+(arg('s') || 1)], G.setup.R[+(arg('r') || 1)], 0);
const rnd = () => MG.rnd(G);
function hubTurn() {
  // contracts
  for (const r of MG.squad(G)) if (r.renew) { if (style !== 'miser' || r.renew < 5000) MG.renewRider(G, r.id, 2); else MG.letGo(G, r.id); }
  // sponsors: sign whatever is offered for an empty place (best fee first)
  for (const o of G.offers.slice().sort((a, b) => b.fee - a.fee)) if (MG.freeSlot(G, o.kind)) MG.signDeal(G, o);
  if (style === 'nosponsor') { /* keeps only what it has */ }
  // riders: replace a missing or weak starter when affordable
  const need = t => !G.team[t] || !G.riders[G.team[t]];
  for (const t of ['S', 'R']) {
    const cur = G.riders[G.team[t]], cands = G.market.riders.concat(G.market.youth || []).map(id => G.riders[id]).filter(r => r && r.type === t && MG.willing(G, r)).sort((a, b) => MG.ov(b) - MG.ov(a));
    const best = cands.find(r => MG.askFor(G, r) * 1.5 < G.cash - (style === 'spender' ? 5000 : 30000) && (style === 'spender' || MG.askFor(G, r) < 9000 + G.rep * 150));
    if (best && G.phase === 'preseason' && (need(t) || (style !== 'miser' && G.season > 1 && MG.ov(best) > MG.ov(cur) + 2.5))) {
      if (MG.squad(G).length >= 4) { const res = MG.squad(G).filter(r => r.id !== G.team.S && r.id !== G.team.R).sort((a, b) => MG.ov(a) - MG.ov(b))[0]; if (res) MG.releaseRider(G, res.id); }
      if (!MG.signRider(G, best.id, 2)) { G.team[t] = best.id; if (cur && planMode !== 'split') MG.releaseRider(G, cur.id); }
    }
    if (need(t)) { const any = MG.squad(G).find(r => r.id !== G.team.S && r.id !== G.team.R); if (any) G.team[t] = any.id; }
  }
  // the season plan: the chosen pair rides every meeting
  if (G.phase === 'preseason') {
    if (planMode === 'split') {   // a squad of four: the two cheapest available fill in, so the starters can sit out and peak for Ghent
      for (const t of ['S', 'R']) if (MG.squad(G).filter(r => r.type === t).length < 2) { const c = G.market.riders.map(id => G.riders[id]).filter(r => r && r.type === t && MG.willing(G, r)).sort((a, b) => MG.askFor(G, a) - MG.askFor(G, b))[0]; if (c) MG.signRider(G, c.id, 2); }
    }
    MG.tidyPlan(G);
    for (const r of MG.squad(G)) { const p = MG.splan(G, r.id), start = r.id === G.team.S || r.id === G.team.R; p.race = p.race.map(() => start); p.target = p.target.map(() => false); }
    if (planMode === 'split') {
      for (const r of MG.squad(G)) { const p = MG.splan(G, r.id), start = r.id === G.team.S || r.id === G.team.R; if (start) { p.target[5] = true; MG.autoPlan(G, r.id); } }
      for (const t of ['S', 'R']) { const st = G.riders[G.team[t]], res = MG.squad(G).find(r => r.type === t && r.id !== st.id); if (res) { const ps = MG.splan(G, st.id), pr = MG.splan(G, res.id); pr.race = ps.race.map(x => !x); } }
    }
  }
  // staff and facilities
  if (style !== 'miser') {
    for (const role of ['trainer', 'commercial', 'soigneur', 'mechanic', 'scout']) { const c = G.market.staff.filter(x => x.role === role).sort((a, b) => b.level - a.level)[0]; if (c && (!G.staff[role] || G.staff[role].level < c.level) && G.cash > c.fee + (style === 'spender' ? 8000 : 35000) && c.wage < 2500 + G.rep * 60) MG.hire(G, c); }
    for (const f of ['rollers', 'cabin', 'cafe', 'vip', 'workshop', 'camper']) if (G.fac[f] < 3 && G.cash > MG.D.FACILITIES[f].cost[G.fac[f]] + (style === 'spender' ? 10000 : 40000)) MG.upgrade(G, f);
  }
  // training: young riders build, old ones sharpen; everyone sharpens for Ghent
  for (const r of MG.squad(G)) { MG.planOf(r); const p = MG.splan(G, r.id); if (planMode !== 'split') p.train[G.mi] = r.age <= 27 ? 'develop' : 'sharpen'; }
  if (G.card && !G.card.done) MG.resolveCard(G, Math.floor(rnd() * MG.cardOf(G.card.id).opts.length));
  G.card = null;
}
const log = [];
for (let s = 0; s < seasons && G.phase !== 'over'; s++) {
  for (let m = 0; m < 6 && G.phase !== 'over'; m++) {
    hubTurn();
    const why = MG.ready(G); if (why) { console.log('NOT READY', why); process.exit(1); }
    MG.startMeeting(G); const formNow = [G.team.S, G.team.R].map(id => G.riders[id] ? G.riders[id].phase : 'amateur').join(',');
    while (G.mt) {
      const mt = G.mt;
      if (mt.phase === 'final') { MG.endMeeting(G); break; }
      if (mt.phase === 'nightEnd') { if (G.card && !G.card.done) MG.resolveCard(G, Math.floor(rnd() * MG.cardOf(G.card.id).opts.length)); G.card = null; const tired = Math.max(...[G.team.S, G.team.R].map(id => G.riders[id] ? MG.fatOf(G, G.riders[id]) : 0)); MG.sleep(G, tired > 30 ? 'massage' : ['massage', 'sponsor', 'bar', 'brief'][Math.floor(rnd() * 4)]); continue; }
      if (mt.ei === 0 && style === 'attack') for (const id in mt.goals) mt.goals[id] = { g: 'jersey' };
      const spec = MG.eventSpec(G);
      MG.applyResult(G, spec, fast ? MG.fastHarvest(G, spec) : MG.harvest(MG.runAll(MG.makeRace(spec, true))));
    }
    const rep = G.lastReport, L = MG.lineup(G);
    const line = { s: G.season - (G.phase === 'seasonEnd' ? 1 : 0), m: m + 1, pos: rep.pos, net: Math.round(rep.net), cash: Math.round(G.cash), rep: G.rep, fans: G.fans, sat: MG.deals(G).map(d => Math.round(d.sat)).join('/'), nsp: MG.deals(G).length, ov: L.S && L.R ? ((MG.ov(L.S) + MG.ov(L.R)) / 2).toFixed(1) : '-', goals: rep.goals.filter(g => g.ok).length + '/' + rep.goals.length, wins: rep.ps.nWins, win: rep.rk[0].id, x: rep.ps.x.toFixed(0), rk: rep.rk.map(x => x.id), tiers: Object.fromEntries(G.rivals.map(t => [t.id, t.plan ? t.plan.tier + (t.ph === 'peak' ? '*' : t.ph === 'trough' ? 'v' : '') : 'x'])), form: formNow };
    log.push(line); if (!quiet) console.log(JSON.stringify(line)); if (arg('items') && log.length <= +arg('items')) console.log(rep.items.map(i => i.l.slice(0, 28) + ' ' + i.a).join(' | '), '| squad', MG.squad(G).map(r => r.last + ' ' + r.wage).join(', '));
  }
  if (G.phase === 'seasonEnd') { const S = G.seasonEnd; console.log('SEASON', S.season, 'series pos', S.pos, 'cash', Math.round(G.cash), 'rep', G.rep, 'fans', G.fans, 'left', S.left.length, 'renew', S.renew.length, '|', S.table.map(x => x.id + ':' + x.pts).join(' ')); G.phase = 'preseason'; }
}
if (G.phase === 'over') console.log('FOLDED', G.over);
const avg = k => (log.reduce((a, l) => a + +l[k], 0) / log.length).toFixed(1);
console.log('SUMMARY', style, 'seed', seed, 'meetings', log.length, 'avgPos', avg('pos'), 'avgNet', avg('net'), 'final cash', Math.round(G.cash), 'rep', G.rep, 'fans', G.fans, 'wins', log.filter(l => l.pos === 1).length, 'palmares', G.palmares.length);
