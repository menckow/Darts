/**
 * Darts Master Service Worker (Offline-PWA Support)
 * Strategie: Network-First mit automatischem Cache-Update & Offline-Fallback.
 * Damit sind neue Deployments auf Vercel sofort aktiv und die App funktioniert im Dartkeller auch ohne WLAN.
 */

const CACHE_NAME = 'darts-master-v14';

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/css/01-base.css',
  '/css/02-layout.css',
  '/css/03-input.css',
  '/css/04-modals.css',
  '/css/05-modes-cricket.css',
  '/css/06-profiles-stats.css',
  '/css/07-print.css',
  '/css/08-scolia.css',
  '/css/09-new-modes.css',
  '/css/10-live-room.css',
  '/css/11-board-zoom-menu.css',
  '/css/12-voice.css',
  '/css/13-mobile-layout.css',
  '/css/14-redesign-game.css',
  '/css/15-redesign-dialogs.css',
  '/css/16-redesign-responsive.css',
  '/css/17-redesign2-game.css',
  '/css/18-redesign2-dialogs.css',
  '/css/19-redesign2-mobile.css',
  '/assets/icon.svg',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
  '/assets/apple-touch-icon.png',
  '/assets/fonts/inter-400.woff',
  '/assets/fonts/inter-500.woff',
  '/assets/fonts/inter-600.woff',
  '/assets/fonts/inter-700.woff',
  '/assets/fonts/inter-display-700.woff',
  '/js/vendor/peerjs.min.js',
  '/js/net/qr-svg.js',
  '/js/net/room-sync.js',
  '/js/net/turn-config.js',
  '/js/util/html.js',
  '/js/util/validate.js',
  '/js/engine/darts-math.js',
  '/js/engine/game-state.js',
  '/js/engine/cricket-engine.js',
  '/js/engine/training-engines.js',
  '/js/engine/checkout-scoring-engines.js',
  '/js/engine/party-benchmark-engines.js',
  '/js/storage/db.js',
  '/js/storage/exporter.js',
  '/js/audio/caller.js',
  '/js/audio/voice-scorer.js',
  '/js/ui/dartboard.js',
  '/js/ui/heatmap.js',
  '/js/ui/profile-manager.js',
  '/js/ui/scolia-dashboard.js',
  '/js/ui/stats-dashboard.js',
  '/js/ui/setup-enhancer.js',
  '/js/ui/app/dart-input.js',
  '/js/ui/app/dialogs.js',
  '/js/ui/app/install-mixins.js',
  '/js/ui/app/keyboard.js',
  '/js/ui/app/live-room.js',
  '/js/ui/app/live-widgets.js',
  '/js/ui/app/mode-banners.js',
  '/js/ui/app/pwa-theme.js',
  '/js/ui/app/scoreboard-render.js',
  '/js/ui/app/setup.js',
  '/js/ui/app/voice.js',
  '/js/ui/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // API-Antworten (z. B. kurzlebige TURN-Zugangsdaten) nie cachen
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const cloned = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
        }
        return networkResponse;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return Response.error();
      })
  );
});
