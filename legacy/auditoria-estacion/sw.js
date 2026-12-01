self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
  const data = (() => {
    try {
      return event.data ? event.data.json() : {};
    } catch {
      return { body: event.data ? event.data.text() : '' };
    }
  })();

  const title = data.title || 'ARY-MANTENIMIENTOS ESTACIONES';
  const options = {
    body: data.body || 'Tienes pendientes',
    tag: data.tag || 'ary-mantenimientos-estaciones',
    renotify: true,
    requireInteraction: false,
    data: {
      url: data.url || '/pendientes',
      ...(data.data || {})
    }
  };

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);

      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
      });

      for (const client of windows) {
        client.postMessage({
          type: 'push-received',
          payload: data
        });
      }
    })()
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();

  const url = event.notification?.data?.url || '/pendientes';

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
      });

      for (const client of clientList) {
        const clientUrl = client.url || '';

        if (
          clientUrl.includes('/pendientes') ||
          clientUrl.includes('/detalle') ||
          clientUrl.includes('/aprobar')
        ) {
          try {
            await client.navigate(url);
          } catch {}

          await client.focus();

          client.postMessage({
            type: 'push-opened',
            payload: event.notification?.data || {}
          });

          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(url);
      }
    })()
  );
});

self.addEventListener('notificationclose', event => {
  const data = event.notification?.data || {};

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
      });

      for (const client of windows) {
        client.postMessage({
          type: 'push-closed',
          payload: data
        });
      }
    })()
  );
});