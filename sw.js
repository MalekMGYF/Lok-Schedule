// ════════════════════════════════════════════
//  Lok Schedule — Service Worker v2.0
//  by Malek Qotb
// ════════════════════════════════════════════
const CACHE = 'lok-schedule-v2';
const STATIC = [
  '/',
  '/index.html',
  '/manifest.json',
  'https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Sans:ital,wght@0,300;0,400;0,500;0,600;1,400&family=JetBrains+Mono:wght@400;500&family=Noto+Naskh+Arabic:wght@400;500;600;700&display=swap'
];

// ── INSTALL ──────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(STATIC).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

// ── ACTIVATE ─────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// ── FETCH ─────────────────────────────────────
self.addEventListener('fetch', event => {
  const url = event.request.url;

  // Prayer API — network first
  if (url.includes('aladhan.com') || url.includes('api.anthropic.com')) {
    event.respondWith(
      fetch(event.request).catch(() => {
        return new Response(JSON.stringify({ error: 'offline' }), {
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // Google Fonts — cache first
  if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(resp => {
          const clone = resp.clone();
          caches.open(CACHE).then(c => c.put(event.request, clone));
          return resp;
        });
      })
    );
    return;
  }

  // App shell — cache first with network fallback
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(resp => {
        if (resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE).then(c => c.put(event.request, clone));
        }
        return resp;
      }).catch(() => caches.match('/index.html'));
    })
  );
});

// ── PUSH NOTIFICATIONS ────────────────────────
self.addEventListener('push', event => {
  const data = event.data?.json() || {};
  const title = data.title || 'Lok Schedule';
  const options = {
    body: data.body || 'You have a reminder',
    icon: data.icon || '/icon-192.png',
    badge: '/icon-72.png',
    vibrate: data.vibrate || [300, 100, 300],
    tag: data.tag || 'lok-reminder',
    renotify: true,
    requireInteraction: data.requireInteraction || false,
    silent: false,
    data: { url: data.url || '/', type: data.type || 'general' },
    actions: [
      { action: 'open', title: '📖 Open App', icon: '/icon-72.png' },
      { action: data.snoozeAction ? 'snooze' : 'dismiss', title: data.snoozeAction ? '⏰ Snooze 5min' : '✕ Dismiss' }
    ]
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// ── NOTIFICATION CLICK ────────────────────────
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  
  if (event.action === 'snooze') {
    // Schedule re-notification after 5 minutes
    setTimeout(() => {
      self.registration.showNotification(event.notification.title, {
        body: '⏰ Snoozed: ' + event.notification.body,
        icon: '/icon-192.png',
        tag: 'lok-snoozed'
      });
    }, 5 * 60 * 1000);
    return;
  }

  if (event.action === 'dismiss') return;

  const url = data.url || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(clientList => {
        // Focus existing window if open
        for (const client of clientList) {
          if (client.url.includes(self.location.origin)) {
            client.focus();
            client.postMessage({ type: 'navigate', page: data.type || 'dashboard' });
            return;
          }
        }
        // Otherwise open new window
        return clients.openWindow(url);
      })
  );
});

// ── BACKGROUND SYNC ───────────────────────────
self.addEventListener('sync', event => {
  if (event.tag === 'prayer-check') {
    event.waitUntil(checkPrayerReminders());
  }
  if (event.tag === 'task-sync') {
    event.waitUntil(syncTasks());
  }
});

async function checkPrayerReminders() {
  // This would check if prayers are overdue and send reminder
  const clients_list = await clients.matchAll();
  clients_list.forEach(client => {
    client.postMessage({ type: 'prayer-check' });
  });
}

async function syncTasks() {
  // Background task sync placeholder
  console.log('[SW] Task sync triggered');
}

// ── PERIODIC BACKGROUND SYNC ──────────────────
self.addEventListener('periodicsync', event => {
  if (event.tag === 'morning-plan') {
    event.waitUntil(sendMorningPlan());
  }
});

async function sendMorningPlan() {
  const now = new Date();
  if (now.getHours() === 9) {
    await self.registration.showNotification('📋 Good Morning!', {
      body: 'Your Lok Schedule daily plan is ready. Let\'s have a productive day!',
      icon: '/icon-192.png',
      tag: 'morning-plan',
      vibrate: [300, 100, 300, 100, 300]
    });
  }
}

// ── MESSAGE HANDLER ───────────────────────────
self.addEventListener('message', event => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'schedule-notification') {
    const delay = data.delay || 0;
    setTimeout(() => {
      self.registration.showNotification(data.title, {
        body: data.body,
        icon: '/icon-192.png',
        vibrate: [300, 100, 300],
        tag: data.tag || 'scheduled',
        requireInteraction: data.requireInteraction || false,
        actions: [
          { action: 'open', title: 'Open' },
          { action: 'snooze', title: '⏰ 5min' }
        ]
      });
    }, delay);
  }

  if (data.type === 'skip-waiting') {
    self.skipWaiting();
  }
});
