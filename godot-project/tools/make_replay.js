// Record a stretch of a race so the desktop (non-browser) preview has something to draw.
// usage: make_replay.js SECONDS SKIP_SECONDS [human|ai] [event] [back]   (back: the ridden rider eases off and drifts to the back; in a time trial, X is never pressed)
const fs = require('fs'), path = require('path'), vm = require('vm');
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'sim.js'), 'utf8')); vm.runInThisContext(fs.readFileSync(path.join(web, 'bridge.js'), 'utf8'));
const secs = +process.argv[2] || 60, skip = +process.argv[3] || 60, fps = 30;
const human = process.argv[4] === 'human';
const event = process.argv[5] || '';
const back = process.argv[6] === 'back';   // e.g. points: record that event as the app starts it (no laps given, so it runs its own length)
const store = {}; globalThis.localStorage = { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };   // so a programme can 'save'
// event 'prog:night-short' records the first race of that programme, so the results carry the classification and what comes next
const stat = SD.create(JSON.stringify(event.indexOf('prog:') === 0 ? { prog: event.slice(5), fresh: true, seed: 11, startRider: 'R' } : event ? { autopilot: !human, seed: 11, event, night: 1, startRider: 'R' } : { autopilot: !human, seed: 11, laps: 40 }));
let n = 0, lastF = null;
// a time trial ridden as a person would: pace the wind-up to what the partner can follow, drop to the black line, press X on the line, then everything (the last argument 'back' here means: never press X)
const ttDrive = dt => { const R = SD.R, T = R.tt, tm = R.player, a = tm.active; let steer = 0, thr = 0, spr = 0;
  if (T.phase === 'windup') { const lead = tm.ttLead, fol = tm.ttRider, toLine = Math.max(0, -lead.dist), prog = Math.min(1, Math.max(0, 1 - toLine / (T.wind * SIM.LAP)));
    const vHold = fol.par.vThr / Math.cbrt(1 - 0.85 * fol.par.draftMax), vEnd = Math.min(0.985 * lead.par.vTop, vHold * 1.02), vDes = 11.5 + (vEnd - 11.5) * Math.pow(prog, 0.8);
    thr = lead.v < vDes ? 1 : -1; steer = toLine < 0.5 * SIM.LAP && lead.h > 0.1 ? -1 : 0;
    if (!back && lastF && lastF[6] > 0.5 && lastF[7] >= lastF[9] - 0.02) SD.press('sling'); }
  else { thr = 1; spr = 1; steer = a && a.h > 0.08 ? -1 : 0; }
  lastF = SD.tick(dt, steer, thr, spr, 1); return lastF; };
const drive = dt => { if (human && SD.R.tt) return ttDrive(dt); n++; if (human) { if (n % 900 === 300) SD.press('call'); if (lastF && lastF[6] > 0.5 && lastF[7] >= lastF[9] - 0.02) SD.press('sling'); }
  const a = human && SD.R.player.active; const steer = a ? (a.charge > 0.6 ? 1 : a.h > 0.2 ? -1 : 0) : 0;
  lastF = SD.tick(dt, steer, back ? (a && a.throttle > 0.78 ? -1 : 0) : a && a.throttle < 1.05 ? 1 : 0, 0, 1); return lastF; };
for (let t = 0; t < skip * 40; t++) drive(0.025);
const frames = [], slows = [];
for (let i = 0; i < secs * fps; i++) { frames.push(Buffer.from(drive(1 / fps).buffer)); if (i % 8 === 0) slows.push(SD.slow()); }
const sb = Buffer.from(stat), hd = Buffer.alloc(16);
hd.writeUInt32LE(sb.length, 0); hd.writeUInt32LE(frames.length, 4); hd.writeUInt32LE(frames[0].length, 8); hd.writeUInt32LE(fps, 12);
fs.writeFileSync(path.join(__dirname, '..', 'replay', 'replay.bin'), Buffer.concat([hd, sb, ...frames]));
fs.writeFileSync(path.join(__dirname, '..', 'replay', 'replay_slow.json'), '[' + slows.join(',') + ']');
console.log('frames', frames.length, 'bytes/frame', frames[0].length, JSON.parse(slows[slows.length - 1]).table.slice(0, 3));
