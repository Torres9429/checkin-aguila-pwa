self.addEventListener('sync', (event) => {
    if (event.tag !== 'sync-checkin') return;
    console.log('[SW-Sync] STUB: evento sync recibido');
    event.waitUntil(SyncCore.sincronizarTodo());
});