/* =========================================================
   vista-tablero.js — Vista provisional del tablero de supervisión
   Contenedor inicial del resumen de cumplimiento por turno y tickets.
   ========================================================= */

self.VistaTablero = {
  iniciar: (contenedorEl) => {
    contenedorEl.innerHTML = '';
    const tarjeta = document.createElement('div');
    tarjeta.className = 'tarjeta';
    const titulo = document.createElement('h2');
    titulo.textContent = 'Tablero de supervisión (en construcción)';
    tarjeta.appendChild(titulo);
    contenedorEl.appendChild(tarjeta);
    return Promise.resolve();
  }
};
