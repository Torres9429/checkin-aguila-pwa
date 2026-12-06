/* =========================================================
    Service Worker — CheckIn Águila
    Estrategias:
    1. Shell (HTML, CSS, JS, íconos) → Cache First. Se renueva al subir CACHE_VERSION.
    2. Catálogos (./api/rutas, puntos, inspectores) → Cache First con TTL de 24 h.
    3. Tablero de tickets (./api/tickets.json) → Network First, caché dinámica FIFO de 30.
    4. POST y otros dominios → no se interceptan.
   ========================================================= */

// Módulos compartidos. No usan window ni document.
importScripts('./js/db-helper.js', './js/sync-core.js', './js/sw-sync.js');

const CACHE_VERSION = 'v2';
const CACHE_SHELL = `shell-${CACHE_VERSION}`;
const CACHE_CATALOGOS = `catalogos-${CACHE_VERSION}`;
const CACHE_DINAMICA = `dinamica-${CACHE_VERSION}`;
const TTL_CATALOGOS_SEGUNDOS = 86400;   // 24 h: un turno completo sin red
const LIMITE_DINAMICA = 30;             // máximo de respuestas en la caché dinámica (FIFO)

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
    './js/app.js'
];

const ARCHIVOS_CATALOGOS = [
    './api/rutas.json',
    './api/puntos.json',
    './api/inspectores.json'
];

/* ---------- Utilidades ---------- */

// Copia la respuesta agregando x-sw-timestamp (fecha de guardado).
// Se crea una Response nueva porque las cabeceras de la original no se pueden modificar.
function crearRespuestaConTimestamp(respuestaOriginal) {
    const cabeceras = new Headers(respuestaOriginal.headers);
    cabeceras.set('x-sw-timestamp', Date.now().toString());
    return respuestaOriginal.blob().then((cuerpo) => new Response(cuerpo, {
        status: respuestaOriginal.status,
        statusText: respuestaOriginal.statusText,
        headers: cabeceras
    }));
}

// ¿La respuesta guardada sigue dentro de su tiempo de vida?
function esRespuestaFresca(respuesta, maxSegundos) {
    if (!respuesta) return false;
    const guardado = respuesta.headers.get('x-sw-timestamp');
    if (!guardado) return false;                    // sin timestamp se considera vencida
    const edadSegundos = (Date.now() - parseInt(guardado, 10)) / 1000;
    return edadSegundos < maxSegundos;
}

// FIFO: cache.keys() devuelve las entradas en orden de inserción; se borra la más antigua
function limpiarCacheLimitado(nombreCache, maxElementos) {
    return caches.open(nombreCache).then((cache) => cache.keys().then((llaves) => {
        if (llaves.length <= maxElementos) return undefined;
        return cache.delete(llaves[0]).then(() => limpiarCacheLimitado(nombreCache, maxElementos));
    }));
}

// Descarga cada archivo (sin usar la caché HTTP) y lo guarda con timestamp
function precachearConTimestamp(nombreCache, rutas) {
    return caches.open(nombreCache).then((cache) => Promise.all(
        rutas.map((ruta) => fetch(ruta, { cache: 'reload' })
        .then((respuesta) => {
            if (!respuesta.ok) throw new Error(`No se pudo precachear ${ruta} (HTTP ${respuesta.status})`);
            return crearRespuestaConTimestamp(respuesta);
        })
        .then((respuestaConTimestamp) => cache.put(ruta, respuestaConTimestamp)))
    ));
}

// Uso y cuota de almacenamiento del origen (Cache API + IndexedDB)
function revisarCuota() {
    if (!self.navigator.storage || !self.navigator.storage.estimate) return Promise.resolve();
    return self.navigator.storage.estimate().then(({ usage, quota }) => {
        const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1);
        console.log(`[SW] Almacenamiento: ${mb(usage)} MB de ${mb(quota)} MB (${(usage / quota * 100).toFixed(2)} %)`);
    });
}

/* ---------- Ciclo de vida ---------- */

