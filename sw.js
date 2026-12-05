/* =========================================================
    Service Worker — CheckIn Águila
    ARRANQUE: solo precaché + Cache First simple.
   ========================================================= */

// Módulos compartidos. No usan window ni document.
importScripts('./js/db-helper.js', './js/sync-core.js', './js/sw-sync.js');

const CACHE_VERSION = 'v1';
const CACHE_SHELL = `shell-${CACHE_VERSION}`;

// Rutas relativas para que funcionen dentro del subdirectorio de GitHub Pages
const ARCHIVOS_SHELL = [
    './',
    './index.html',
    './manifest.json',
    './css/app.css',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-512-maskable.png',
    './js/db-helper.js',
    './js/catalogos.js',
    './js/sync-core.js',
    './js/sync-client.js',
    './js/sw-sync.js',
    './js/geo-helper.js',
    './js/camera-helper.js',
    './js/negocio/geocerca.js',
    './js/negocio/rondin.js',
    './js/vistas/vista-rondin.js',
    './js/vistas/vista-tablero.js',
    './js/app.js',
    './api/rutas.json',
    './api/puntos.json',
    './api/inspectores.json'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_SHELL)
        .then((cache) => cache.addAll(ARCHIVOS_SHELL))
        .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
        .then((nombres) => Promise.all(
            nombres
            .filter((nombre) => nombre !== CACHE_SHELL)
            .map((nombre) => caches.delete(nombre))
        ))
        .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    // POST y otros dominios van directo a la red
    if (event.request.method !== 'GET') return;
    if (new URL(event.request.url).origin !== self.location.origin) return;

    event.respondWith(
        caches.match(event.request, { ignoreSearch: true })
        .then((respuestaCache) => respuestaCache || fetch(event.request))
        .catch(() => {
            if (event.request.mode === 'navigate') return caches.match('./index.html');
            return Response.error();
        })
    );
});
