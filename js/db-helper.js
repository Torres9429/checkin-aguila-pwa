// db-helper.js (I2) — IndexedDB con Promesas. Estados: pendiente → sincronizado | escalado
const NOMBRE_DB = 'checkin-aguila-db';
const VERSION_DB = 1;

const STORES = {
  RUTAS: 'rutas_control',
  CHECKLISTS: 'checklists_zona',
  RONDINES: 'outbox_rondines',
  TICKETS: 'ordenes_mantenimiento'
};

// Se guarda la promesa de la conexión para abrir la base una sola vez
let promesaConexion = null;

// Solo corre dentro de onupgradeneeded: la primera vez o cuando sube VERSION_DB.
// Es el único lugar donde se pueden crear object stores e índices.
function crearEsquema(db) {
  if (!db.objectStoreNames.contains(STORES.RUTAS)) {
    db.createObjectStore(STORES.RUTAS, { keyPath: 'idRuta' });
  }
  if (!db.objectStoreNames.contains(STORES.CHECKLISTS)) {
    db.createObjectStore(STORES.CHECKLISTS, { keyPath: 'idPunto' });
  }
  if (!db.objectStoreNames.contains(STORES.RONDINES)) {
    const rondines = db.createObjectStore(STORES.RONDINES, { keyPath: 'folioRondin' });
    rondines.createIndex('estatusSync', 'estatusSync');
    rondines.createIndex('idSesion', 'idSesion');
  }
  if (!db.objectStoreNames.contains(STORES.TICKETS)) {
    const tickets = db.createObjectStore(STORES.TICKETS, { keyPath: 'folioTicket' });
    tickets.createIndex('estatusSync', 'estatusSync');
    tickets.createIndex('folioRondinOrigen', 'folioRondinOrigen');
  }
}

function abrir() {
  if (promesaConexion) return promesaConexion;

  promesaConexion = new Promise((resolve, reject) => {
    const request = indexedDB.open(NOMBRE_DB, VERSION_DB);

    request.onupgradeneeded = (event) => crearEsquema(event.target.result);

    request.onsuccess = (event) => {
      const db = event.target.result;
      // Si otra pestaña abre una versión más nueva, se cierra esta conexión para no bloquearla
      db.onversionchange = () => {
        db.close();
        promesaConexion = null;
      };
      resolve(db);
    };

    request.onerror = (event) => {
      promesaConexion = null;
      reject(event.target.error);
    };
  });

  return promesaConexion;
}

// Convierte el error de una transacción en uno que se pueda mostrar al usuario
function traducirError(error) {
  if (!error) return new Error('La transacción se canceló');
  if (error.name === 'QuotaExceededError') {
    const sinEspacio = new Error('El dispositivo no tiene espacio para guardar más registros. Sincroniza o libera espacio.');
    sinEspacio.name = 'SinEspacio';
    return sinEspacio;
  }
  return error;
}

// Lectura genérica: "accion" recibe el object store y devuelve el request a esperar
function leer(store, accion) {
  return abrir().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction([store], 'readonly');
    const request = accion(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = (event) => reject(traducirError(event.target.error));
  }));
}

// add: falla si la llave ya existe (evita duplicar un folio)
function guardar(store, objeto) {
  return abrir().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction([store], 'readwrite');
    const request = tx.objectStore(store).add(objeto);
    // Se resuelve en oncomplete: hasta ese momento el dato no está confirmado en disco
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = (event) => reject(traducirError(event.target.error));
    tx.onabort = () => reject(traducirError(tx.error));
  }));
}

// put en una sola transacción: para catálogos que se reemplazan completos
function guardarVarios(store, arreglo) {
  return abrir().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction([store], 'readwrite');
    const objectStore = tx.objectStore(store);
    arreglo.forEach((objeto) => objectStore.put(objeto));
    tx.oncomplete = () => resolve(arreglo.length);
    tx.onerror = (event) => reject(traducirError(event.target.error));
    tx.onabort = () => reject(traducirError(tx.error));
  }));
}

function obtener(store, llave) {
  return leer(store, (objectStore) => objectStore.get(llave));
}

function listar(store) {
  return leer(store, (objectStore) => objectStore.getAll());
}

