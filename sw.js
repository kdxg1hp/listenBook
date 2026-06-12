/**
 * Service Worker - 离线优先缓存
 * 策略：缓存优先，网络更新（Stale-While-Revalidate）
 */

const CACHE_NAME = 'listenbook-v2';

// 需要缓存的资源
const PRECACHE_URLS = [
  '/',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/tts.js',
  'js/player.js',
  'js/parser.js',
  'js/storage.js',
  'js/pwa.js',
  'manifest.json',
  'icons/icon-192.svg',
  'icons/icon-512.svg'
];

// 安装阶段 - 预缓存资源
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Opened cache', CACHE_NAME);
        return cache.addAll(PRECACHE_URLS);
      })
      .then(() => self.skipWaiting())
  );
});

// 激活阶段 - 清理旧缓存
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            console.log('Deleting old cache:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 获取资源 - 缓存优先，网络更新
self.addEventListener('fetch', (event) => {
  // 仅缓存 GET 请求
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      // 返回缓存的响应（即使过期的也比没有好）
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return networkResponse;
      }).catch(() => {
        // 网络失败，返回缓存（即使没有更新）
        return cachedResponse;
      });

      // 返回缓存的版本（优先），或等待网络
      return cachedResponse || fetchPromise;
    })
  );
});