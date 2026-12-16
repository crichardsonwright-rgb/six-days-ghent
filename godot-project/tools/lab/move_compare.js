// Before-and-after tables from move_lab.js results: one column a run, compared on the races (event, standing, size, plan, seed) that every run has.
//   node tools/lab/move_compare.js "Today=results/stage0-baseline-16dec.jsonl" "Rotation=a.jsonl,b.jsonl" ["Name=file,file" ...]  > report.md
// The first run is the "before". A difference from it is marked "~" when it is inside the noise (less than twice its standard error over the paired races).
const fs = require('fs');
const runs = process.argv.slice(2).map(a => { const i = a.indexOf('='), name = a.slice(0, i), m = new Map();
  for (const f of a.slice(i + 1).split(',')) for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (!l) continue; const r = JSON.parse(l); if (r.formed) m.set([r.event, r.stand, r.n, r.plan, r.seed].join('|'), r); }
  return { name, m }; });
// an all-computer race does not change with an option that only acts on a person: a run without those rows borrows them from the first run
const autoOf = runs.map(u => [...u.m.values()].some(r => r.plan === 'auto'));
runs.forEach((u, i) => { if (autoOf[i]) return; const has = new Set([...u.m.values()].map(r => [r.event, r.stand, r.n, r.seed].join('|')));
  for (const [k, r] of runs[0].m) if (r.plan === 'auto' && has.has([r.event, r.stand, r.n, r.seed].join('|'))) u.m.set(k, r); });
