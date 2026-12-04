// The contract between the race engine and the Six-Day Manager. Run by tools/build.py after every build.
// It fails, with a message saying what is missing, if the engine no longer offers what the manager relies on,
// and then runs one night of a meeting through the manager on the real engine.
//   node manager/test/contract.js [page]      page: the built game page (default index.html)
if (process.argv[2]) process.env.MG_PAGE = process.argv[2];
const API = 1;                    // the engine API this version of the manager was written for
const fail = m => { console.error('MANAGER CONTRACT FAILED: ' + m + '\n(the race engine changed: update manager/ or the engine, see manager/README.md)'); process.exit(1); };
let L; try { L = require('./load.js'); } catch (e) { fail('could not load the engine with the manager: ' + e.message); }
const { SIM, MG, MGTAP } = L;
if (SIM.API !== API) fail('the engine says API ' + SIM.API + ', the manager was written for API ' + API);
for (const k of ['plugins', 'createRace', 'step', 'eventResult', 'derive', 'standings', 'STAT_KEYS', 'EVENTS']) if (!(k in SIM)) fail('SIM.' + k + ' is missing');
if (!MGTAP.api) fail('the manager did not find the engine\'s plug-in point');
for (const k of ['top', 'acc', 'thr', 'sprEnd', 'rec', 'stam', 'resil', 'draft', 'hand', 'sling', 'tt']) if (!SIM.STAT_KEYS.includes(k)) fail('stat ' + k + ' is missing from SIM.STAT_KEYS');
// a short Madison straight on the engine: the fields the manager writes and reads
const R = MGTAP.real(Object.assign({}, MG.rules(), { autopilot: true, seed: 5, event: 'madison', laps: 30, crashes: false }));
if (!R.teams || R.teams.length !== 12) fail('a race no longer has 12 teams');
const t = R.teams[3];
for (const k of ['aggr', 'contest']) if (!(k in t.ai)) fail('team.ai.' + k + ' is missing');
if (!t.riders || t.riders.length !== 2 || !t.riders[0].stats) fail('team.riders[].stats is missing');
let n = 0; while (!R.finished && n++ < 2e6) SIM.step(R, 0.025);
if (!R.finished) fail('a 30-lap Madison did not finish');
if (!R.teams.some(x => 'attMul' in x.ai)) fail('team.ai.attMul is missing');
if (!Array.isArray(R.sprintResults)) fail('race.sprintResults is missing');
if (!Array.isArray(R.moveLog)) fail('race.moveLog is missing');
const res = SIM.eventResult(R); if (!Array.isArray(res) || res.length < 11) fail('eventResult no longer gives the order of the teams');
// the plug-in point: a race made through SIM.createRace passes through the manager's hook
let seen = 0; MGTAP.hook = (o, create) => { seen++; return create(o); }; SIM.createRace({ autopilot: true, seed: 2, event: 'scratch', laps: 2 }); MGTAP.hook = null;
if (seen !== 1) fail('SIM.createRace no longer goes through SIM.plugins.create');
// one night of a meeting through the manager
const G = MG.newCareer({ seed: 9 }); MG.finishSetup(G, G.setup.S[0], G.setup.R[0], 0);
if (MG.ready(G)) fail('a new career is not ready to start: ' + MG.ready(G));
MG.startMeeting(G); let races = 0; const t0 = Date.now();
while (G.mt && G.mt.phase !== 'nightEnd' && races < 20) { const spec = MG.eventSpec(G); MG.applyResult(G, spec, MG.harvest(MG.runAll(MG.makeRace(spec, true)))); races++; }
if (!G.mt || G.mt.phase !== 'nightEnd') fail('the first night of a meeting did not run to its end');
console.log('manager contract: engine API ' + SIM.API + ', hooks present, one night (' + races + ' races) run through the manager in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
