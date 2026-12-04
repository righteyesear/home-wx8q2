// Service Worker for 外気温モニター PWA
// v20: Strict origin separation — never cache external live weather/alert APIs,
// normalize same-origin JSON cache keys to prevent infinite Cache Storage growth.

const CACHE_NAME = 'temp-monitor-v21';
const APP_SHELL_ASSETS = [
    './',
    './index.html',
    './report.html',
    './manifest.json',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './css/tokens.css?v=20261129a',
    './css/redesign.css?v=20261204a',
    './css/report.css?v=20261129a',
    './js/config.js?v=20261129a',
    './js/notifications.js?v=20261129a',
    './js/utils.js?v=20261129a',
    './js/forecast.js?v=20261129a',
    './js/precipitation.js?v=20261129a',
    './js/moon.js?v=20261129a',
    './js/ui.js?v=20261204a',
    './js/weather-api.js?v=20261204a',
    './js/comments.js?v=20261129a',
    './js/charts.js?v=20261129a',
    './js/init.js?v=20261129a',
    './js/redesign.js?v=20261129a',
    './js/report.js?v=20261129a'
];

self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache =>
            Promise.allSettled(APP_SHELL_ASSETS.map(url => cache.add(url)))
        )
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

    // Never cache external origins (Google Sheets, Open-Meteo, JMA alerts, Yahoo Proxy, Push Worker)
    // so stale weather or emergency warnings are never mistakenly served offline.
    if (url.origin !== self.location.origin) {
        return;
    }

    if (url.pathname.includes('/api/')) {
        return;
    }

    // Same-origin JSON data (ai_comment.json, moon_data.json, reports/*.json):
    // NetworkFirst with normalized cache key (strips ?Date.now() cache-busters to avoid storage leaks).
    if (url.pathname.endsWith('.json') && !url.pathname.endsWith('manifest.json')) {
        const normalizedKey = new Request(url.origin + url.pathname);
        event.respondWith(
            fetch(request)
                .then(response => {
                    if (response && response.ok && response.status === 200) {
                        const clone = response.clone();
                        caches.open(CACHE_NAME).then(cache => cache.put(normalizedKey, clone)).catch(() => {});
                    }
                    return response;
                })
                .catch(() => caches.match(normalizedKey))
        );
        return;
    }

    // Same-origin HTML/CSS/JS/icons: NetworkFirst with offline fallback
    event.respondWith(
        fetch(request)
            .then(response => {
                if (response && response.ok && response.status === 200) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(request, clone)).catch(() => {});
                }
                return response;
            })
            .catch(() => caches.match(request).then(hit => hit || (request.mode === 'navigate' ? caches.match('./index.html') : undefined)))
    );
});

// =====================================================
// PUSH NOTIFICATION HANDLERS
// =====================================================

self.addEventListener('push', event => {
    let data = {
        title: '外気温モニター',
        body: '新しい通知があります',
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        tag: 'temp-monitor'
    };

    if (event.data) {
        try {
            const parsed = event.data.json();
            data = { ...data, ...parsed };
        } catch (e) {
            data.body = event.data.text();
        }
    }

    const options = {
        body: data.body,
        icon: data.icon || './icons/icon-192.png',
        badge: data.badge || './icons/icon-192.png',
        tag: data.tag || 'temp-monitor',
        renotify: true,
        requireInteraction: data.requireInteraction || false,
        data: {
            url: data.data?.url || data.url || './'
        }
    };

    event.waitUntil(self.registration.showNotification(data.title, options));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    const targetUrl = event.notification.data?.url || './';

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
            for (const client of clientList) {
                if ('focus' in client) {
                    return client.focus();
                }
            }
            if (clients.openWindow) {
                return clients.openWindow(targetUrl);
            }
        })
    );
});
