/* QuakeNow service worker — Web Push delivery + notification click handling.
 * Plain JS, no build step. Registered client-side from src/services/pushService.ts.
 * Server payload contract: { title, body, tag, requireInteraction?, data: { id, magnitude, place, priority } }
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Earthquake Alert',
    body: 'A new earthquake was detected.',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    } catch (parseError) {
      // Not JSON (or malformed): fall back to raw text as the body.
      console.warn('[sw] push payload was not JSON, using raw text', parseError);
      payload.body = event.data.text();
    }
  }

  const data = payload.data && typeof payload.data === 'object' ? payload.data : {};

  const options = {
    body: typeof payload.body === 'string' ? payload.body : '',
    tag: typeof payload.tag === 'string' ? payload.tag : 'quakenow-alert',
    requireInteraction: Boolean(payload.requireInteraction),
    data: { ...data },
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
  };

  event.waitUntil(
    self.registration.showNotification(
      typeof payload.title === 'string' ? payload.title : 'Earthquake Alert',
      options
    )
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  // Only honor an explicit URL from the payload; there is no per-quake detail
  // route in this app (details render as a modal on '/'), so default home.
  const targetUrl =
    typeof data.url === 'string' && data.url.length > 0 ? data.url : '/';

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client) {
            try {
              await client.navigate(targetUrl);
            } catch (navError) {
              console.warn('[sw] navigation failed, focusing client instead', navError);
            }
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});