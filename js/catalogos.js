let promesaCatalogos = null;

function pedirJSON(ruta) {
  return fetch(ruta).then((respuesta) => {
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status} en ${ruta}`);
    return respuesta.json();
  });
}

function cargarDesdeRed() {
  return Promise.all([
    pedirJSON('./api/rutas.json'),
    pedirJSON('./api/puntos.json'),
    pedirJSON('./api/inspectores.json')
  ]).then(([rutas, puntos, inspectores]) => Promise.all([
    DB.guardarVarios(DB.STORES.RUTAS, rutas),
    DB.guardarVarios(DB.STORES.CHECKLISTS, puntos)
  ]).then(() => {
    console.log(`[Catalogos] ${rutas.length} rutas y ${puntos.length} puntos guardados en IndexedDB`);
    return { rutas, puntos, inspectores };
  }));
}

function cargarDesdeIndexedDB(errorOriginal) {
  return Promise.all([
    DB.listar(DB.STORES.RUTAS),
    DB.listar(DB.STORES.CHECKLISTS)
  ]).then(([rutas, puntos]) => {
    if (rutas.length === 0) throw errorOriginal;   // nunca se descargaron
    console.warn('[Catalogos] Sin red ni caché: usando la copia de IndexedDB');
    // Los inspectores solo viven en la Cache API (ver tabla de entidades)
    return { rutas, puntos, inspectores: [] };
  });
}

// Se descarga una vez por sesión; forzar = true vuelve a pedirlos
function cargar(forzar = false) {
  if (!promesaCatalogos || forzar) {
    promesaCatalogos = cargarDesdeRed()
      .catch((error) => cargarDesdeIndexedDB(error))
      .catch((error) => {
        promesaCatalogos = null;   // permite reintentar más tarde
        throw error;
      });
  }
  return promesaCatalogos;
}

// Puntos de la ruta en el orden de puntosOrdenados
function puntosDeRuta(idRuta) {
  return cargar().then(({ rutas, puntos }) => {
    const ruta = rutas.find((r) => r.idRuta === idRuta);
    if (!ruta) return [];
    return ruta.puntosOrdenados
      .map((idPunto) => puntos.find((p) => p.idPunto === idPunto))
      .filter(Boolean);
  });
}

function obtenerPunto(idPunto) {
  return cargar().then(({ puntos }) => puntos.find((p) => p.idPunto === idPunto) || null);
}

self.Catalogos = { cargar, puntosDeRuta, obtenerPunto };

// Pide almacenamiento persistente para que el navegador no borre el outbox
DB.solicitarPersistencia().catch((error) => console.warn('[Catalogos] persist() no disponible:', error));