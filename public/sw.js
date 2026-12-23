/* Social Spin service worker — shows push notifications and opens the right page when tapped. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Required by some browsers for the app to count as installable. Plain pass-through: nothing is cached,
// so players always get the latest version of the site.
self.addEventListener('fetch', () => {});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Social Spin';
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    vibrate: [200, 100, 200],
    data: { url: data.url || '/' },
  };

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // If the app is open and in front, the in-app alert (sound, badge, toast) already covers it.
      const appInFront = clientList.some((c) => c.visibilityState === 'visible' && c.focused);
      if (appInFront) {
        clientList.forEach((c) => c.postMessage({ type: 'push-received', data }));
        return;
      }
      await self.registration.showNotification(title, options);
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const targetPath = new URL(target).pathname;
      const isStaff = (path) => path.startsWith('/admin') || path.startsWith('/support');
      const sameArea = (c) => isStaff(new URL(c.url).pathname) === isStaff(targetPath);
      // Staff alerts point at /admin; if a chat-support (/support) window is open, use that one.
      const existing = clientList.find((c) => new URL(c.url).pathname.startsWith('/support') && isStaff(targetPath)) || clientList.find(sameArea);
      if (existing) {
        let dest = target;
        if (new URL(existing.url).pathname.startsWith('/support') && targetPath.startsWith('/admin')) {
          const u = new URL(target);
          u.pathname = '/support' + u.pathname.slice('/admin'.length);
          dest = u.href;
        }
        await existing.focus();
        existing.postMessage({ type: 'open-url', url: dest });
        if ('navigate' in existing) {
          try { await existing.navigate(dest); } catch (e) { /* postMessage fallback above */ }
        }
        return;
      }
      await self.clients.openWindow(target);
    })()
  );
});
