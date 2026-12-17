# Writes a copy of the engine with test switches that take the computer riders' tank limits off, for tank_lab.js and tank_staged.js. The game's own engine is not touched.
#   python3 tools/lab/tank_switches.py web/sim.js /tmp/sim_tank.js
# Switches (all off unless given): stayMark (tank at which a team leaves a chase, 30 today), freeChase (no tank limit on starting or staying in a chase),
# freeMove (a rider in a move or attack does not give up or stop working for lack of tank), freeAll (nor is joining, countering, attacking, bridging or sprinting limited by it).
import sys
s = open(sys.argv[1]).read()
def rep(old, new):
    global s
    assert s.count(old) == 1, old
    s = s.replace(old, new)
rep("const need = R => 15 + 40 * clamp(", "const need = R => R.opts.freeAll ? 0 : 15 + 40 * clamp(")
rep("(t.ai.chasing ? t.active.reserve > 30 : !t.ai.satUp && !t.ai.swing && t.ai.resp >= R.respThr && t.active.reserve > (R.opts.tank ? Math.max(25, 0.6 * need(R)) : 40))",
    "(t.ai.chasing ? t.active.reserve > (R.opts.freeChase ? -1 : R.opts.stayMark || 30) : !t.ai.satUp && !t.ai.swing && t.ai.resp >= R.respThr && t.active.reserve > (R.opts.freeChase ? -1 : R.opts.tank ? Math.max(25, 0.6 * need(R)) : 40))")
rep("if (r.effort > P.tiredOut || r.reserve < 35) t.ai.tired = 2;", "if (r.effort > P.tiredOut || (!R.opts.freeMove && r.reserve < 35)) t.ai.tired = 2;")
rep("if (r.reserve < 30 && !(mv && mv.conceded)) ai.mode = 'bunch';", "if (!R.opts.freeMove && r.reserve < 30 && !(mv && mv.conceded)) ai.mode = 'bunch';")
rep("if (g.pair && r.reserve < 30 && !(mv && mv.conceded)) ai.mode = 'bunch';", "if (!R.opts.freeMove && g.pair && r.reserve < 30 && !(mv && mv.conceded)) ai.mode = 'bunch';")
rep("stalled || r.reserve < 30 || ai.attackT > 200", "stalled || (!R.opts.freeMove && r.reserve < 30) || ai.attackT > 200")
rep("(r.effort < 0.5 || fresh) && r.reserve > 20 && R.rng() < 0.8", "(r.effort < 0.5 || fresh) && (R.opts.freeAll || r.reserve > 20) && R.rng() < 0.8")
rep("lapsToGo > 8 && r.reserve > 50 && R.rng() < 0.15 * ai.aggr", "lapsToGo > 8 && (R.opts.freeAll || r.reserve > 50) && R.rng() < 0.15 * ai.aggr")
open(sys.argv[2], 'w').write(s)
print('written', sys.argv[2])
