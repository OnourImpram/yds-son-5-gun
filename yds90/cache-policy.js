// Only this public teaching bundle may enter the offline cache.
// Never extend this list to account endpoints, exports, or arbitrary JSON URLs.
export const PUBLIC_ASSETS = Object.freeze([
  './index.html', './app.js', './engine.js', './learning-psychology.js', './study-session.js', './styles.css',
  './icons.js', './api.js', './auth.js', './config.js', './vendor/supabase-auth.js',
  './offline.js', './cache-policy.js', './manifest.webmanifest',
  './app-icon.svg', './app-icon-192.png', './app-icon-512.png',
  './content/questions.json', './content/lessons.json',
  '../kaynak/assessment.json', '../kaynak/enrichment_v2.json', '../kaynak/vocabulary.json'
]);

export function publicCacheKey(request, workerURL) {
  if (request.method !== 'GET' || request.headers?.has('authorization') || request.headers?.has('range')) return null;
  const url = new URL(request.url), base = new URL('./', workerURL);
  if (url.origin !== base.origin || url.search || url.username || url.password) return null;
  const key = url.pathname === base.pathname ? new URL('./index.html',base).href : url.href;
  return PUBLIC_ASSETS.some(asset => new URL(asset,base).href === key) ? key : null;
}

export function cacheNamespace(workerURL) {
  return 'yds90-public:' + encodeURIComponent(new URL('./',workerURL).pathname) + ':';
}

export async function installPublicBundle(cache, workerURL, digests, fetcher = fetch, indexDocument) {
  // A CDN can temporarily serve files from different deployments. Verify the
  // entire bundle before writing any entry into this revision's cache.
  const responses = await Promise.all(PUBLIC_ASSETS.map(async asset => {
    const url = new URL(asset,workerURL).href;
    // The canonical document belongs to this build. Preview hosts may inject
    // their own script into HTML responses; those scripts are not app assets.
    const response = asset === './index.html' && typeof indexDocument === 'string'
      ? new Response(indexDocument,{headers:{'Content-Type':'text/html; charset=utf-8'}})
      : await fetcher(new Request(url,{cache:'reload',credentials:'omit'}));
    if (!response.ok || response.type === 'opaque') throw new Error('Public asset unavailable: '+asset);
    const bytes = await response.clone().arrayBuffer();
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if (digest !== digests[asset]) throw new Error('Public asset revision mismatch: '+asset);
    return [url,response];
  }));
  for (const [url,response] of responses) await cache.put(url,response);
}
