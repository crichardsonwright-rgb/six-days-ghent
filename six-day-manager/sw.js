// The Six-Day Manager's offline copy. Written by manager/make_app.py, which fills in the list of files with their fingerprints.
// Everything is served from the copy, never half old and half new: a new version is downloaded in full beside the old one and taken up the next time the app opens.
// A file that has not changed is not downloaded again.
const FILES = {
"godot/index.apple-touch-icon.png": [
"4de9a93ef69d22e5",
11928
],
"godot/index.audio.position.worklet.js": [
"9563a71ccf01e408",
2968
],
"godot/index.audio.worklet.js": [
"5b476a9c9ce642c0",
7298
],
"godot/index.icon.png": [
"bf68dd0bf74c96e9",
5687
],
"godot/index.js": [
"c430d0e8fbfdbb75",
282807
],
"godot/index.pck": [
"e8b86211ce60c6a5",
419128
],
"godot/index.png": [
"3cb4495c0b98dfbe",
21443
],
"godot/index.wasm": [
"ff9a6dd128625680",
32012415
],
"six-day-manager/fonts/barlow-condensed-latin-500-normal.woff2": [
"e8cdddcef568ba4c",
21292
],
"six-day-manager/fonts/barlow-condensed-latin-600-normal.woff2": [
"1db1bfc7c7e6edde",
22264
],
"six-day-manager/fonts/barlow-condensed-latin-700-normal.woff2": [
"7b0a1a64379e0903",
22388
],
"six-day-manager/fonts/barlow-condensed-latin-ext-500-normal.woff2": [
"eafbb82c8ac63186",
13760
],
"six-day-manager/fonts/barlow-condensed-latin-ext-600-normal.woff2": [
"5351203f2a35db25",
14152
],
"six-day-manager/fonts/barlow-condensed-latin-ext-700-normal.woff2": [
"1968d3ed6033fd1a",
14224
],
"six-day-manager/fonts/barlow-latin-400-normal.woff2": [
"ecda3dececea6918",
22096
],
"six-day-manager/fonts/barlow-latin-500-italic.woff2": [
"50df5d8011515de9",
24308
],
"six-day-manager/fonts/barlow-latin-500-normal.woff2": [
"2bb52fb4fc06f72b",
21796
],
"six-day-manager/fonts/barlow-latin-600-normal.woff2": [
"87bea23eaaaeb69e",
22724
],
"six-day-manager/fonts/barlow-latin-700-normal.woff2": [
"988f33884418f5bf",
22704
],
"six-day-manager/fonts/barlow-latin-ext-400-normal.woff2": [
"e3e71cb865bb5da7",
13804
],
"six-day-manager/fonts/barlow-latin-ext-500-italic.woff2": [
"abfbb95d66aaf0e2",
14972
],
"six-day-manager/fonts/barlow-latin-ext-500-normal.woff2": [
"e0fa23d661d59935",
13992
],
"six-day-manager/fonts/barlow-latin-ext-600-normal.woff2": [
"f21603eb295aff16",
14488
],
"six-day-manager/fonts/barlow-latin-ext-700-normal.woff2": [
"4d9140023b113919",
14468
],
"six-day-manager/icon-180.png": [
"d27314199723aa8d",
7928
],
"six-day-manager/icon-192.png": [
"831ab58e6f29176f",
8692
],
"six-day-manager/icon-512.png": [
"db54187c98443333",
26458
],
"six-day-manager/icon-maskable-512.png": [
"151ef426c698e600",
22472
],
"six-day-manager/index.html": [
"8e465b7ef679afc1",
496933
],
"six-day-manager/manifest.webmanifest": [
"9dd0a8a5a221f21f",
569
],
"six-day-manager/race.html": [
"28999916f262eee4",
22505
]
};
const CACHE = 'sixday-manager-files', ROOT = new URL('../', self.registration.scope).href, HOME = new URL('./', self.registration.scope).href;
const key = p => ROOT + p + '?h=' + FILES[p][0];
const tell = async m => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(Object.assign({ t: 'save' }, m)); };
async function save() {
  const c = await caches.open(CACHE), want = []; for (const p in FILES) if (!(await c.match(key(p)))) want.push(p);
  const total = want.reduce((a, p) => a + FILES[p][1], 0) || 1; let got = 0, said = 0;
  for (const p of want) {
    const r = await fetch(key(p), { cache: 'no-store' }); if (!r.ok) throw new Error(p + ' ' + r.status);
    const buf = new Uint8Array(FILES[p][1]); let n = 0; const rd = r.body.getReader();
    for (;;) { const x = await rd.read(); if (x.done) break; if (n + x.value.length > buf.length) throw new Error('changed: ' + p); buf.set(x.value, n); n += x.value.length; got += x.value.length; if (got / total - said > 0.01) { said = got / total; tell({ p: Math.min(0.99, said) }); } }
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    if (n !== buf.length || h !== FILES[p][0]) throw new Error('changed: ' + p);      // not the file this version was built with (a page still being published): try again next time
    await c.put(key(p), new Response(buf, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
  }
}
self.addEventListener('install', e => e.waitUntil(save().catch(async x => { await tell({ fail: 1 }); throw x; })));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE), keep = new Set(Object.keys(FILES).map(key)); for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r);
  await self.clients.claim(); await tell({ p: 1 });
})()));
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = e.request.url.split(/[?#]/)[0]; let p = u === HOME ? (HOME + 'index.html') : u; if (!p.startsWith(ROOT)) return; p = p.slice(ROOT.length);
  if (!FILES[p]) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(key(p))).then(r => r || fetch(e.request)));
});
