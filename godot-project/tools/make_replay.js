// Record a stretch of an all-AI race so the desktop (non-browser) preview has something to draw.
const fs = require('fs'), path = require('path'), vm = require('vm');
const web = path.join(__dirname, '..', 'web');
vm.runInThisContext(fs.readFileSync(path.join(web, 'sim.js'), 'utf8')); vm.runInThisContext(fs.readFileSync(path.join(web, 'bridge.js'), 'utf8'));
const secs = +process.argv[2] || 60, skip = +process.argv[3] || 60, fps = 30;
const stat = SD.create(JSON.stringify({ autopilot: true, seed: 11, laps: 40 }));
for (let t = 0; t < skip * 10; t++) SD.tick(0.1, 0, 0, 0, 1);
const frames = [], slows = [];
for (let i = 0; i < secs * fps; i++) { frames.push(Buffer.from(SD.tick(1 / fps, 0, 0, 0, 1).buffer)); if (i % 8 === 0) slows.push(SD.slow()); }
const sb = Buffer.from(stat), hd = Buffer.alloc(16);
hd.writeUInt32LE(sb.length, 0); hd.writeUInt32LE(frames.length, 4); hd.writeUInt32LE(frames[0].length, 8); hd.writeUInt32LE(fps, 12);
fs.writeFileSync(path.join(__dirname, '..', 'replay', 'replay.bin'), Buffer.concat([hd, sb, ...frames]));
fs.writeFileSync(path.join(__dirname, '..', 'replay', 'replay_slow.json'), '[' + slows.join(',') + ']');
console.log('frames', frames.length, 'bytes/frame', frames[0].length, JSON.parse(slows[slows.length - 1]).table.slice(0, 3));
