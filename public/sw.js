/* Service worker for Pause Web Push Family Alerts */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      title: 'Pause Family Alert',
      body: event.data
        ? event.data.text()
        : 'Aapke parivaar ke sadasya ke phone par ek sandigdh call aayi. Turant call kijiye.',
    };
  }

  const fallbackName = payload.displayName || 'aapke parivaar ke sadasya';
  const title = payload.title || 'Pause Family Alert';
  const body =
    payload.body ||
    payload.message ||
    `${fallbackName} ke phone par ek sandigdh call aayi. Turant unhe call kijiye.`;
  const targetUrl = payload.url || '/family';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/favicon.ico',
      badge: '/favicon.ico',
      tag: payload.tag || `pause-alert-${payload.code || 'family'}`,
      renotify: true,
      data: { url: targetUrl, code: payload.code || '' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || '/family';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes('/family') && 'focus' in client) {
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
