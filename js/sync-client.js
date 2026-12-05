const callbacksSync = [];

function avisarSincronizacion(resultado) {
    callbacksSync.forEach((callback) => callback(resultado));
}

self.Sync = {
    solicitar: () => {
        console.log('[Sync] STUB: solicitar()');
        return SyncCore.sincronizarTodo().then((resultado) => {
            avisarSincronizacion(resultado);
            return resultado;
        });
    },

    alSincronizar: (callback) => {
        callbacksSync.push(callback);
    }
};