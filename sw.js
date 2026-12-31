// Keeps a copy of the game on the phone so it opens offline. Bump VERSION when the game changes.
// Only its own copies are cleared: the Six-Day Manager app keeps its own beside them (six-day-manager/sw.js).
const VERSION = 'sixdays-31';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('sixdays-') && k !== VERSION).map(k => caches.delete(k))))); self.clients.claim(); });
// network first, so an update shows as soon as you are online; the saved copy when you are not
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
