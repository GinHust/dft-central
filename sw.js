const VERSION = '26.67';
importScripts('./notify-worker.js?v=' + VERSION);
const CACHE = 'dft-central-v' + VERSION;
const VIEWER = './qe-viewer.html?v=' + VERSION + '&embed=1';
const FILES = ['./', './index.html', VIEWER, './styles.css?v=' + VERSION,
  './heritage.css?v=' + VERSION,
  './hosts.js?v=' + VERSION, './telemetry.js?v=' + VERSION, './device-sync.js?v=' + VERSION,
  './browser-access.js?v=' + VERSION, './notice-data.js?v=' + VERSION, './app.js?v=' + VERSION, './updates.js?v=' + VERSION, './management-access.js?v=' + VERSION, './device-notices.js?v=' + VERSION, './notify-worker.js?v=' + VERSION,
  './manifest.webmanifest?v=' + VERSION, './icon.svg?v=' + VERSION, './icon-192.png?v=' + VERSION, './icon-512.png?v=' + VERSION, './icon-180.png?v=' + VERSION, './lotus.svg?v=' + VERSION, './banner.webp', './waves.webp', './pc.webp', './truong.webp'];
// Install fails atomically if any release file is unavailable.
self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE).then(cache => cache.addAll(FILES.map(file => new Request(file, {cache: 'reload'})))).then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('dft-central-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      !url.href.startsWith(self.registration.scope) || url.pathname.includes('/api/')) return;
  const relative = './' + url.href.slice(self.registration.scope.length);
  if (event.request.mode !== 'navigate' && !FILES.includes(relative)) return;
  // One matching cached release for HTML, CSS and JS, even while deploying.
  event.respondWith(caches.open(CACHE).then(async cache => {
    // Iframe navigations must resolve to the viewer, not the central shell.
    const viewerNavigation = url.pathname === new URL('./qe-viewer.html', self.registration.scope).pathname;
    const cached = await cache.match(viewerNavigation ? VIEWER : event.request.mode === 'navigate' ? './index.html' : event.request);
    return cached || fetch(event.request);
  }));
});
