// Six-Day Manager: how the manager reaches the race engine, which it never edits.
// With the engine's door for layers on top (SIM.plugins, SIM.API 1) it wraps race creation there; with an older engine
// it wraps SIM.createRace instead. T.hook (set while a race is ridden in the game) may dress a race the game creates;
// T.real makes a race with no wrapping; T.rules are the rules the game races with.
const MGTAP = (() => {
  const T = { hook: null, noted: null, api: SIM.API || 0 };
  const note = o => { if (o && o.autopilot && !o._sub && !T.noted) { const r = Object.assign({}, o); for (const k of ['autopilot', 'seed', 'laps', 'event', 'minutes', 'night', 'crashes', 'startRider', 'standings', 'fatigue']) delete r[k]; if (r.moves) T.noted = r; } };
  if (SIM.plugins) {
    SIM.plugins.create = (o, create) => { note(o); return T.hook ? T.hook(o, create) : create(o); };
    T.real = o => { const p = SIM.plugins.create; SIM.plugins.create = null; try { return SIM.createRace(o); } finally { SIM.plugins.create = p; } };
  } else {
    const real = SIM.createRace; T.real = real;
    SIM.createRace = o => { note(o); return T.hook ? T.hook(o, real) : real(o); };
  }
  Object.defineProperty(T, 'rules', { get: () => SIM.gameRules || T.noted });
  return T;
})();
