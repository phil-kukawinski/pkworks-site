// Meter Maids notifications: shows pushes from the server and opens the app when one is tapped.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Meter Maids', {
    body: d.body || '',
    tag: d.tag || undefined,
    icon: '/meter-maids/icon-192.png',
    badge: '/meter-maids/badge-96.png',
    data: { url: d.url || '/meter-maids' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/meter-maids';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (new URL(c.url).pathname.startsWith('/meter-maids') && 'focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
