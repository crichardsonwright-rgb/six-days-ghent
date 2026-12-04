// many random careers on the fast stand-in results: every card and option, injuries, random hiring and firing; looks for crashes and broken numbers
const { MG } = require('./load.js');
let bad = 0, cardsSeen = {}, folded = 0, meetings = 0;
const check = (G, where) => {
  const nan = v => typeof v !== 'number' || !isFinite(v);
  if (nan(G.cash) || nan(G.rep) || nan(G.fans)) { bad++; console.log('NaN at', where, G.cash, G.rep, G.fans); }
  for (const r of Object.values(G.riders)) { for (const k of MG.STATS) if (nan(r.stats[k]) || r.stats[k] < 15 || r.stats[k] > 99) { bad++; console.log('stat', where, r.last, k, r.stats[k]); } if (nan(r.morale) || r.morale < 0 || r.morale > 100 || nan(r.form) || nan(r.wage)) { bad++; console.log('rider', where, r.last, r.morale, r.form, r.wage); } }
  for (const d of MG.deals(G)) if (nan(d.sat) || d.sat < 0 || d.sat > 100 || nan(d.fee)) { bad++; console.log('deal', where, d); }
  if (G.mt) for (const id in G.mt.fat) if (nan(G.mt.fat[id].n) || nan(G.mt.fat[id].t)) { bad++; console.log('fat', where, id, G.mt.fat[id]); }
};
for (let seed = 1; seed <= 40; seed++) {
  const G = MG.newCareer({ seed: seed * 31, diff: ['easy', 'normal', 'hard'][seed % 3] }), rnd = () => MG.rnd(G), ri = n => Math.floor(rnd() * n);
  try {
    MG.finishSetup(G, G.setup.S[ri(3)], G.setup.R[ri(3)], ri(3));
    for (let step = 0; step < 6 * 7 && G.phase !== 'over'; step++) {
      if (G.phase === 'seasonEnd') G.phase = 'preseason';
      // the office: random decisions
      for (const r of MG.squad(G)) { if (r.renew) { if (rnd() < 0.7) MG.renewRider(G, r.id, 1 + ri(2)); else MG.letGo(G, r.id); } r.train = Object.keys(MG.TRAIN)[ri(3)]; const p = MG.planOf(r); if (rnd() < 0.4) { p.id = Object.keys(MG.DEV)[ri(6)]; p.build = p.id === 'custom' ? MG.STATS.slice(0, ri(4)) : MG.DEV[p.id].build.slice(); p.drop = rnd() < 0.3 ? 'tt' : null; if (p.build.includes(p.drop)) p.drop = null; } }
      for (const o of G.offers.slice()) { if (rnd() < 0.3) MG.haggle(G, o); if (G.offers.includes(o) && rnd() < 0.8 && MG.freeSlot(G, o.kind)) MG.signDeal(G, o); }
      if (rnd() < 0.5 && G.market.staff.length) MG.hire(G, G.market.staff[ri(G.market.staff.length)]);
      if (rnd() < 0.1) MG.fire(G, Object.keys(G.staff)[ri(5)]);
      if (rnd() < 0.3) MG.upgrade(G, Object.keys(G.fac)[ri(6)]);
      if (rnd() < 0.4) { const ids = G.market.riders.concat(G.market.youth || []); if (ids.length) MG.signRider(G, ids[ri(ids.length)], 1 + ri(2)); }
      if (rnd() < 0.15) { const res = MG.squad(G).filter(r => r.id !== G.team.S && r.id !== G.team.R); if (res.length) MG.releaseRider(G, res[0].id); }
      if (rnd() < 0.2 && MG.squad(G).length > 2) { const sq = MG.squad(G); MG.setPair(G, sq[ri(sq.length)].id, sq[ri(sq.length)].id); MG.autoPair(G); if (G.team.S === G.team.R) { G.team.R = null; MG.autoPair(G); } }
      if (G.card) { cardsSeen[G.card.id] = 1; MG.resolveCard(G, ri(MG.cardOf(G.card.id).opts.length)); MG.fill(G, MG.cardOf(G.card.id).text, G.card.ctx); G.card = null; }
      // the season plan: random riders, blocks, targets and goals; then two riders per meeting where possible
      MG.tidyPlan(G);
      if (G.phase === 'preseason' || rnd() < 0.3) { for (const r of MG.squad(G)) { const p = MG.splan(G, r.id); for (let m = 0; m < 6; m++) { p.race[m] = rnd() < 0.55; p.train[m] = ['rest', 'sharpen', 'develop'][ri(3)]; p.goal[m] = Object.keys(MG.RGOALS)[ri(4)]; p.target[m] = rnd() < 0.15; } if (rnd() < 0.3) MG.autoPlan(G, r.id); } }
      for (let m = 0; m < 6; m++) { let rs = MG.ridersFor(G, m); while (rs.length > 2) { MG.splan(G, rs[rs.length - 1].id).race[m] = false; rs = MG.ridersFor(G, m); } }
      for (const r of MG.squad(G)) { MG.forecast(G, r.id); MG.verdict(G, r.id); }
      if (MG.ready(G)) { console.log('not ready', seed, MG.ready(G)); bad++; break; }
      check(G, 'hub');
      MG.startMeeting(G); G.mt.phase = 'night'; G.mt.gear = ['std', 'big', 'small'][ri(3)];
      while (G.mt) {
        const mt = G.mt;
        if (mt.phase === 'final') { MG.endMeeting(G); meetings++; break; }
        if (mt.phase === 'nightEnd') { if (G.card) { cardsSeen[G.card.id] = 1; const c = MG.cardOf(G.card.id); for (const o of c.opts) MG.fill(G, o.l, G.card.ctx); MG.resolveCard(G, ri(c.opts.length)); G.card = null; } MG.sleep(G, Object.keys(MG.PLANS)[ri(4)]); check(G, 'sleep'); continue; }
        for (const k in mt.orders) { mt.orders[k].plan = ['plan', 'plan', 'allin', 'save'][ri(4)]; mt.orders[k].rider = rnd() < 0.5 ? 'S' : 'R'; }
        if (mt.ei === 0 && rnd() < 0.3) for (const id in mt.goals) mt.goals[id] = { g: Object.keys(MG.RGOALS)[ri(4)], ev: MG.ALLIN_EVENTS[ri(7)] };
        const spec = MG.eventSpec(G), H = MG.fastHarvest(G, spec);
        if (rnd() < 0.06) H.hurt.push({ num: 1 + ri(12), k: ri(2) });         // falls, to exercise injuries and stand-ins
        if (rnd() < 0.05) H.use[7][0].crashes = 1;
        MG.applyResult(G, spec, H);
      }
      check(G, 'meeting end');
      JSON.parse(JSON.stringify(G));
    }
    if (G.phase === 'over') folded++;
  } catch (e) { bad++; console.log('CRASH seed', seed, e.stack.split('\n').slice(0, 4).join(' | ')); }
}
console.log('careers 40, meetings', meetings, 'folded', folded, 'problems', bad, 'cards seen', Object.keys(cardsSeen).length, 'of', MG.CARDS.length, 'missing:', MG.CARDS.map(c => c.id).filter(id => !cardsSeen[id]).join(','));
