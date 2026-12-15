// Record a stretch of a race so the desktop (non-browser) preview has something to draw.
// usage: make_replay.js SECONDS SKIP_SECONDS [human|ai] [event] [back]   (back: the ridden rider eases off and drifts to the back)
const fs = require('fs'), path = require('path'), vm = require('vm');
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'sim.js'), 'utf8')); vm.runInThisContext(fs.readFileSync(path.join(web, 'bridge.js'), 'utf8'));
const secs = +process.argv[2] || 60, skip = +process.argv[3] || 60, fps = 30;
const human = process.argv[4] === 'human';
const event = process.argv[5] || '';
const back = process.argv[6] === 'back';   // e.g. points: record that event as the app starts it (no laps given, so it runs its own length)
const stat = SD.create(JSON.stringify(event ? { autopilot: !human, seed: 11, event, night: 1, startRider: 'R' } : { autopilot: !human, seed: 11, laps: 40 }));
let n = 0, lastF = null;
const drive = dt => { n++; if (human) { if (n % 900 === 300) SD.press('call'); if (lastF && lastF[6] > 0.5 && lastF[7] >= lastF[9] - 0.02) SD.press('sling'); }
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
