// The Six-Day Manager's offline copy. Written by manager/make_app.py, which fills in the list of files with their fingerprints.
// Everything is served from the copy, never half old and half new: a new version is downloaded in full beside the old one and taken up the next time the app opens.
// A file that has not changed is not downloaded again.
const FILES = /*__FILES__*/{};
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
