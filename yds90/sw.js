import { PUBLIC_ASSETS, publicCacheKey, cacheNamespace, installPublicBundle } from './cache-policy.js';
import { ASSET_REVISION, ASSET_DIGESTS, INDEX_DOCUMENT } from './offline-manifest.js';

const prefix = cacheNamespace(self.location.href);
const cacheName = prefix + ASSET_REVISION;
const install = cache => installPublicBundle(cache,self.location.href,ASSET_DIGESTS,fetch,INDEX_DOCUMENT);

self.addEventListener('install',event => {
  event.waitUntil((async () => {
    try { await install(await caches.open(cacheName)); }
    catch(error) {
      for (const client of await self.clients.matchAll({includeUncontrolled:true})) {
        client.postMessage({type:'YDS_OFFLINE_FAILED',detail:String(error?.message || 'Installation failed')});
      }
      throw error;
    }
  })());
  // Updates wait while an old page is studying. Activation is user-initiated.
});

self.addEventListener('activate',event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    await self.clients.claim();
    for (const client of await self.clients.matchAll()) client.postMessage({type:'YDS_OFFLINE_READY',revision:ASSET_REVISION});
  })());
});

self.addEventListener('message',event => {
  if (event.data?.type === 'YDS_ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'YDS_OFFLINE_STATUS') {
    event.waitUntil((async () => {
      const cache = await caches.open(cacheName);
      const urls = PUBLIC_ASSETS.map(asset => new URL(asset,self.location.href).href);
      let ready = (await Promise.all(urls.map(url => cache.match(url)))).every(Boolean);
      if (!ready) {
        try { await install(cache); ready = true; }
        catch { /* A browser may have evicted the bundle while offline. */ }
      }
      event.ports?.[0]?.postMessage({ready,revision:ASSET_REVISION});
    })());
  }
});

self.addEventListener('fetch',event => {
  const key = publicCacheKey(event.request,self.location.href);
  if (!key) return; // Includes all Auth/RPC requests, exports and recovery files.
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const response = await cache.match(key);
    if (response) return response;
    try {
      await install(cache);
      return await cache.match(key) || fetch(event.request);
    } catch(error) {
      // Keep a readable recovery link available if the browser evicted the
      // old cache and the server has already moved to a different release.
      if (event.request.mode === 'navigate') return new Response(INDEX_DOCUMENT,
        {headers:{'Content-Type':'text/html; charset=utf-8'}});
      throw error;
    }
  })());
});
