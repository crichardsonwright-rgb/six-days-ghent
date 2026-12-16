// Tables from move_lab.js results.   node tools/lab/move_report.js OUT.jsonl [more.jsonl ...]  > report.md
// A cell is event x the player's standing x computer riders in the move. Every plan rides the same seeds, so plans are compared race by race:
// a difference from the Worker is marked "~" when it is inside the noise (less than twice its standard error, from the paired races).
const fs = require('fs');
const rows = process.argv.slice(2).flatMap(f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))).filter(r => r.formed);
const PLANS = ['worker', 'half', 'puller', 'sitter', 'auto'], NAME = { worker: 'Worker', half: 'Half-worker', puller: 'Puller', sitter: 'Sitter', auto: 'All computer' };
const EV = { madison: 'Madison', points: 'Points race' }, ST = { lead: 'a lap up', level: 'level', down: 'a lap down' };
const mean = (a, f) => a.length ? a.reduce((s, r) => s + f(r), 0) / a.length : NaN, pct = x => isNaN(x) ? '–' : Math.round(100 * x) + '%', f1 = x => isNaN(x) ? '–' : x.toFixed(1), f0 = x => isNaN(x) ? '–' : Math.round(x);
const med = (a, f) => { const v = a.map(f).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : NaN; };
const lap = r => r.outcome === 'lap' ? 1 : 0;
function paired(a, b, f) {      // mean difference a - b over the seeds both have, and its standard error
  const bm = new Map(b.map(r => [r.key, r])), d = a.filter(r => bm.has(r.key)).map(r => f(r) - f(bm.get(r.key)));
  if (d.length < 2) return { d: NaN, se: NaN }; const m = d.reduce((x, y) => x + y, 0) / d.length, v = d.reduce((x, y) => x + (y - m) ** 2, 0) / (d.length - 1);
  return { d: m, se: Math.sqrt(v / d.length) };
}
for (const r of rows) r.key = [r.event, r.stand, r.n, r.seed].join('|');
const sel = (o) => rows.filter(r => Object.keys(o).every(k => r[k] === o[k]));
const out = [];
function block(title, filt) {
  out.push('', '### ' + title, '', '| Plan | Races | Took the lap | vs Worker | Caught | Dropped by the move | Sat up | Other | Lasted (median s) | Speed km/h | On the front working | Stuck on the front, s | Red bar at end | Tank at end | Computer riders: red / tank |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  const w = sel(Object.assign({ plan: 'worker' }, filt));
  for (const plan of PLANS) {
    const a = sel(Object.assign({ plan }, filt)); if (!a.length) continue;
    const c = o => pct(mean(a, r => r.outcome === o ? 1 : 0)), oth = mean(a, r => ['lap', 'caught', 'dropped', 'sat up'].includes(r.outcome) ? 0 : 1);
    const pd = plan === 'worker' || plan === 'auto' ? null : paired(a, w, lap);
    const vs = !pd ? '' : (pd.d >= 0 ? '+' : '') + Math.round(100 * pd.d) + ' pts' + (Math.abs(pd.d) < 2 * pd.se || pd.se === 0 ? ' ~' : '');
    out.push('| ' + [NAME[plan], a.length, pct(mean(a, lap)), vs, c('caught'), c('dropped'), c('sat up'), pct(oth), f0(med(a, r => r.dur)), f1(mean(a.filter(r => r.kmh), r => r.kmh)), plan === 'auto' ? pct(mean(a, r => r.frontT / Math.max(1, r.dur))) : pct(mean(a, r => r.turnT / Math.max(1, r.dur))), plan === 'auto' ? '' : f0(mean(a, r => r.stallT + r.pinT)), pct(mean(a, r => r.red)), f0(mean(a, r => r.tank)), pct(mean(a.filter(r => r.mRed !== null), r => r.mRed)) + ' / ' + f0(mean(a.filter(r => r.mTank !== null), r => r.mTank))].join(' | ') + ' |');
  }
}
function trouble(title, filt) {
  out.push('', '### ' + title, '', '| Plan | Turns taken a race | Tried to come through / gave up | Passed while leading: a race / a minute of leading | A computer rider out to come round the leading player: share of the leading time | Boxed in the line (times / s) | Pinned on the front (times / s) | Held up dropping in (times / s) | Nobody took over (times) | Back on a wheel after a turn, s |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const plan of PLANS.slice(0, 4)) {
    const a = sel(Object.assign({ plan }, filt)); if (!a.length) continue; const tt = a.reduce((s, r) => s + r.turnT, 0), rj = a.filter(r => r.rejoin !== null);
    out.push('| ' + [NAME[plan], f1(mean(a, r => r.turns)), f1(mean(a, r => r.through)) + ' / ' + f1(mean(a, r => r.throughFail)), f1(mean(a, r => r.round)) + ' / ' + (tt > 60 ? f1(a.reduce((s, r) => s + r.round, 0) / (tt / 60)) : '–'), tt > 60 ? pct(a.reduce((s, r) => s + (r.roundT || 0), 0) / tt) : '–', f1(mean(a, r => r.boxN)) + ' / ' + f1(mean(a, r => r.boxT)), f1(mean(a, r => r.pinN)) + ' / ' + f1(mean(a, r => r.pinT)), f1(mean(a, r => r.heldN)) + ' / ' + f1(mean(a, r => r.heldT)), f1(mean(a, r => r.noTaker)), f1(mean(rj, r => r.rejoin))].join(' | ') + ' |');
  }
}
out.push('## A. All cells together, by the player\'s standing');
for (const stand of ['lead', 'level', 'down']) block('Player ' + ST[stand] + ' (both events, one to three computer riders)', { stand });
out.push('', '## B. By event');
for (const event of ['madison', 'points']) block(EV[event] + ' (all standings and sizes)', { event });
out.push('', '## C. By size of move');
for (const n of [1, 2, 3]) block(n + ' computer rider' + (n > 1 ? 's' : '') + ' and the player', { n });
out.push('', '## D. Where the player is in the way, or the computer riders are');
trouble('All cells', {}); for (const n of [1, 2, 3]) trouble(n + ' computer rider' + (n > 1 ? 's' : ''), { n });
out.push('', '## F. What the lap cost, in the races where the player took it', '', '| Plan | Laps taken (of races) | Seconds from the move going clear | Red bar when it was taken | Tank when it was taken | Computer riders: red / tank |', '|---|---|---|---|---|---|');
for (const plan of PLANS) { const all = sel({ plan }), a = all.filter(r => r.outcome === 'lap'); out.push('| ' + [NAME[plan], a.length + ' of ' + all.length, f0(med(a, r => r.dur)), pct(mean(a, r => r.red)), f0(mean(a, r => r.tank)), pct(mean(a.filter(r => r.mRed !== null), r => r.mRed)) + ' / ' + f0(mean(a.filter(r => r.mTank !== null), r => r.mTank))].join(' | ') + ' |'); }
out.push('', '## E. Every cell');
for (const event of ['madison', 'points']) for (const stand of ['lead', 'level', 'down']) for (const n of [1, 2, 3]) {
  const one = sel({ event, stand, n }).find(r => r.decisions && Object.keys(r.decisions).length === n + 1); block(EV[event] + ', player ' + ST[stand] + ', ' + n + ' computer rider' + (n > 1 ? 's' : '') + (one && one.decisions ? ' (how the engine rated them: ' + Object.entries(one.decisions).map(([k, v]) => (k === '7' ? 'player ' : '') + v.split(':')[1]).join(', ') + ')' : ''), { event, stand, n });
}
console.log(out.join('\n'));
