// Stop-start chasing, stages 0 and 1 of the plan of 17 Dec (project note "Stop-start chasing - exploration brief and test plan").
// Watches every team's "chasing" flag on every step of whole races, without changing anything, and reports:
//   how long each spell of chasing lasts; the same once gaps of under half a second are ignored; which condition was false on the step a spell ended;
//   what the rider did across a blink (a gap of under half a second between two spells); how often the chase line's make-up and its leader change.
//   node tools/lab/chase_flag_lab.js [races = 20] ['{"events":["madison","points","scratch"],"ridden":true,"opts":{...engine options...}}']
// "ridden": a scripted player who only holds a wheel in the bunch (and makes the Madison changes). Without it every team is a computer team.
const path = require('path');
const SIM = require(process.env.SIM_JS || path.join(__dirname, '..', '..', 'web', 'sim.js'));
const RULES = { rollIn: 5, tank: true, posture: true, restDrainMul: 3.5, reserveHard: 4, moves: true, sprintAware: true, counters: true, phases: true, sc1: true, sc2: true, sc3: true };
const DT = 0.025, LANE = SIM.LANE.sprint, KEY = 0.0125;
const N = +process.argv[2] || 20, C = JSON.parse(process.argv[3] || '{}');
const going = t => t.ai.mode === 'attack' || t.ai.mode === 'follow' || t.ai.mode === 'move';
const BINS = [0.1, 0.5, 1.5, 5, 1e9], BINN = ['under 0.1 s', '0.1 to 0.5 s', '0.5 to 1.5 s', '1.5 to 5 s', 'over 5 s'];
const bin = d => BINS.findIndex(b => d < b);

