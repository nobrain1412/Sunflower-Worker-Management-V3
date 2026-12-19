/* Service worker: chỉ dùng để nhận thông báo đẩy (nhắc đưa phỏng vấn, công nhân nghỉ,
   bảng vân tay mới, trả đồng phục).
   Không cache trang, nên không ảnh hưởng tới việc deploy bản mới. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || 'Sunflower';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: data.tag || 'sunflower',
    renotify: true,
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Chỉ mở đường dẫn trong chính trang này, không đi ra trang khác
  let path = '/';
  try {
    const u = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
    if (u.origin === self.location.origin) path = u.pathname + u.search;
  } catch { /* giữ '/' */ }
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus();
        if ('navigate' in c) return c.navigate(path);
        return undefined;
      }
    }
    return self.clients.openWindow(path);
  })());
});
