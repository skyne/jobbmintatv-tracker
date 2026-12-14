const CACHE = 'jmatv-shell-v2';
const SCOPE = self.registration.scope;
const shell = (p) => new URL(p, SCOPE).toString();
const SHELL = [shell('./'), shell('index.html'), shell('manifest.webmanifest'), shell('icon.svg'), shell('icon-192.png'), shell('icon-512.png')];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(shell('index.html'), copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(shell('index.html')))
    );
    return;
  }
  if (url.origin === self.location.origin) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    })));
  }
});
