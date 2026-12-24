/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

self.skipWaiting();
clientsClaim();

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(self.registration.scope);
      }
      return undefined;
    })
  );
});

// Future opt-in Web Push extension point (VAPID)
self.addEventListener('push', (event) => {
  const data = event.data?.json() as { title?: string; body?: string; tag?: string } | undefined;
  const title = data?.title ?? 'Şimdi';
  const body = data?.body ?? 'Bekleyen bir hatırlatıcın var.';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: data?.tag ?? 'simdi-push',
      icon: new URL('icons/icon.png', self.registration.scope).href,
    })
  );
});
