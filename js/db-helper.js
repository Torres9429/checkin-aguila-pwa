// Mini-Wrapper para idb
const NOMBRE_DB = 'checkin-aguila-db';
const VERSION_DB = 1;

const STORES = {
  RUTAS: 'rutas_control',
  CHECKLISTS: 'checklists_zona',
  RONDINES: 'outbox_rondines',
  TICKETS: 'ordenes_mantenimiento'
};

// Campo que funciona como llave en cada store (keyPath)
const LLAVES = {
  rutas_control: 'idRuta',
  checklists_zona: 'idPunto',
  outbox_rondines: 'folioRondin',
  ordenes_mantenimiento: 'folioTicket'
};

const memoria = {
  rutas_control: {},
  checklists_zona: {},
  outbox_rondines: {},
  ordenes_mantenimiento: {}
};

// Copia para que nadie modifique lo guardado por referencia (como hace IndexedDB)
const copiar = (obj) => JSON.parse(JSON.stringify(obj));

self.DB = {
  STORES,

  abrir: () => Promise.resolve(null),

  guardar: (store, obj) => {
    const llave = obj[LLAVES[store]];
    if (memoria[store][llave]) {
      return Promise.reject(new Error(`Llave duplicada en ${store}: ${llave}`));
    }
    memoria[store][llave] = copiar(obj);
    return Promise.resolve(llave);
  },

  guardarVarios: (store, arreglo) => {
    arreglo.forEach((obj) => { memoria[store][obj[LLAVES[store]]] = copiar(obj); });
    return Promise.resolve(arreglo.length);
  },

  obtener: (store, llave) => Promise.resolve(memoria[store][llave] ? copiar(memoria[store][llave]) : undefined),

  listar: (store) => Promise.resolve(Object.values(memoria[store]).map(copiar)),

  listarPendientes: (store) => Promise.resolve(
    Object.values(memoria[store]).filter((r) => r.estatusSync === 'pendiente').map(copiar)
  ),

  actualizar: (store, obj) => {
    const llave = obj[LLAVES[store]];
    const actual = memoria[store][llave];
    if (actual && actual.estatusSync === 'sincronizado') {
      const error = new Error(`El registro ${llave} ya está sincronizado y no se puede modificar`);
      error.name = 'RegistroInmutable';
      return Promise.reject(error);
    }
    memoria[store][llave] = copiar(obj);
    return Promise.resolve(llave);
  },

  marcarSincronizado: (store, llave) => {
    if (memoria[store][llave]) {
      memoria[store][llave].estatusSync = 'sincronizado';
      memoria[store][llave].fechaSincronizacion = Date.now();
    }
    return Promise.resolve(true);
  }
};