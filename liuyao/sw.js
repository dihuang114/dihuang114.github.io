/*!
 * sw.js —— 六爻排盘离线缓存（PWA 安装支持）。
 * 策略：导航请求优先网络，离线时回退缓存副本。
 * 部署：需通过 http(s) 访问（如 scripts/serve_web.py），浏览器安装应用后可离线使用。
 */
'use strict';
const CACHE = 'dihuang-liuyao-v47';
const APP_URL = './';

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll([APP_URL, './fonts/NotoSerifSC-Regular.woff']); })
      .then(function () { return self.skipWaiting(); })
      .catch(function () { /* 单文件缓存失败不阻塞 */ })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.startsWith('dihuang-liuyao-') && k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (response) {
        if (response.ok) {
          var copy = response.clone();
          e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(req, copy); }));
        }
        return response;
      }).catch(function () { return caches.match(req).then(function (m) { return m || caches.match(APP_URL); }); })
    );
    return;
  }
  e.respondWith(caches.match(req).then(function (cached) { return cached || fetch(req); }));
});