const keys = [...runs[0].m.keys()].filter(k => runs.every(u => u.m.has(k)));
const PLANS = ['worker', 'half', 'puller', 'sitter', 'auto'], NAME = { worker: 'Worker', half: 'Half-worker', puller: 'Puller', sitter: 'Sitter', auto: 'All computer' };
const pick = (u, f) => keys.map(k => u.m.get(k)).filter(f);
const mean = (a, f) => a.length ? a.reduce((s, r) => s + f(r), 0) / a.length : NaN;
const pct = x => isNaN(x) ? '–' : Math.round(100 * x) + '%', f1 = x => isNaN(x) ? '–' : x.toFixed(1), f0 = x => isNaN(x) ? '–' : String(Math.round(x));
const lap = r => r.outcome === 'lap' ? 1 : 0;
function vs(u, filt, f) {        // paired difference from the first run
  const d = keys.filter(k => filt(runs[0].m.get(k))).map(k => f(u.m.get(k)) - f(runs[0].m.get(k))).filter(x => !isNaN(x));
  if (d.length < 2) return ''; const m = d.reduce((x, y) => x + y, 0) / d.length, v = d.reduce((x, y) => x + (y - m) ** 2, 0) / (d.length - 1), se = Math.sqrt(v / d.length);
  return se === 0 || Math.abs(m) < 2 * se ? ' ~' : '';
}
const out = [], head = ['', ...runs.map(u => u.name)];
const table = (title, first, rows) => { out.push('', '### ' + title, '', '| ' + [first, ...head.slice(1)].join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|'); for (const r of rows) out.push('| ' + r.join(' | ') + ' |'); };
const cell = (filt, f, fmt, paired) => runs.map((u, i) => fmt(mean(pick(u, filt), f)) + (i && paired ? vs(u, filt, f) : ''));
out.push('Races compared in every column: ' + keys.length + ' (' + PLANS.map(p => NAME[p] + ' ' + keys.filter(k => k.split('|')[3] === p).length).join(', ') + ').');

const rowsLap = [];
for (const plan of PLANS) for (const [st, nm] of [['lead', 'a lap up'], ['level', 'level'], ['down', 'a lap down']]) rowsLap.push([NAME[plan] + ', player ' + nm, ...cell(r => r.plan === plan && r.stand === st, lap, pct, true)]);
table('Took the lap, by the player\'s standing', 'Plan', rowsLap);
const rowsN = [];
for (const plan of PLANS) for (const n of [1, 2, 3]) rowsN.push([NAME[plan] + ', ' + n + ' computer rider' + (n > 1 ? 's' : ''), ...cell(r => r.plan === plan && r.n === n, lap, pct, true)]);
table('Took the lap, by size of move', 'Plan', rowsN);
const rowsE = [];
for (const plan of PLANS) for (const [ev, nm] of [['madison', 'Madison'], ['points', 'points race']]) rowsE.push([NAME[plan] + ', ' + nm, ...cell(r => r.plan === plan && r.event === ev, lap, pct, true)]);
table('Took the lap, by event', 'Plan', rowsE);

// the stage 1 measures
const sum = (a, f) => a.reduce((s, r) => s + (f(r) || 0), 0);
const ratio = (filt, num, den, fmt) => runs.map(u => { const a = pick(u, filt), d = sum(a, den); return d > 0 ? fmt(sum(a, num) / d) : '–'; });
for (const plan of PLANS.slice(0, 4)) {
  const F = r => r.plan === plan, rows = [];
  rows.push(['While leading at pace: a computer rider out to come round (share of that time)', ...ratio(F, r => r.roundT, r => r.turnT, pct)]);
  for (const n of [1, 2, 3]) rows.push(['... with ' + n + ' computer rider' + (n > 1 ? 's' : ''), ...ratio(r => F(r) && r.n === n, r => r.roundT, r => r.turnT, pct)]);
  rows.push(['Actually passed while leading, a minute of leading', ...ratio(F, r => r.round, r => r.turnT / 60, f1)]);
  rows.push(['Turns on the front a race', ...cell(F, r => r.turns, f1)]);
  rows.push(['Time leading at pace (share of the move)', ...cell(F, r => r.turnT / Math.max(1, r.dur), pct)]);
  rows.push(['Went over the top to get a turn, a race', ...cell(F, r => r.through, f1)]);
  rows.push(['... and gave up (share of attempts)', ...ratio(F, r => r.throughFail, r => r.through, pct)]);
  rows.push(['Boxed in the line when pulling out, a race (seconds)', ...runs.map(u => f1(mean(pick(u, F), r => r.boxN)) + ' (' + f1(mean(pick(u, F), r => r.boxT)) + ')')]);
  rows.push(['Pinned on the front, could not swing up: races with it', ...cell(F, r => r.pinN > 0 ? 1 : 0, pct, true)]);
  rows.push(['... times a race (seconds a race)', ...runs.map(u => f1(mean(pick(u, F), r => r.pinN)) + ' (' + f1(mean(pick(u, F), r => r.pinT)) + ')')]);
  rows.push(['Held up coming down to the line, a race (seconds)', ...runs.map(u => f1(mean(pick(u, F), r => r.heldN)) + ' (' + f1(mean(pick(u, F), r => r.heldT)) + ')')]);
  rows.push(['Swung off and nobody came through, a race', ...cell(F, r => r.noTaker, f1)]);
  rows.push(['Stuck on the front with nobody leading, seconds a race', ...cell(F, r => r.stallT, f1)]);
  rows.push(['From swinging off to back on a wheel, s', ...runs.map(u => f1(mean(pick(u, r => F(r) && r.rejoin !== null), r => r.rejoin)))]);
  for (const n of [1, 2, 3]) rows.push(['... behind ' + n + ' computer rider' + (n > 1 ? 's' : ''), ...runs.map(u => f1(mean(pick(u, r => F(r) && r.n === n && r.rejoin !== null), r => r.rejoin)))]);
  rows.push(['Dropped by the move (share of races)', ...cell(F, r => r.outcome === 'dropped' ? 1 : 0, pct, true)]);
  rows.push(['... and the computer riders then took the lap (races)', ...runs.map(u => pick(u, r => F(r) && r.outcome === 'dropped').length + ' (' + pick(u, r => F(r) && r.outcome === 'dropped' && r.mateLap).length + ')')]);
  rows.push(['Caught', ...cell(F, r => r.outcome === 'caught' ? 1 : 0, pct, true)]);
  rows.push(['Move speed, km/h', ...cell(r => F(r) && r.kmh, r => r.kmh, f1, true)]);
  rows.push(['Lasted (mean s)', ...cell(F, r => r.dur, f0)]);
  rows.push(['Player: red bar / tank at the end', ...runs.map(u => pct(mean(pick(u, F), r => r.red)) + ' / ' + f0(mean(pick(u, F), r => r.tank)))]);
  rows.push(['Computer riders: red bar / tank at the end', ...runs.map(u => pct(mean(pick(u, r => F(r) && r.mRed !== null), r => r.mRed)) + ' / ' + f0(mean(pick(u, r => F(r) && r.mTank !== null), r => r.mTank)))]);
  rows.push(['When the lap was taken: player red bar / tank', ...runs.map(u => pct(mean(pick(u, r => F(r) && lap(r)), r => r.red)) + ' / ' + f0(mean(pick(u, r => F(r) && lap(r)), r => r.tank)))]);
  table(NAME[plan], 'Measure', rows);
}
// speed against an all-computer move of the same size (level standings, where every rider is asked to work)
const rowsS = [];
for (const n of [1, 2, 3]) for (const plan of ['worker', 'auto']) rowsS.push([NAME[plan] + ', ' + n + ' computer rider' + (n > 1 ? 's' : '') + (plan === 'auto' ? ' + the player\'s team ridden by the computer' : ''), ...cell(r => r.plan === plan && r.n === n && r.stand === 'level' && r.kmh, r => r.kmh, f1, true)]);
table('Move speed, level standings, km/h', 'Move', rowsS);
// every cell
const rowsC = [];
for (const [ev, en] of [['madison', 'Madison'], ['points', 'Points']]) for (const [st, sn] of [['lead', 'a lap up'], ['level', 'level'], ['down', 'a lap down']]) for (const plan of PLANS)
  rowsC.push([en + ', ' + sn + ': ' + NAME[plan] + ' (1 / 2 / 3)', ...runs.map(u => [1, 2, 3].map(n => f0(100 * mean(pick(u, r => r.event === ev && r.stand === st && r.plan === plan && r.n === n), lap))).join(' / '))]);
table('Lap rate in every cell, %', 'Event, standing: plan (computer riders)', rowsC);
console.log(out.join('\n'));