function runOne(event, seed) {
  const ridden = !!C.ridden;
  const o = Object.assign({ crashes: false, startRider: 'R', seed, jump: true, event, autopilot: !ridden }, RULES, event === 'madison' ? { minutes: 10 } : {}, ridden ? { rota: true, rotaIn: true } : {}, C.opts || {});
  const R = SIM.createRace(o), P = R.player;
  const S = { spells: [], blinks: [], ends: {}, starts: 0, chaseT: 0, moveT: 0, raceT: 0, lineChanges: 0, lineT: 0, leadTen: [], moves: 0, frontV: [], nCh: 0 };
  const T = new Map();      // per team: on0 (start of the spell in hand), off0 (when the last spell ended), before (the rider just before it ended)
  let nextChange = 30, lineKey = '', leadId = null, lead0 = 0, prevMove = false;
  const snap = t => { const r = t.active, ln = R.gChase.inLine || []; return { thr: r.throttle, h: r.targetH, pl: t.ai.pl ? t.ai.pl.state : null, idx: ln.indexOf(t), swing: !!t.ai.swing, v: r.v }; };
  for (let n = 0; n < 40 * 1800 && !R.finished; n++) {
    let inp = {};
    if (ridden) {
      const a = P.active; if (!a) break;
      inp = { steer: a.h < LANE - 0.012 ? 1 : a.h > LANE + 0.012 ? -1 : 0, throttleDelta: 0, sprint: false };
      const L = a.nb.lead, gap = a.nb.leadGap, to = !L || gap > 8 ? (a.dist > R.median + 2 ? 0.8 : 1.15) : gap > 2.5 ? 1.25 : gap > 1 ? 1.1 : 1.0;
      inp.throttleDelta = a.throttle < to - 0.006 ? KEY : a.throttle > to + 0.006 ? -KEY : 0;
      if (L && gap > 4 && gap < 14 && a.effort < 0.6 && !a.blown && L.v > a.v) inp.sprint = true;
      if (!R.solo) { const q = R.qte; if (q) { if (q.t >= q.ideal - (q.perfectHalf + q.goodHalf) / 2) { inp.slingPress = true; nextChange = R.time + 27; } } else if (P.relay.state === 'idle' && !P.relay.called && R.time >= nextChange && SIM.partnerOf(a).role === 'rest') inp.callToggle = true; }
    }
    const pre = new Map(); for (const t of R.teams) if (t.active && t.ai.chasing) pre.set(t.num, snap(t));
    SIM.step(R, DT, inp);
    if (R.time < 0) continue;
    S.raceT += DT; const mv = !!R.move; if (mv) S.moveT += DT; if (mv && !prevMove) S.moves++; prevMove = mv;
    let any = 0;
    for (const t of R.teams) {
      if (!t.active || t.out || (ridden && t === P)) continue;
      let st = T.get(t.num); if (!st) T.set(t.num, st = { on0: null, off0: null, before: null, low: null });
      const ch = !!t.ai.chasing; if (ch) any++;
      if (ch && st.on0 === null) {
        st.on0 = R.time; S.starts++;
        if (st.off0 !== null && R.time - st.off0 < 0.5 && st.before) {      // a blink: back on within half a second
          const now = snap(t), b = st.before;
          S.blinks.push({ gap: R.time - st.off0, eased: st.low < b.thr - 0.05, lowBy: b.thr - st.low, lane: Math.abs(now.h - b.h) > 0.03, lostPlace: b.idx >= 0 && (now.pl !== b.pl || (now.idx >= 0 && now.idx !== b.idx)), swung: !b.swing && (now.swing || st.swung), wasLead: b.idx === 0, inLine: b.idx >= 0 });
        }
        st.low = null; st.swung = false;
      } else if (!ch && st.on0 !== null) {
        const d = R.time - st.on0; S.spells.push({ team: t.num, t0: st.on0, t1: R.time });
        // which condition was false on the step it ended (read after the step, so approximate; first that applies)
        const mvNow = R.move, r = t.active;
        const why = !mvNow ? 'F: the move ended (caught, or blinked out for a step)' : (mvNow.conceded || mvNow.gaveUp) ? 'F: the chase conceded or the move sat up' : mvNow.lap0[t.num] !== undefined && going(t) ? 'the team joined the move' :
          t.ai.mode !== 'bunch' ? 'B: no longer in bunch mode (' + t.ai.mode + ')' : !(R.bunchOrder.includes(t) || r.dist - R.median > 0) ? 'A: no longer counted in the bunch' : t.ai.chTired ? 'E: cooked (red bar over 75%)' : r.reserve <= 30 ? 'tank at 30 or under (the mark for staying in a chase)' : 'C or other: the move no longer threatens it';
        S.ends[why] = S.ends[why] || [0, 0]; S.ends[why][0]++; if (d < 1.5) S.ends[why][1]++;
        if (why === 'tank at 30 or under (the mark for staying in a chase)' && d < 1.5) { S.tank = S.tank || { n: 0, band: 0, part: [0, 0, 0, 0], teams: new Set() }; S.tank.n++; if (r.reserve > 25) S.tank.band++; S.tank.part[Math.min(3, Math.floor(4 * R.lapsDone / Math.max(1, R.laps)))]++; S.tank.teams.add(t.num); }
        st.on0 = null; st.off0 = R.time; st.before = pre.get(t.num) || null; st.low = t.active.throttle; st.swung = !!t.ai.swing;
      } else if (!ch && st.off0 !== null && R.time - st.off0 < 0.5) { st.low = Math.min(st.low, t.active.throttle); if (t.ai.swing) st.swung = true; }
    }
    if (any) {
      S.chaseT += DT; S.nCh += any;
      const ln = (R.gChase.inLine || []).filter(t => t.active), key = ln.map(t => t.num).sort().join(',');
      if (ln.length) { S.lineT += DT; if (key !== lineKey) S.lineChanges++; }
      lineKey = key;
      const ld = ln.length ? ln[0].num : null;
      if (ld !== leadId) { if (leadId !== null) S.leadTen.push(R.time - lead0); leadId = ld; lead0 = R.time; }
      const bo = R.bunchOrder.filter(t => t.active); if (bo.length && n % 40 === 0) S.frontV.push(bo[0].active.v * 3.6);
    } else { lineKey = ''; if (leadId !== null) { S.leadTen.push(R.time - lead0); leadId = null; } }
  }
  for (const [num, st] of T) if (st.on0 !== null) S.spells.push({ team: num, t0: st.on0, t1: R.time });
  return S;
}

