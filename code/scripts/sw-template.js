const CACHE = 'compass-__CACHE_VERSION__';
const FILES = __PRECACHE_FILES__;
self.addEventListener('install', event => { event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES))); });
self.addEventListener('message', event => { if (event.data?.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('compass-')&&key!==CACHE).map(key=>caches.delete(key)))), self.clients.claim()])); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(()=>caches.match('/'))); return;
  }
  event.respondWith(caches.match(event.request).then(cached=>cached || fetch(event.request)));
});
self.addEventListener('push', event => {
  let data = { title: 'A little check-in', body: 'Your next small win is waiting.', url: '/', tag: 'compass' };
  try { if (event.data) data = {...data,...event.data.json()}; } catch {}
  event.waitUntil(self.registration.showNotification(data.title, { body:data.body, icon:'/icons/icon-192.png', badge:'/icons/icon-192.png', tag:data.tag, data:{url:'/'} }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
    for (const client of clients) if (new URL(client.url).origin===self.location.origin) { await client.focus(); return; }
    return self.clients.openWindow('/');
  }));
});
