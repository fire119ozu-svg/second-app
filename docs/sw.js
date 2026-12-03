/*
 * オフライン用。アプリ本体のファイルだけを端末に保存します。
 * 入力データは扱いません。ファイルを更新したら VERSION と config.js の appVersion を上げてください。
 * 更新時はブラウザのHTTPキャッシュを使わず、必ず最新のファイルを取得します。
 */
'use strict';
const VERSION = 'v12';
const CACHE = 'shutsudo-app-' + VERSION;
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'config.js', 'xlsx-writer.js', 'import-parser.js', 'template-data.js',
  'vendor/jszip.min.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('shutsudo-app-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      if (e.request.mode === 'navigate') return caches.match('index.html').then(r => r || fetch(e.request));
      return fetch(e.request);
    })
  );
});
