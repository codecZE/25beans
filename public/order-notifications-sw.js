self.addEventListener('push', event => {
  let test = false;
  try {
    test = event.data?.json()?.kind === 'test';
  } catch {
    // Display a generic alert if the push came from an older deployment.
  }
  event.waitUntil(Promise.all([
    self.registration.showNotification(test ? '25 Beans · Test notification' : '25 Beans · New order', {
      body: test ? 'Order notifications are working on this device.' : 'Open the staff dashboard to review the order.',
      icon: '/images/app-icon-192.png'
    }),
    test ? Promise.resolve() : notifyDashboard('new-order')
  ]));
});

async function notifyDashboard(type) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) {
    if (new URL(client.url).pathname === '/staff') client.postMessage({ type });
  }
}

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(openOrders());
});

async function openOrders() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const staff = windows.find(client => new URL(client.url).pathname === '/staff');
  if (staff) {
    staff.postMessage({ type: 'open-orders' });
    await staff.focus();
  } else {
    await self.clients.openWindow('/staff');
  }
}
