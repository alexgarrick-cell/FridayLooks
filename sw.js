/* Friday Looks service worker: lets the app open from the home screen like a native
   app, start fast, and show the last loaded screens with no connection.

   - The app's own files: network first, so every visit gets the latest version, with
     the saved copy as a fallback when offline.
   - Fonts and the cut-out tool (MediaPipe runtime and model, see js/cutout.js): saved
     on first use and served from the device after that.
   - Everything else, including Supabase (accounts, data, photos) and the weather, goes
     straight to the network and is never stored here. */
const VERSION = 'fl-2026-12-19';
const SHELL = 'fl-shell-' + VERSION, ASSETS = 'fl-assets-v1';
const PRECACHE = ['app.html', 'app.js', 'js/config.js', 'js/cloud.js', 'js/cutout.js', 'js/vendor/supabase-2.120.1.js',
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