// Usa el índice estatusSync: no recorre todo el store
function listarPendientes(store) {
  return leer(store, (objectStore) => objectStore.index('estatusSync').getAll('pendiente'));
}

// Registros de un mismo recorrido (para reanudar un rondín después de cerrar la app)
function listarPorSesion(idSesion) {
  return leer(STORES.RONDINES, (objectStore) => objectStore.index('idSesion').getAll(idSesion));
}

// Tickets críticos que ya se enviaron y quedaron marcados para la jefatura
function listarEscalados() {
  return leer(STORES.TICKETS, (objectStore) => objectStore.index('estatusSync').getAll('escalado'));
}

// Ya enviado: sincronizado o escalado. Ninguno de los dos se puede modificar (RN-07)
function yaEnviado(registro) {
  return Boolean(registro) && (registro.estatusSync === 'sincronizado' || registro.estatusSync === 'escalado');
}

// RN-07: un registro sincronizado no se puede modificar.
// get y put van en la misma transacción para que nadie lo cambie entre una y otra.
function actualizar(store, objeto) {
  return abrir().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction([store], 'readwrite');
    const objectStore = tx.objectStore(store);
    const llave = objeto[objectStore.keyPath];
    let errorInmutable = null;

    objectStore.get(llave).onsuccess = (event) => {
      const actual = event.target.result;
      if (yaEnviado(actual)) {
        errorInmutable = new Error(`El registro ${llave} ya está ${actual.estatusSync} y no se puede modificar`);
        errorInmutable.name = 'RegistroInmutable';
        tx.abort();   // deshace la transacción completa
        return;
      }
      objectStore.put(objeto);
    };

    tx.oncomplete = () => resolve(llave);
    tx.onabort = () => reject(errorInmutable || traducirError(tx.error));
  }));
}

function marcarSincronizado(store, llave) {
  return abrir().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction([store], 'readwrite');
    const objectStore = tx.objectStore(store);
    let errorNoExiste = null;

    objectStore.get(llave).onsuccess = (event) => {
      const registro = event.target.result;
      if (!registro) {
        errorNoExiste = new Error(`No existe el registro ${llave} en ${store}`);
        tx.abort();
        return;
      }
      // Un ticket crítico no solo se envía: queda escalado para que la jefatura lo atienda primero
      const esCritico = store === STORES.TICKETS && registro.prioridad === 'critica';
      registro.estatusSync = esCritico ? 'escalado' : 'sincronizado';
      registro.fechaSincronizacion = Date.now();
      objectStore.put(registro);
    };

    tx.oncomplete = () => resolve(true);
    tx.onabort = () => reject(errorNoExiste || traducirError(tx.error));
  }));
}

// Rondín + ticket en una sola transacción: o se guardan los dos o ninguno
function guardarRondinConTicket(rondin, ticket) {
  return abrir().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.RONDINES, STORES.TICKETS], 'readwrite');
    tx.objectStore(STORES.RONDINES).add(rondin);
    if (ticket) tx.objectStore(STORES.TICKETS).add(ticket);

    tx.oncomplete = () => resolve({
      folioRondin: rondin.folioRondin,
      folioTicket: ticket ? ticket.folioTicket : null
    });
    tx.onerror = (event) => reject(traducirError(event.target.error));
    tx.onabort = () => reject(traducirError(tx.error));
  }));
}

// Pide al navegador que no borre los datos si falta espacio (solo existe en la página)
function solicitarPersistencia() {
  const storage = self.navigator && self.navigator.storage;
  if (!storage || !storage.persist) return Promise.resolve(false);
  return storage.persisted()
    .then((yaPersistente) => yaPersistente || storage.persist())
    .then((persistente) => {
      console.log(`[DB] Almacenamiento persistente: ${persistente ? 'sí' : 'no'}`);
      return persistente;
    });
}

self.DB = {
  STORES,
  abrir,
  guardar,
  guardarVarios,
  obtener,
  listar,
  listarPendientes,
  listarPorSesion,
  listarEscalados,
  actualizar,
  marcarSincronizado,
  guardarRondinConTicket,
  solicitarPersistencia
};