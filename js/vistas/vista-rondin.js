/* =========================================================
   vista-rondin.js — Vista provisional del recorrido
   Lista las rutas activas para validar la carga de catálogos.
   ========================================================= */

self.VistaRondin = {
  iniciar: (contenedorEl) => {
    contenedorEl.innerHTML = '';
    const tarjeta = document.createElement('div');
    tarjeta.className = 'tarjeta';
    const titulo = document.createElement('h2');
    titulo.textContent = 'Rutas disponibles (en construcción)';
    const lista = document.createElement('ul');
    tarjeta.append(titulo, lista);
    contenedorEl.appendChild(tarjeta);

    return Catalogos.cargar().then(({ rutas }) => {
      rutas.forEach((ruta) => {
        const li = document.createElement('li');
        li.textContent = `${ruta.nombreRuta} · ${ruta.turno} · ${ruta.puntosOrdenados.length} puntos`;
        lista.appendChild(li);
      });
    });
  }
};
