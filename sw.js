/* 4分化训练打卡表 - 离线缓存 Service Worker */
const CACHE_NAME = 'gym4split-pwa-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll(CORE_ASSETS);
    }).then(function() {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(k) { return k !== CACHE_NAME; }).map(function(k) {
          return caches.delete(k);
        })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 媒体资源采用缓存优先，命中秒开，未命中拉取后写入缓存
  if (url.pathname.indexOf('/media/') !== -1) {
    event.respondWith(
      caches.open(CACHE_NAME).then(function(cache) {
        return cache.match(req).then(function(hit) {
          if (hit) return hit;
          return fetch(req).then(function(resp) {
            if (resp && resp.ok) cache.put(req, resp.clone());
            return resp;
          });
        });
      })
    );
    return;
  }

  // 页面与核心资源采用网络优先，离线或弱网时回退缓存
  event.respondWith(
    fetch(req).then(function(resp) {
      if (resp && resp.ok) {
        const clone = resp.clone();
        caches.open(CACHE_NAME).then(function(cache) {
          cache.put(req, clone);
        });
      }
      return resp;
    }).catch(function() {
      return caches.match(req).then(function(hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return new Response('离线状态，资源暂未缓存', { status: 503 });
      });
    })
  );
});

let precaching = false;

function broadcast(msg) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list) {
    list.forEach(function(client) {
      try { client.postMessage(msg); } catch (e) {}
    });
  });
}

self.addEventListener('message', function(event) {
  const data = event.data;
  if (!data || data.type !== 'PRECACHE_MEDIA' || !Array.isArray(data.urls)) return;
  if (precaching) return;
  precaching = true;
  const urls = data.urls;
  const total = urls.length;
  let done = 0;
  let cursor = 0;

  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      function nextWorker() {
        if (cursor >= total) return Promise.resolve();
        const url = urls[cursor++];
        return cache.match(url).then(function(hit) {
          if (hit) return true;
          return fetch(url).then(function(resp) {
            if (resp && resp.ok) return cache.put(url, resp);
            return false;
          }).catch(function() { return false; });
        }).then(function() {
          done++;
          if (done % 15 === 0 || done === total) {
            broadcast({ type: 'PRECACHE_PROGRESS', done: done, total: total });
          }
          return nextWorker();
        });
      }
      const workers = [];
      for (let i = 0; i < 3; i++) workers.push(nextWorker());
      return Promise.all(workers).then(function() {
        return broadcast({ type: 'PRECACHE_DONE', total: total });
      });
    }).then(function() {
      precaching = false;
    }).catch(function() {
      precaching = false;
    })
  );
});
