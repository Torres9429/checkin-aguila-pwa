/* =========================================================
   sync-core.js — Envío de pendientes al servidor
   Se carga en la página y en el SW (importScripts): no usar window ni document.
   Lo llama el evento 'sync' del SW o, en navegadores sin SyncManager, la página.
   ========================================================= */

const ENDPOINT_SYNC = 'https://jsonplaceholder.typicode.com/posts';
const TAG_SYNC = 'sync-checkin';

let promesaSyncEnCurso = null;   // evita dos envíos simultáneos desde el mismo contexto

function llaveDeRegistro(registro) {
    return registro.folioRondin || registro.folioTicket;
}

// fetch solo falla sin red; un 4xx/5xx hay que convertirlo en error a mano
function enviarRegistro(store, registro) {
    return fetch(ENDPOINT_SYNC, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: store, datos: registro })
    }).then((respuesta) => {
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        return DB.marcarSincronizado(store, llaveDeRegistro(registro));
    });
}

// Cada registro tiene su propio catch: si uno falla, los demás sí se envían
// y quedan sincronizados; el que falló sigue 'pendiente' para el siguiente intento.
function enviarStore(store) {
    return DB.listarPendientes(store)
        .then((pendientes) => Promise.all(pendientes.map((registro) => enviarRegistro(store, registro)
            .then(() => true)
            .catch((error) => {
                console.warn(`[Sync] No se envió ${llaveDeRegistro(registro)}:`, error.message);
                return false;
            }))))
        .then((resultados) => ({
            enviados: resultados.filter((ok) => ok).length,
            fallidos: resultados.filter((ok) => !ok).length
        }));
}

// Los dos object stores en paralelo
function sincronizarTodo() {
    if (promesaSyncEnCurso) return promesaSyncEnCurso;

    promesaSyncEnCurso = Promise.all([
        enviarStore(DB.STORES.RONDINES),
        enviarStore(DB.STORES.TICKETS)
    ])
        .then(([rondines, tickets]) => {
            const resultado = {
                rondines: rondines.enviados,
                tickets: tickets.enviados,
                fallidos: rondines.fallidos + tickets.fallidos
            };
            console.log('[Sync] Resultado:', resultado);
            return resultado;
        })
        .finally(() => { promesaSyncEnCurso = null; });

    return promesaSyncEnCurso;
}

self.SyncCore = { ENDPOINT: ENDPOINT_SYNC, TAG: TAG_SYNC, sincronizarTodo };