function report(event, runs) {
  const hist = sp => { const h = BINS.map(() => [0, 0]); for (const s of sp) { const d = s.t1 - s.t0, b = bin(d); h[b][0]++; h[b][1] += d; } return h; };
  const all = [], merged = []; let raceT = 0, moveT = 0, chaseT = 0, moves = 0, lineChanges = 0, lineT = 0, nCh = 0; const ends = {}, blinks = [], lead = [], fv = [];
  for (const S of runs) {
    all.push(...S.spells); raceT += S.raceT; moveT += S.moveT; chaseT += S.chaseT; moves += S.moves; lineChanges += S.lineChanges; lineT += S.lineT; nCh += S.nCh; blinks.push(...S.blinks); lead.push(...S.leadTen); fv.push(...S.frontV);
    for (const k in S.ends) { ends[k] = ends[k] || [0, 0]; ends[k][0] += S.ends[k][0]; ends[k][1] += S.ends[k][1]; }
    const by = {}; for (const s of S.spells) (by[s.team] = by[s.team] || []).push(s);
    for (const k in by) { const a = by[k].sort((x, y) => x.t0 - y.t0); let cur = Object.assign({}, a[0]); for (let i = 1; i < a.length; i++) { if (a[i].t0 - cur.t1 < 0.5) cur.t1 = a[i].t1; else { merged.push(cur); cur = Object.assign({}, a[i]); } } merged.push(cur); }
  }
  const n = runs.length, pc = (a, b) => b ? Math.round(100 * a / b) + '%' : '–', f1 = x => x.toFixed(1);
  const tot = sp => sp.reduce((a, s) => a + s.t1 - s.t0, 0);
  console.log('\n## ' + event + (C.ridden ? ' (scripted player sitting in)' : ' (all computer)') + ', ' + n + ' races' + (C.opts ? ' ' + JSON.stringify(C.opts) : ''));
  console.log('minutes a race ' + f1(raceT / 60 / n) + ' | moves a race ' + f1(moves / n) + ' | share of the race with a move away ' + pc(moveT, raceT) + ' | with any team chasing ' + pc(chaseT, raceT) + ' | teams chasing at a time ' + f1(nCh / Math.max(1, chaseT / DT)));
  console.log('spells of chasing a race: as flagged ' + f1(all.length / n) + ' | gaps under 0.5 s ignored ' + f1(merged.length / n));
  console.log('| Length of spell | As flagged: spells | share of chasing time | Gaps under 0.5 s ignored: spells | share of chasing time |\n|---|---|---|---|---|');
  const h1 = hist(all), h2 = hist(merged), t1 = tot(all), t2 = tot(merged);
  BINN.forEach((nm, i) => console.log('| ' + nm + ' | ' + pc(h1[i][0], all.length) + ' | ' + pc(h1[i][1], t1) + ' | ' + pc(h2[i][0], merged.length) + ' | ' + pc(h2[i][1], t2) + ' |'));
  const nb = blinks.length, cnt = k => blinks.filter(b => b[k]).length, il = blinks.filter(b => b.inLine);
  console.log('blinks (off and back on within 0.5 s) a race ' + f1(nb / n) + ' | rider eased by more than 5 points of effort ' + pc(cnt('eased'), nb) + ' | changed line ' + pc(cnt('lane'), nb) + ' | told to swing off ' + pc(cnt('swung'), nb) + ' | was in the chase line ' + pc(il.length, nb) + ' | of those, lost or changed its place ' + pc(il.filter(b => b.lostPlace).length, il.length) + ' | was leading the line ' + pc(cnt('wasLead'), nb));
  console.log('chase line: make-up changes a minute ' + f1(lineChanges / Math.max(1e-9, lineT / 60)) + ' | spells on the front of the line a race ' + f1(lead.length / n) + ' | of those under 2 s ' + pc(lead.filter(d => d < 2).length, lead.length) + ' | median ' + f1(lead.slice().sort((a, b) => a - b)[Math.floor(lead.length / 2)] || 0) + ' s');
  if (fv.length > 1) { const m = fv.reduce((a, b) => a + b, 0) / fv.length; let d = 0; for (let i = 1; i < fv.length; i++) d += Math.abs(fv[i] - fv[i - 1]); console.log('front of the bunch while a chase is on: ' + f1(m) + ' km/h, changing by ' + (d / (fv.length - 1)).toFixed(2) + ' km/h from one second to the next'); }
  { let n2 = 0, band = 0, tm = 0; const part = [0, 0, 0, 0]; for (const S of runs) if (S.tank) { n2 += S.tank.n; band += S.tank.band; tm += S.tank.teams.size; S.tank.part.forEach((x, i) => part[i] += x); }
    if (n2) console.log('short spells ended by the tank rule: ' + f1(n2 / n) + ' a race | tank between 25 and 30 at the time ' + pc(band, n2) + ' | by quarter of the race ' + part.map(x => pc(x, n2)).join(' / ') + ' | teams it happened to, a race ' + f1(tm / n)); }
  console.log('why a spell ended (share of all endings; share of the endings of spells under 1.5 s):');
  const te = Object.values(ends).reduce((a, e) => a + e[0], 0), ts = Object.values(ends).reduce((a, e) => a + e[1], 0);
  for (const k of Object.keys(ends).sort((a, b) => ends[b][0] - ends[a][0])) console.log('  ' + pc(ends[k][0], te).padStart(4) + '  ' + pc(ends[k][1], ts).padStart(4) + '  ' + k);
}
for (const ev of C.events || ['madison', 'points', 'scratch']) { const runs = []; for (let s = 0; s < N; s++) runs.push(runOne(ev, 501 + s)); report(ev, runs); }
