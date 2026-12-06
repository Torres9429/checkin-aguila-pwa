/* =========================================================
   sync-client.js — Lado de la página
   - Con SyncManager (Chrome Android): registra el tag y el SW envía.
   - Sin SyncManager (Safari/iOS, Firefox): envía desde la página al volver la red.
   ========================================================= */

const callbacksSync = [];

function avisarSincronizacion(resultado) {
    callbacksSync.forEach((callback) => {
        try {
            callback(resultado);
        } catch (error) {
            console.error('[Sync] Error en un callback de sincronización:', error);
        }
    });
    return resultado;
}

function hayBackgroundSync() {
    return 'serviceWorker' in navigator && 'SyncManager' in window;
}

// serviceWorker.ready nunca se resuelve si el SW no se pudo registrar: se le pone límite
function serviceWorkerListo(milisegundos) {
    return Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve, reject) => {
            setTimeout(() => reject(new Error('El Service Worker no está activo')), milisegundos);
        })
    ]);
}

// Página → SW: si hay un SW controlando la página, se le pide que envíe él.
// Devuelve false si no hay a quién mandarle el mensaje.
function pedirSyncAlServiceWorker() {
    const controlador = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!controlador) return false;
    controlador.postMessage({ tipo: 'SINCRONIZAR_AHORA' });
    console.log('[Sync] Se pidió al Service Worker sincronizar ahora (postMessage)');
    return true;
}

function sincronizarDesdePagina() {
    console.log('[Sync] Enviando pendientes desde la página');
    return SyncCore.sincronizarTodo()
        .then(avisarSincronizacion)
        .catch((error) => {
            console.warn('[Sync] Falló el envío, se reintentará al volver la red:', error);
            return avisarSincronizacion({ error: error.message });
        });
}

function solicitarSync() {
    if (hayBackgroundSync()) {
        return serviceWorkerListo(5000)
            .then((registro) => registro.sync.register(SyncCore.TAG))
            .then(() => console.log('[Sync] Background Sync registrado:', SyncCore.TAG))
            .catch((error) => {
                console.warn('[Sync] No se pudo registrar Background Sync:', error.message);
                if (!navigator.onLine) return undefined;
                // El resultado llega por el listener 'message' de abajo
                return pedirSyncAlServiceWorker() ? undefined : sincronizarDesdePagina();
            });
    }
    if (navigator.onLine) return sincronizarDesdePagina();
    console.log('[Sync] Sin red y sin Background Sync: se enviará al volver la conexión');
    return Promise.resolve();
}

// Fallback solo sin SyncManager: en Chrome ya lo hace el SW y se enviaría dos veces
window.addEventListener('online', () => {
    if (!hayBackgroundSync()) sincronizarDesdePagina();
});

// Mensajes que manda sw-sync.js al terminar
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
        const datos = event.data || {};
        if (datos.tipo === 'SYNC_COMPLETADO') {
            avisarSincronizacion(datos);
        } else if (datos.tipo === 'SYNC_ERROR') {
            avisarSincronizacion({ error: datos.mensaje });
        }
    });
}

// 'online' solo se dispara cuando la conexión cambia: si la app se abre ya conectada
// (o Chrome agotó sus reintentos) nadie enviaría lo que quedó pendiente
function revisarPendientesAlIniciar() {
    if (!navigator.onLine) return;
    Promise.all([
        DB.listarPendientes(DB.STORES.RONDINES),
        DB.listarPendientes(DB.STORES.TICKETS)
    ])
        .then(([rondines, tickets]) => {
            if (rondines.length + tickets.length > 0) solicitarSync();
        })
        .catch((error) => console.error('[Sync] No se pudieron revisar los pendientes:', error));
}

self.Sync = {
    solicitar: solicitarSync,
    pedirAlServiceWorker: pedirSyncAlServiceWorker,
    alSincronizar: (callback) => { callbacksSync.push(callback); }
};

revisarPendientesAlIniciar();