/* ============================================================
   SIX-DAY MANAGER — rider goals. The engine's own AI rides the race; between steps the manager adjusts the two things
   the engine leaves alone from step to step: how keen the team is to attack (ai.aggr) and, once the engine has decided
   whether to sprint for the coming sprint, that decision. Nothing in the engine is changed.
   ============================================================ */
(() => {
  // aggr: the engine's own AI teams range 0.5 to 1.5. sprint: 'all' | 'none' | 'tied' (only when level on laps with a rival close on points) | 'engine' (leave it)
  // fat: fatigue carried from the race, against the usual. seen: how much the crowd and sponsors notice each move
  const GOALS = MG.RGOALS = {
    overall: { name: 'Win the overall', short: 'Overall', icon: 'star', att: 2.2, sprint: 'tied', fat: 1.05, seen: 1,
      d: 'Goes for laps all race long, and sprints for points only when level on laps with a rival.' },
    points: { name: 'Sprint for points', short: 'Points', icon: 'flash', att: 1.2, nearSprint: 4.5, nearAtt: 6, sprint: 'all', fat: 1.0, seen: 1,
      d: 'Rides every sprint, intermediate and final, and times his attacks for the laps before a sprint line. Quieter in between, so a little fresher.' },
    allin: { name: 'All in for one race', short: 'All in', icon: 'target', att: 0.12, sprint: 'none', fat: 0.7, seen: 1, target: true,
      d: 'Sits in and saves his legs everywhere else, then empties the tank in the one race you pick.' },
    jersey: { name: 'Show the jersey', short: 'Jersey', icon: 'jersey', att: 3.0, sprint: 'all', fat: 1.25, seen: 1.8,
      d: 'Daring, flashy racing for the crowd: attacks, counters and every sprint, whatever the result. The sponsors love it; the legs pay.' }
  };
  const ALLIN_ON = { att: 2.4, sprint: 'all', fat: 1.15 };      // the chosen race, when going all in
  MG.GOAL_WISH = { overall: ['laps', 'leader', 'madison', 'topn', 'podium'], points: ['sprints', 'eventwin'], allin: ['elim', 'flying', 'tt', 'eventwin', 'madison'], jersey: ['crowd'] };
  MG.ALLIN_EVENTS = ['madison', 'points', 'elim', 'teamelim', 'scratch', 'flying', 'tt500'];
  MG.goalOf = (G, rid) => { const o = G.mt && G.mt.goals && G.mt.goals[rid]; return o && GOALS[o.g] ? o : { g: 'overall' }; };
  // the settings for one rider in one race
  MG.goalFor = (G, rid, event) => {
    const o = MG.goalOf(G, rid), base = Object.assign({ g: o.g }, GOALS[o.g]);
    if (o.g === 'allin') return o.ev === event ? Object.assign(base, ALLIN_ON, { on: true }) : base;
    return base;
  };
  // the goals for the player's two riders in this race: the meeting plan, unless the race has an override
  MG.raceGoals = (G, spec) => {
    const out = {}, f = spec.field[6], plan = spec.plan || 'plan';
    for (const type of ['S', 'R']) {
      const rid = f[type].rid, own = G.team[type] && G.riders[G.team[type]] ? G.team[type] : rid;      // a stand-in rides to the plan of the rider he replaces
      let g = MG.goalFor(G, own, spec.event);
      if (plan === 'allin') g = Object.assign({}, GOALS.allin, ALLIN_ON, { g: 'allin', on: true });
      else if (plan === 'save') g = Object.assign({}, GOALS.allin, { g: 'save' });
      out[rid] = g;
    }
    return out;
  };
  MG.saveGoal = () => Object.assign({}, GOALS.allin, { g: 'save' });
  MG.allinGoal = () => Object.assign({}, GOALS.allin, ALLIN_ON, { g: 'allin', on: true });
  // the levers, applied between steps to the player's team only
  const LP = t => t.lapGain, PP = t => t.points;
  function tiedRival(R, team) { return R.teams.some(t => t !== team && !t.out && LP(t) === LP(team) && Math.abs(PP(t) - PP(team)) <= 15); }
  MG.director = (R) => {
    const D = R.mgGoals; if (!D) return;
    const team = R.player; if (!team || team.out || !team.active) return;
    const r = team.active, g = D[r.mgId] || D._; if (!g) return;
    const ai = team.ai;
    // how often the team attacks is the engine's aggression times a stance factor it works out afresh each step from the standings;
    // the aggression is set so that the product is the goal's figure. A team a clear lap up keeps the engine's own defending stance when it is racing for the overall
    const mul = ai.attMul || 1;
    // a points rider times his attacks for the sprints: keen in the laps before a sprint line, quiet the rest of the time
    let att = g.att;
    if (g.nearSprint && R.toSprint !== undefined) att = R.toSprint > 2 * SIM.LAP && R.toSprint < (g.nearSprint) * SIM.LAP ? g.nearAtt : g.att;
    ai.aggr = g.g === 'overall' && ai.posture === 'defend' ? 1 : Math.max(0.05, Math.min(5, att / mul));
    if (ai.sprintLap === R.nextSprintLap && ai.mgLap !== R.nextSprintLap) {       // the engine has just decided about the coming sprint
      ai.mgLap = R.nextSprintLap;
      const want = g.sprint === 'all' ? (!R.opts.tank || r.reserve >= 0.4 * (15 + 40 * Math.max(0, Math.min(1, (R.laps - R.lapsDone) / Math.max(1, R.laps))))) : g.sprint === 'none' ? false : g.sprint === 'tied' ? (tiedRival(R, team) || (!R.timed && R.nextSprintLap === R.laps)) : ai.contest;
      if (want && !ai.contest) { ai.contest = true; if (ai.mode === 'bunch') { ai.mode = 'sprint'; ai.swing = false; ai.sprintDoneT = 0; } }
      else if (!want && ai.contest) { ai.contest = false; if (ai.mode === 'sprint') ai.mode = 'bunch'; }
    }
  };
  MG.stepRace = (R, dt) => { if (R.mgGoals && !(R.player.isPlayer && !R.opts.autopilot)) MG.director(R); SIM.step(R, dt, {}); };
})();
