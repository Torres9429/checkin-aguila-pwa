let catalogosEnMemoria = null;

function pedirJSON(ruta) {
  return fetch(ruta).then((respuesta) => {
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status} en ${ruta}`);
    return respuesta.json();
  });
}

self.Catalogos = {
  cargar: () => Promise.all([
    pedirJSON('./api/rutas.json'),
    pedirJSON('./api/puntos.json'),
    pedirJSON('./api/inspectores.json')
  ]).then(([rutas, puntos, inspectores]) => {
    catalogosEnMemoria = { rutas, puntos, inspectores };
    return catalogosEnMemoria;
  }),

  // Devuelve los puntos de la ruta en el orden de puntosOrdenados
  puntosDeRuta: (idRuta) => {
    const obtener = catalogosEnMemoria ? Promise.resolve(catalogosEnMemoria) : self.Catalogos.cargar();
    return obtener.then(({ rutas, puntos }) => {
      const ruta = rutas.find((r) => r.idRuta === idRuta);
      if (!ruta) return [];
      return ruta.puntosOrdenados
        .map((idPunto) => puntos.find((p) => p.idPunto === idPunto))
        .filter(Boolean);
    });
  }
};
