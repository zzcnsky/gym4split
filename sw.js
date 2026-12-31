/* 4分化训练打卡表 - 离线缓存 Service Worker（含 iOS Safari Range 206 视频切片支持） */
const CACHE_NAME = 'gym4split-pwa-v5';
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

function buildRangeResponse(fullResp, rangeHeader) {
  return fullResp.arrayBuffer().then(function(buf) {
    const total = buf.byteLength;
    const m = /^bytes=(\d*)-(\d*)$/i.exec((rangeHeader || '').trim());
    if (!m) {
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(total),
          'Accept-Ranges': 'bytes'
        }
      });
    }
    let start = m[1] === '' ? null : parseInt(m[1], 10);
    let end = m[2] === '' ? null : parseInt(m[2], 10);
    if (start === null && end !== null) {
      start = Math.max(0, total - end);
      end = total - 1;
    } else {
      if (start === null || isNaN(start)) start = 0;
      if (end === null || isNaN(end) || end >= total) end = total - 1;
    }
    if (start >= total || start > end) {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': 'bytes */' + total }
      });
    }
    const sliced = buf.slice(start, end + 1);
    return new Response(sliced, {
      status: 206,
      statusText: 'Partial Content',
      headers: {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
        'Content-Length': String(sliced.byteLength)
      }
    });
  });
}

self.addEventListener('fetch', function(event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 动作视频：若已缓存完整 200 则按 Range 精准切出 206 返回；未缓存则透传网络避免 206 写入失败
  if (url.pathname.indexOf('/media/v/') !== -1 && url.pathname.endsWith('.mp4')) {
    const cacheKey = new Request(url.origin + url.pathname);
    const rangeHeader = req.headers.get('Range');
    event.respondWith(
      caches.open(CACHE_NAME).then(function(cache) {
        return cache.match(cacheKey).then(function(hit) {
          if (hit) {
            if (rangeHeader) return buildRangeResponse(hit, rangeHeader);
            return hit;
          }
          return fetch(req).then(function(resp) {
            if (resp && resp.status === 200 && !rangeHeader) {
              cache.put(cacheKey, resp.clone());
            }
            return resp;
          });
        });
      })
    );
    return;
  }

  // 静图与动漫平替图：缓存优先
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

  // 页面与核心壳：网络优先，离线回退缓存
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

let precachingStatic = false;
let precachingVideos = false;

function broadcast(msg) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list) {
    list.forEach(function(client) {
      try { client.postMessage(msg); } catch (e) {}
    });
  });
}

function toCanonicalUrl(relUrl) {
  return new URL(relUrl, self.registration.scope).href;
}

function countCachedVideos(cache, urls) {
  return Promise.all(urls.map(function(u) {
    return cache.match(new Request(toCanonicalUrl(u))).then(Boolean);
  })).then(function(hits) {
    let n = 0;
    for (let i = 0; i < hits.length; i++) if (hits[i]) n++;
    return n;
  });
}

self.addEventListener('message', function(event) {
  const data = event.data;
  if (!data || !data.type) return;

  if (data.type === 'PRECACHE_MEDIA' && Array.isArray(data.urls)) {
    if (precachingStatic) return;
    precachingStatic = true;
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
            if (done % 20 === 0 || done === total) {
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
        precachingStatic = false;
      }).catch(function() {
        precachingStatic = false;
      })
    );
    return;
  }

  if (data.type === 'QUERY_VIDEO_CACHE' && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(CACHE_NAME).then(function(cache) {
        return countCachedVideos(cache, data.urls).then(function(cnt) {
          return broadcast({ type: 'VIDEO_CACHE_STATUS', cached: cnt, total: data.urls.length, busy: precachingVideos });
        });
      })
    );
    return;
  }

  if (data.type === 'CACHE_SINGLE_VIDEO' && typeof data.url === 'string') {
    const absUrl = toCanonicalUrl(data.url);
    const cacheKey = new Request(absUrl);
    event.waitUntil(
      caches.open(CACHE_NAME).then(function(cache) {
        return cache.match(cacheKey).then(function(hit) {
          if (hit) return;
          return fetch(absUrl, { cache: 'default' }).then(function(resp) {
            if (resp && resp.status === 200) return cache.put(cacheKey, resp);
          }).catch(function() {});
        });
      })
    );
    return;
  }

  if (data.type === 'PRECACHE_VIDEOS' && Array.isArray(data.urls)) {
    if (precachingVideos) return;
    precachingVideos = true;
    const urls = data.urls;
    const total = urls.length;
    let cursor = 0;
    let cachedCount = 0;
    event.waitUntil(
      caches.open(CACHE_NAME).then(function(cache) {
        return countCachedVideos(cache, urls).then(function(initial) {
          cachedCount = initial;
          broadcast({ type: 'VIDEO_CACHE_PROGRESS', cached: cachedCount, total: total });
          function nextWorker() {
            if (cursor >= total) return Promise.resolve();
            const absUrl = toCanonicalUrl(urls[cursor++]);
            const cacheKey = new Request(absUrl);
            return cache.match(cacheKey).then(function(hit) {
              if (hit) return false;
              return fetch(absUrl, { cache: 'default' }).then(function(resp) {
                if (resp && resp.status === 200) {
                  return cache.put(cacheKey, resp).then(function() { return true; });
                }
                return false;
              }).catch(function() { return false; });
            }).then(function(added) {
              if (added) {
                cachedCount++;
                broadcast({ type: 'VIDEO_CACHE_PROGRESS', cached: cachedCount, total: total });
              }
              return nextWorker();
            });
          }
          const workers = [];
          for (let i = 0; i < 2; i++) workers.push(nextWorker());
          return Promise.all(workers).then(function() {
            return countCachedVideos(cache, urls).then(function(finalCnt) {
              precachingVideos = false;
              return broadcast({ type: 'VIDEO_CACHE_DONE', cached: finalCnt, total: total });
            });
          });
        });
      }).catch(function() {
        precachingVideos = false;
      })
    );
  }
});
