/* =========================================================
   sw-sync.js — Background Sync dentro del Service Worker
   Solo se carga en el SW (importScripts desde sw.js).
   ========================================================= */

// El SW no tiene acceso al DOM: solo puede avisar con postMessage y la página redibuja
function avisarClientes(mensaje) {
    return self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        .then((clientes) => clientes.forEach((cliente) => cliente.postMessage(mensaje)));
}

// Página → SW: la página pide un envío inmediato (si no pudo registrar Background Sync)
// y el SW responde por el mismo canal con SYNC_COMPLETADO o SYNC_ERROR
self.addEventListener('message', (event) => {
    const datos = event.data || {};
    if (datos.tipo !== 'SINCRONIZAR_AHORA') return;
    console.log('[SW-Sync] La página pidió sincronizar ahora');

    event.waitUntil(
        SyncCore.sincronizarTodo()
            .then((resultado) => avisarClientes({ tipo: 'SYNC_COMPLETADO', ...resultado, timestamp: Date.now() }))
            .catch((error) => avisarClientes({ tipo: 'SYNC_ERROR', mensaje: error.message, timestamp: Date.now() }))
    );
});

// El navegador dispara 'sync' cuando vuelve la conexión, aunque la app esté cerrada
self.addEventListener('sync', (event) => {
    if (event.tag !== SyncCore.TAG) return;
    console.log('[SW-Sync] Evento sync recibido. ¿Último intento?', event.lastChance);

    event.waitUntil(
        SyncCore.sincronizarTodo()
            .then((resultado) => avisarClientes({ tipo: 'SYNC_COMPLETADO', ...resultado, timestamp: Date.now() })
                .then(() => {
                    // Si algo quedó pendiente se rechaza para que el navegador reintente más tarde
                    if (resultado.fallidos > 0) throw new Error(`${resultado.fallidos} registro(s) no se enviaron`);
                }))
            .catch((error) => {
                console.error('[SW-Sync] Falla en la sincronización; el navegador reintentará:', error);
                return avisarClientes({ tipo: 'SYNC_ERROR', mensaje: error.message, timestamp: Date.now() })
                    .then(() => { throw error; });   // relanzar = waitUntil rechazado = reintento
            })
    );
});