// Keeps the page itself on the device, so Phoenix opens without a connection.
// VERSION and FILES are filled in by tools/cloud.mjs. Training data never passes through here.
const VERSION = '__VERSION__', FILES = __FILES__;
self.addEventListener('install', event => { self.skipWaiting(); event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' }))))); });
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(names => Promise.all(names.filter(name => name !== VERSION).map(name => caches.delete(name)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(caches.match(event.request.mode === 'navigate' ? '/' : event.request, { ignoreSearch: event.request.mode === 'navigate' }).then(found => found || fetch(event.request)));
});