self.addEventListener('install', (event) => {
    event.waitUntil(
        Promise.all([
        precachearConTimestamp(CACHE_SHELL, ARCHIVOS_SHELL),
        precachearConTimestamp(CACHE_CATALOGOS, ARCHIVOS_CATALOGOS)
        ])
        .then(() => {
            console.log('[SW] Shell y catálogos precacheados:', CACHE_VERSION);
            return self.skipWaiting();   // activa el SW nuevo sin esperar a cerrar pestañas
        })
    );
});

self.addEventListener('activate', (event) => {
    const listaBlanca = [CACHE_SHELL, CACHE_CATALOGOS, CACHE_DINAMICA];
    event.waitUntil(
        caches.keys()
        .then((nombres) => Promise.all(
            nombres
            .filter((nombre) => !listaBlanca.includes(nombre))
            .map((nombre) => {
                console.log('[SW] Borrando caché obsoleta:', nombre);
                return caches.delete(nombre);
            })
        ))
        .then(() => self.clients.claim())   // toma control de las pestañas abiertas
        .then(() => revisarCuota())
    );
});

/* ---------- Estrategias ---------- */

// 1. Shell: Cache First. Lo que no esté precacheado se guarda la primera vez que se pide.
function cacheFirstShell(request) {
    return caches.match(request, { ignoreSearch: true })
        .then((respuestaCache) => {
        if (respuestaCache) return respuestaCache;
        return fetch(request).then((respuestaRed) => {
            if (respuestaRed.ok) {
            const copia = respuestaRed.clone();   // una respuesta solo se puede leer una vez
            caches.open(CACHE_SHELL).then((cache) => cache.put(request, copia));
            }
            return respuestaRed;
        });
        })
        .catch(() => {
        if (request.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
        });
}

// 2. Catálogos: Cache First con TTL. Sin red se usa la copia aunque haya vencido:
//    el turno tiene que poder trabajarse completo sin conexión.
function cacheFirstConTTL(request, nombreCache, ttlSegundos) {
    return caches.match(request, { ignoreSearch: true })
        .then((respuestaCache) => {
        if (respuestaCache && esRespuestaFresca(respuestaCache, ttlSegundos)) {
            return respuestaCache;
        }
        console.log('[SW] Catálogo vencido o ausente, pidiendo a la red:', request.url);
        return fetch(request)
            .then((respuestaRed) => {
            if (!respuestaRed.ok) return respuestaCache || respuestaRed;
            return crearRespuestaConTimestamp(respuestaRed)
                .then((conTimestamp) => caches.open(nombreCache)
                .then((cache) => cache.put(request, conTimestamp.clone()))
                .then(() => conTimestamp));
            })
            .catch(() => respuestaCache || Response.error());
        });
}

// 3. Tickets: Network First. Cada URL distinta (?turno=…) es una entrada de la caché dinámica.
function networkFirstTickets(request) {
    return fetch(request)
        .then((respuestaRed) => {
        if (!respuestaRed.ok) throw new Error(`HTTP ${respuestaRed.status}`);
        return crearRespuestaConTimestamp(respuestaRed)
            .then((conTimestamp) => caches.open(CACHE_DINAMICA)
            .then((cache) => cache.put(request, conTimestamp.clone()))
            .then(() => limpiarCacheLimitado(CACHE_DINAMICA, LIMITE_DINAMICA))
            .then(() => conTimestamp));
        })
        .catch(() => {
        console.warn('[SW] Sin red para el tablero; usando la última copia guardada');
        return caches.match(request).then((respuestaCache) => respuestaCache || new Response('[]', {
            headers: { 'Content-Type': 'application/json' }
        }));
        });
}

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;              // POST va directo a la red
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin) return;         // otros dominios no se tocan

    if (url.pathname.endsWith('/api/tickets.json')) {
        event.respondWith(networkFirstTickets(event.request));
    } else if (url.pathname.includes('/api/')) {
        event.respondWith(cacheFirstConTTL(event.request, CACHE_CATALOGOS, TTL_CATALOGOS_SEGUNDOS));
    } else {
        event.respondWith(cacheFirstShell(event.request));
    }
});
