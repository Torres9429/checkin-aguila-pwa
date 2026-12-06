/* =========================================================
   vista-tablero.js — Panel de supervisión
   Cumplimiento por ruta y turno (registros de hoy en IndexedDB) +
   tickets locales y del servidor (./api/tickets.json con Network First).
   ========================================================= */
(() => {
  const ORDEN_PRIORIDAD = { critica: 0, media: 1, baja: 2 };
  const estadoTablero = { contenedor: null, turno: null, escuchandoSync: false };

  function crear(etiqueta, clase, texto) {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (texto !== undefined) elemento.textContent = texto;
    return elemento;
  }

  function esDeHoy(timestamp) {
    return new Date(timestamp).toDateString() === new Date().toDateString();
  }

  function formatearFecha(timestamp) {
    return new Date(timestamp).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function coincideTurno(timestamp) {
    return estadoTablero.turno === 'todos' || Rondin.turnoDeHora(timestamp) === estadoTablero.turno;
  }

  /* ---------- Datos ---------- */
  function cargarDatos() {
    // Cada turno es una URL distinta: el SW guarda hasta 30 respuestas (FIFO)
    const urlTickets = `./api/tickets.json?turno=${encodeURIComponent(estadoTablero.turno)}`;
    return Promise.all([
      Catalogos.cargar(),
      DB.listar(DB.STORES.RONDINES),
      DB.listar(DB.STORES.TICKETS),
      fetch(urlTickets)
        .then((respuesta) => (respuesta.ok ? respuesta.json() : []))
        .then((lista) => (Array.isArray(lista) ? lista : []))
        .catch(() => [])
    ]).then(([catalogos, rondines, ticketsLocales, ticketsServidor]) => ({
      rutas: catalogos.rutas,
      puntos: catalogos.puntos,
      rondinesHoy: rondines.filter((r) => esDeHoy(r.timestampInicio) && coincideTurno(r.timestampInicio)),
      pendientesTotales: rondines.filter((r) => r.estatusSync === 'pendiente').length +
        ticketsLocales.filter((t) => t.estatusSync === 'pendiente').length,
      ticketsLocales: ticketsLocales.filter((t) => esDeHoy(t.fechaCreacion) && coincideTurno(t.fechaCreacion)),
      ticketsServidor
    }));
  }

  // Por ruta: puntos distintos registrados, omitidos y faltantes
  function calcularCumplimiento(rutas, rondines) {
    return rutas
      .filter((ruta) => estadoTablero.turno === 'todos' || ruta.turno === estadoTablero.turno ||
        rondines.some((r) => r.idRuta === ruta.idRuta))
      .map((ruta) => {
        const deRuta = rondines.filter((r) => r.idRuta === ruta.idRuta);
        const completados = new Set(deRuta.filter((r) => !r.omitido).map((r) => r.idPunto)).size;
        const omitidos = new Set(deRuta.filter((r) => r.omitido).map((r) => r.idPunto)).size;
        const total = ruta.puntosOrdenados.length;
        return {
          ruta,
          completados,
          omitidos,
          pendientes: Math.max(0, total - completados - omitidos),
          porcentaje: total ? Math.round(completados / total * 100) : 0
        };
      });
  }

  /* ---------- Dibujo ---------- */
  function crearDato(valor, etiqueta) {
    const dato = crear('div', 'dato');
    dato.append(crear('span', 'valor', String(valor)), crear('span', 'etiqueta', etiqueta));
    return dato;
  }

  function dibujarResumen(datos) {
    const completados = datos.rondinesHoy.filter((r) => !r.omitido).length;
    const omitidos = datos.rondinesHoy.filter((r) => r.omitido).length;
    const abiertos = datos.ticketsLocales.filter((t) => t.estatusAtencion !== 'resuelto').length +
      datos.ticketsServidor.filter((t) => t.estatusAtencion !== 'resuelto').length;

    const grid = crear('div', 'resumen-grid');
    grid.append(
      crearDato(completados, 'Puntos registrados'),
      crearDato(omitidos, 'Puntos omitidos'),
      crearDato(abiertos, 'Tickets abiertos'),
      crearDato(datos.pendientesTotales, 'Por enviar')
    );
    return grid;
  }

  function dibujarCumplimiento(datos) {
    const tarjeta = crear('div', 'tarjeta');
    tarjeta.appendChild(crear('h2', '', 'Cumplimiento de rutas (hoy)'));
    const filas = calcularCumplimiento(datos.rutas, datos.rondinesHoy);
    if (filas.length === 0) {
      tarjeta.appendChild(crear('p', 'texto-secundario', 'No hay rutas para este turno.'));
      return tarjeta;
    }
    filas.forEach((fila) => {
      const bloque = crear('div', 'item-checklist');
      bloque.append(
        crear('strong', '', `${fila.ruta.nombreRuta} (${fila.ruta.turno})`),
        crear('p', 'texto-secundario', `${fila.completados} registrados · ${fila.omitidos} omitidos · ${fila.pendientes} pendientes — ${fila.porcentaje} %`)
      );
      const barra = crear('div', 'barra');
      const relleno = crear('div', 'barra-relleno');
      relleno.style.width = `${fila.porcentaje}%`;
      barra.appendChild(relleno);
      bloque.appendChild(barra);
      tarjeta.appendChild(bloque);
    });
    return tarjeta;
  }

  function dibujarTicket(ticket, puntos, esLocal) {
    const punto = puntos.find((p) => p.idPunto === ticket.idPunto);
    const item = crear('div', 'item-ticket');
    if (esLocal && ticket.evidenciaFotoBase64) {
      const foto = crear('img');
      foto.src = ticket.evidenciaFotoBase64;
      foto.alt = 'Evidencia';
      item.appendChild(foto);
    }
    const etiquetas = crear('p');
    etiquetas.append(
      crear('span', `badge ${ticket.prioridad}`, ticket.prioridad),
      document.createTextNode(' '),
      crear('span', `badge ${ticket.estatusAtencion}`, ticket.estatusAtencion.replace('_', ' '))
    );
    if (esLocal) {
      etiquetas.append(document.createTextNode(' '), crear('span', `badge ${ticket.estatusSync}`, ticket.estatusSync));
    }
    item.append(
      etiquetas,
      crear('strong', '', punto ? punto.nombrePunto : ticket.idPunto),
      crear('p', '', ticket.descripcionFalla),
      crear('p', 'texto-secundario', `${ticket.folioTicket} · ${formatearFecha(ticket.fechaCreacion || ticket.fecha)}`)
    );
    return item;
  }

  function dibujarTickets(datos) {
    const tarjeta = crear('div', 'tarjeta');
    tarjeta.appendChild(crear('h2', '', 'Tickets de mantenimiento'));

    const porPrioridad = (a, b) => ORDEN_PRIORIDAD[a.prioridad] - ORDEN_PRIORIDAD[b.prioridad] ||
      (b.fechaCreacion || b.fecha) - (a.fechaCreacion || a.fecha);

    tarjeta.appendChild(crear('h3', '', `Generados en este dispositivo (${datos.ticketsLocales.length})`));
    if (datos.ticketsLocales.length === 0) {
      tarjeta.appendChild(crear('p', 'texto-secundario', 'Sin tickets en este turno.'));
    }
    datos.ticketsLocales.slice().sort(porPrioridad)
      .forEach((ticket) => tarjeta.appendChild(dibujarTicket(ticket, datos.puntos, true)));

    tarjeta.appendChild(crear('h3', '', `Historial del servidor (${datos.ticketsServidor.length})`));
    if (datos.ticketsServidor.length === 0) {
      tarjeta.appendChild(crear('p', 'texto-secundario', 'Sin conexión y sin copia guardada del historial.'));
    }
    datos.ticketsServidor.slice().sort(porPrioridad)
      .forEach((ticket) => tarjeta.appendChild(dibujarTicket(ticket, datos.puntos, false)));
    return tarjeta;
  }

  function dibujarEncabezado() {
    const tarjeta = crear('div', 'tarjeta');
    tarjeta.appendChild(crear('h2', '', 'Tablero de supervisión'));

    const etiqueta = crear('label', '', 'Turno');
    etiqueta.htmlFor = 'filtro-turno';
    const select = crear('select');
    select.id = 'filtro-turno';
    [['matutino', 'Matutino'], ['vespertino', 'Vespertino'], ['nocturno', 'Nocturno'], ['todos', 'Todos']]
      .forEach(([valor, texto]) => {
        const opcion = crear('option', '', texto);
        opcion.value = valor;
        select.appendChild(opcion);
      });
    select.value = estadoTablero.turno;
    select.addEventListener('change', () => {
      estadoTablero.turno = select.value;
      dibujar();
    });

    const boton = crear('button', 'btn btn-secundario', '↻ Actualizar');
    boton.type = 'button';
    boton.addEventListener('click', () => dibujar());

    tarjeta.append(etiqueta, select, boton);
    return tarjeta;
  }

  function dibujar() {
    const contenedor = estadoTablero.contenedor;
    contenedor.innerHTML = '';
    contenedor.appendChild(dibujarEncabezado());
    const cargando = crear('p', 'texto-secundario', 'Cargando…');
    contenedor.appendChild(cargando);

    return cargarDatos()
      .then((datos) => {
        cargando.remove();
        contenedor.append(dibujarResumen(datos), dibujarCumplimiento(datos), dibujarTickets(datos));
      })
      .catch((error) => {
        cargando.textContent = `No se pudo cargar el tablero: ${error.message}`;
      });
  }

  function iniciar(contenedorEl) {
    estadoTablero.contenedor = contenedorEl;
    if (!estadoTablero.turno) estadoTablero.turno = Rondin.turnoDeHora(Date.now());

    // Al terminar un envío se redibuja para que cambien las etiquetas pendiente → sincronizado
    if (!estadoTablero.escuchandoSync) {
      estadoTablero.escuchandoSync = true;
      Sync.alSincronizar(() => {
        const visible = !document.getElementById('vista-tablero').hidden;
        if (visible) dibujar();
      });
    }
    return dibujar();
  }

  self.VistaTablero = { iniciar };
})();
