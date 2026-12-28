export const dynamic = 'force-dynamic';

/**
 * GET /sw.js — Service Worker پویا متصل به شناسه کامیت/دیپلوی
 *
 * با هر پوش به گیتهاب و دیپلوی جدید، مقدار VERSION خودکار عوض می‌شود؛
 * مرورگر کاربران بلافاصله تغییر فایل /sw.js را تشخیص می‌دهد، نسخه جدید
 * را فعال می‌کند و تمام کش‌های نسخه قبلی را پاک می‌سازد (بدون دست‌زدن به
 * نشست ورود و سبد خرید).
 */
function resolveSwVersion(): string {
  const rawCommit = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || '').slice(0, 8);
  const rawDeploy = (process.env.VERCEL_DEPLOYMENT_ID || '').replace(/^dpl_/, '').slice(0, 10);
  const raw =
    process.env.NEXT_PUBLIC_APP_BUILD_ID ||
    [rawCommit, rawDeploy].filter(Boolean).join('-') ||
    'pars-v11';
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, '') || 'pars-v11';
  return `pars-pwa-${safe}`;
}

export async function GET() {
  const version = resolveSwVersion();

  const source = `/*
 * پارس — Service Worker (تولید خودکار نسخه برای پاک‌سازی کش بعد از هر دیپلوی)
 *
 * استراتژی‌ها:
 * - استاتیک برند (/icons/، /images/) → Cache-First
 * - chunks بیلد (_next/static/) → Network-First (آفلاین از کش)
 * - ناوبری‌ها (HTML) → همیشه شبکه (بدون کش میان حساب‌های کاربری)
 * - /api/ → هرگز کش نمی‌شود
 * - Push: نمایش اعلان فارسی RTL
 */
const VERSION = ${JSON.stringify(version)};
const OFFLINE_URL = '/offline.html';

const IMMUTABLE = /^\\/(icons|images)\\//;
const BUILD = /^\\/_next\\/static\\//;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      await cache.add(OFFLINE_URL);
      self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n !== VERSION).map((n) => caches.delete(n))
      );
      await self.clients.claim();
    })()
  );
});

// امکان پاک‌سازی دستی/خودکار همه کش‌ها از کلاینت (بدون دست‌زدن به نشست و سبد خرید)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CLEAR_ALL_CACHES') {
    event.waitUntil(
      (async () => {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
        const cache = await caches.open(VERSION);
        await cache.add(OFFLINE_URL);
      })()
    );
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (IMMUTABLE.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          const clone = response.clone();
          const cache = await caches.open(VERSION);
          cache.put(request, clone);
        }
        return response;
      })()
    );
    return;
  }

  if (BUILD.test(url.pathname)) {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) {
            const cache = await caches.open(VERSION);
            cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cached = await caches.match(request);
          if (cached) return cached;
          throw new Error('آفلاین');
        }
      })()
    );
    return;
  }

  // HTML may contain private partner prices; never cache it across accounts.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          return response;
        } catch {
          const offline = await caches.match(OFFLINE_URL);
          return offline ?? new Response('آفلاین', { status: 503 });
        }
      })()
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = { title: 'فروشگاه پارس', body: 'اعلان جدید', url: '/' };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    if (event.data) payload.body = event.data.text();
  }

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(payload.title, {
        body: payload.body,
        dir: 'rtl',
        lang: 'fa',
        icon: '/icons/icon-192.png',
        badge: '/icons/maskable-192.png',
        tag: payload.tag ?? 'pars-notification',
        renotify: true,
        silent: false,
        vibrate: [180, 90, 180],
        data: { url: payload.url ?? '/' },
      });
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        client.postMessage({ type: 'pars:push-received', payload });
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url ?? '/';

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus();
          if (client.navigate && target !== '/') {
            try {
              await client.navigate(target);
            } catch {
              /* ناوبری در همان مسیر فعلی کافی است */
            }
          }
          return;
        }
      }
      await self.clients.openWindow(target);
    })()
  );
});
`;

  return new Response(source, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
      'Service-Worker-Allowed': '/',
    },
  });
}
