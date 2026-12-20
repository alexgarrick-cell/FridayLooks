/* Friday Looks service worker: lets the app open from the home screen like a native
   app, start fast, and show the last loaded screens with no connection.

   - The app's own files: network first, so every visit gets the latest version, with
     the saved copy as a fallback when offline.
   - Fonts and the cut-out tool (MediaPipe runtime and model, see js/cutout.js): saved
     on first use and served from the device after that.
   - Everything else, including Supabase (accounts, data, photos) and the weather, goes
     straight to the network and is never stored here. */
const VERSION = 'fl-2027-01-04';
const SHELL = 'fl-shell-' + VERSION, ASSETS = 'fl-assets-v1';
const PRECACHE = ['app.html', 'app.js', 'css/fl.css', 'js/feel.js', 'js/splash.js', 'js/config.js', 'js/cloud.js', 'js/cutout.js', 'js/mode-note.js', 'js/vendor/supabase-2.120.1.js', 'data/brands.txt', 'data/brand-sites.txt',
  'manifest.webmanifest', 'favicon.svg', 'favicon-32.png', 'icon-192.png', 'apple-touch-icon-180.png'];
const LONG_LIVED = [/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, /^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\//, /^https:\/\/storage\.googleapis\.com\/mediapipe-models\//];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('fl-shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (LONG_LIVED.some(r => r.test(req.url))) { e.respondWith(cacheFirst(req)); return; }
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/video/')) return; // big, range-requested media: let the browser stream it
  e.respondWith(networkFirst(req));
});

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') (await caches.open(ASSETS)).put(req, res.clone()).catch(() => {});
  return res;
}
async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache.match(req, {ignoreSearch: req.mode === 'navigate'});
    if (hit) return hit;
    if (req.mode === 'navigate') { const app = await cache.match('app.html'); if (app) return app; }
    throw err;
  }
}

/* Morning reminder (Web Push from the `pro` Edge Function): {title, body, url, tag} */
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (err) { m = {body: e.data && e.data.text()}; }
  e.waitUntil(self.registration.showNotification(m.title || 'Friday Looks', {
    body: m.body || 'Time for today\u2019s fit check.', tag: m.tag || 'fl-morning', renotify: true,
    icon: 'icon-192.png', badge: 'favicon-32.png', data: {url: m.url || 'app.html'}
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || 'app.html', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    if (open) { open.navigate(url).catch(() => {}); return open.focus(); }
    return self.clients.openWindow(url);
  }));
});
