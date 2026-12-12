/*!
 * sw.js —— 六爻排盘离线缓存（PWA 安装支持）。
 * 策略：导航请求优先网络，离线时回退缓存副本。
 * 部署：需通过 http(s) 访问（如 scripts/serve_web.py），浏览器安装应用后可离线使用。
 */
'use strict';
const CACHE = 'liuyao-paipan-v52';
const APP_URL = './%E5%85%AD%E7%88%BB%E6%8E%92%E7%9B%98.html';

self.addEventListener('install', function (e) {
  e.waitUntil(
    // 新页面未缓存成功时保留上一版离线入口，字体下载失败不影响单文件运行。
    caches.open(CACHE).then(async function (c) {
      await c.add(APP_URL);
      try { await c.add('./fonts/NotoSerifSC-Regular.woff'); } catch (_) {}
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.startsWith('liuyao-paipan-') && k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  if (req.mode === 'navigate') {
    var online = fetch(req);
    e.waitUntil(online.then(function (response) {
      if (!response.ok) return;
      var copy = response.clone();
      return caches.open(CACHE).then(function (c) { return c.put(req, copy); });
    }).catch(function () {}));
    e.respondWith(online.catch(async function () {
      var cache = await caches.open(CACHE);
      return await cache.match(req) || cache.match(APP_URL);
    }));
    return;
  }
  e.respondWith(caches.match(req).then(function (cached) { return cached || fetch(req); }));
});
