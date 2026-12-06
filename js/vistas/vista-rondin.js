/* =========================================================
   vista-rondin.js — Flujo del rondín
   Rutas → puntos en orden → ubicación (geocerca o Plan B) → checklist
   → ticket con foto si hay falla → guardar en el outbox.
   Todo va dentro de una función que se ejecuta sola (IIFE) para que las
   funciones auxiliares de esta vista no choquen con las de otros archivos.
   ========================================================= */
(() => {
  const CLAVE_SESION_ACTIVA = 'checkin-sesion-activa';

  const estado = {
    contenedor: null,
    ruta: null,
    puntos: [],
    idSesion: null,
    registrosSesion: [],
    punto: null          // datos del punto que se está registrando
  };

  /* ---------- Utilidades de dibujo ---------- */
  function crear(etiqueta, clase, texto) {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (texto !== undefined) elemento.textContent = texto;   // nunca innerHTML con datos
    return elemento;
  }

  function crearBoton(texto, clase, alHacerClic) {
    const boton = crear('button', clase, texto);
    boton.type = 'button';
    boton.addEventListener('click', () => alHacerClic());
    return boton;
  }

  function crearAviso(texto, tipo) {
    const aviso = crear('div', tipo ? `aviso aviso-${tipo}` : 'aviso');
    aviso.appendChild(crear('p', '', texto));
    return aviso;
  }

  function crearInfo(titulo, meta) {
    const info = crear('span', 'info');
    info.append(crear('strong', '', titulo), crear('span', 'meta', meta));
    return info;
  }

  function limpiar() {
    estado.contenedor.innerHTML = '';
    window.scrollTo(0, 0);
  }

  function formatearHora(timestamp) {
    return new Date(timestamp).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function registroDe(idPunto) {
    return estado.registrosSesion.find((registro) => registro.idPunto === idPunto) || null;
  }

  /* ---------- Sesión activa (para reanudar después de cerrar la app) ---------- */
  function guardarSesionActiva() {
    localStorage.setItem(CLAVE_SESION_ACTIVA, JSON.stringify({ idSesion: estado.idSesion, idRuta: estado.ruta.idRuta }));
  }

  function leerSesionActiva() {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_SESION_ACTIVA));
    } catch (error) {
      return null;
    }
  }

  function terminarSesion() {
    localStorage.removeItem(CLAVE_SESION_ACTIVA);
    estado.ruta = null;
    estado.puntos = [];
    estado.idSesion = null;
    estado.registrosSesion = [];
    estado.punto = null;
  }

  /* ---------- Pantalla 1: rutas ---------- */
  function pantallaRutas() {
    limpiar();
    const tarjeta = crear('div', 'tarjeta');
    tarjeta.append(
      crear('h2', '', 'Elige la ruta'),
      crear('p', 'texto-secundario', `Turno actual: ${Rondin.turnoDeHora(Date.now())}`)
    );
    estado.contenedor.appendChild(tarjeta);

    return Catalogos.cargar()
      .then(({ rutas }) => {
        const sesion = leerSesionActiva();
        const rutaEnCurso = sesion ? rutas.find((ruta) => ruta.idRuta === sesion.idRuta) : null;
        if (rutaEnCurso) {
          const aviso = crearAviso(`Tienes un rondín en curso: ${rutaEnCurso.nombreRuta}.`);
          aviso.appendChild(crearBoton('Continuar rondín', 'btn btn-primario', () => reanudarSesion(rutaEnCurso, sesion.idSesion)));
          tarjeta.appendChild(aviso);
        }

        const lista = crear('ul', 'lista-puntos');
        rutas.filter((ruta) => ruta.activa).forEach((ruta) => {
          const boton = crearBoton('', 'item-punto', () => comenzarRuta(ruta, Boolean(rutaEnCurso)));
          boton.append(
            crear('span', 'numero', String(ruta.puntosOrdenados.length)),
            crearInfo(ruta.nombreRuta, `Turno ${ruta.turno} · ${ruta.puntosOrdenados.length} puntos · tolerancia ${ruta.toleranciaMinutos} min`)
          );
          const li = crear('li');
          li.appendChild(boton);
          lista.appendChild(li);
        });
        tarjeta.appendChild(lista);
      })
      .catch((error) => tarjeta.appendChild(crearAviso(`No se pudieron cargar las rutas: ${error.message}`, 'error')));
  }

  function cargarPuntos(ruta) {
    return Catalogos.puntosDeRuta(ruta.idRuta).then((puntos) => {
      estado.ruta = ruta;
      estado.puntos = puntos;
    });
  }

  function comenzarRuta(ruta, hayOtraEnCurso) {
    if (hayOtraEnCurso && !window.confirm('Hay un rondín en curso. ¿Iniciar uno nuevo? El anterior quedará incompleto.')) {
      return Promise.resolve();
    }
    estado.idSesion = Rondin.nuevoFolio('S');
    estado.registrosSesion = [];
    return cargarPuntos(ruta).then(() => {
      guardarSesionActiva();
      pantallaPuntos();
    });
  }

  // Los registros de la sesión se recuperan de IndexedDB con el índice idSesion
  function reanudarSesion(ruta, idSesion) {
    return DB.listarPorSesion(idSesion)
      .then((registros) => {
        estado.idSesion = idSesion;
        estado.registrosSesion = registros;
        return cargarPuntos(ruta);
      })
      .then(() => pantallaPuntos());
  }

  /* ---------- Pantalla 2: puntos de la ruta ---------- */
  function pantallaPuntos() {
    limpiar();
    estado.punto = null;
    const total = estado.puntos.length;
    const hechos = estado.puntos.filter((punto) => registroDe(punto.idPunto)).length;

    const tarjeta = crear('div', 'tarjeta');
    tarjeta.append(
      crear('h2', '', estado.ruta.nombreRuta),
      crear('p', 'texto-secundario', `${hechos} de ${total} puntos registrados · sesión ${estado.idSesion}`)
    );
    const barra = crear('div', 'barra');
    const relleno = crear('div', 'barra-relleno');
    relleno.style.width = `${total ? Math.round(hechos / total * 100) : 0}%`;
    barra.appendChild(relleno);
    tarjeta.appendChild(barra);

    const lista = crear('ul', 'lista-puntos');
    estado.puntos.forEach((punto, indice) => {
      const registro = registroDe(punto.idPunto);
      const clase = registro ? (registro.omitido ? 'omitido' : 'completado') : '';
      const boton = crearBoton('', `item-punto ${clase}`, () => intentarIniciarPunto(punto));
      // El código de zona NO se muestra: el Plan B exige leerlo del muro
      let meta = punto.esInteriorSinGPS ? 'Interior · código de zona' : `Exterior · geocerca de ${punto.radioGeocercaMetros} m`;
      if (registro) {
        meta += registro.omitido
          ? ` · Omitido: ${registro.justificacionOmision}`
          : ` · Registrado ${formatearHora(registro.timestampCierre)}`;
      }
      const numero = registro ? (registro.omitido ? '!' : '✓') : String(indice + 1);
      boton.append(crear('span', 'numero', numero), crearInfo(punto.nombrePunto, meta));
      boton.disabled = Boolean(registro);
      const li = crear('li');
      li.appendChild(boton);
      lista.appendChild(li);
    });
    tarjeta.appendChild(lista);

    if (hechos === total) {
      tarjeta.appendChild(crearAviso('✓ Todos los puntos de la ruta están registrados.', 'exito'));
      tarjeta.appendChild(crearBoton('Finalizar rondín', 'btn btn-exito', finalizarRondin));
    } else {
      tarjeta.appendChild(crearBoton('Salir (el rondín queda en curso)', 'btn btn-secundario', pantallaRutas));
    }
    estado.contenedor.appendChild(tarjeta);
  }

  function finalizarRondin() {
    App.notificar('Rondín finalizado', 'exito');
    terminarSesion();
    pantallaRutas();
  }

  /* ---------- RN-03: orden de la ruta y omisiones ---------- */
  function intentarIniciarPunto(punto) {
    const verificacion = Rondin.puedeIniciarPunto(estado.ruta.puntosOrdenados, estado.registrosSesion, punto.idPunto);
    if (verificacion.ok) {
      pantallaPunto(punto);
      return;
    }

    limpiar();
    const tarjeta = crear('div', 'tarjeta');
    tarjeta.append(crear('h2', '', punto.nombrePunto), crearAviso(verificacion.mensaje, 'error'));
    if (verificacion.idPuntoPendiente) {
      const pendiente = estado.puntos.find((p) => p.idPunto === verificacion.idPuntoPendiente);
      tarjeta.appendChild(crearBoton(`Justificar omisión de "${pendiente.nombrePunto}"`, 'btn btn-primario', () => pantallaOmision(pendiente)));
    }
    tarjeta.appendChild(crearBoton('Volver a la ruta', 'btn btn-secundario', pantallaPuntos));
    estado.contenedor.appendChild(tarjeta);
  }

  function pantallaOmision(punto) {
    limpiar();
    const tarjeta = crear('div', 'tarjeta');
    tarjeta.append(
      crear('h2', '', `Omitir: ${punto.nombrePunto}`),
      crear('p', 'texto-secundario', 'Solo si no fue posible acceder al punto. Queda registrado con tu nombre y la hora.')
    );

    const etiquetaMotivo = crear('label', '', 'Motivo');
    etiquetaMotivo.htmlFor = 'motivo-omision';
    const select = crear('select');
    select.id = 'motivo-omision';
    Rondin.MOTIVOS_OMISION.forEach((motivo) => {
      const opcion = crear('option', '', motivo);
      opcion.value = motivo;
      select.appendChild(opcion);
    });

    const etiquetaDetalle = crear('label', '', 'Detalle (opcional)');
    etiquetaDetalle.htmlFor = 'detalle-omision';
    const detalle = crear('textarea');
    detalle.id = 'detalle-omision';
    detalle.placeholder = 'Ej. Puerta con candado, personal de obra';

    const botonGuardar = crearBoton('Registrar omisión', 'btn btn-primario', () => {
      botonGuardar.disabled = true;
      registrarOmision(punto, select.value, detalle.value.trim())
        .catch(() => { botonGuardar.disabled = false; });
    });

    tarjeta.append(etiquetaMotivo, select, etiquetaDetalle, detalle, botonGuardar,
      crearBoton('Cancelar', 'btn btn-secundario', pantallaPuntos));
    estado.contenedor.appendChild(tarjeta);
  }

  function registrarOmision(punto, motivo, detalle) {
    const ahora = Date.now();
    const registro = {
      folioRondin: Rondin.nuevoFolio('R'),
      idSesion: estado.idSesion,
      idRuta: estado.ruta.idRuta,
      idPunto: punto.idPunto,
      idInspector: App.inspectorActual().idInspector,
      timestampInicio: ahora,
      timestampCierre: ahora,
      coordenadas: null,
      metodoValidacion: null,
      codigoZonaCapturado: null,
      omitido: true,
      justificacionOmision: detalle ? `${motivo}: ${detalle}` : motivo,
      respuestasChecklist: [],
      estatusSync: 'pendiente'
    };
    return guardarEnOutbox(registro, null).then(() => pantallaPuntos());
  }

  // Offline-first: siempre se guarda como 'pendiente' y después se pide el envío
  function guardarEnOutbox(rondin, ticket) {
    return DB.guardarRondinConTicket(rondin, ticket)
      .then(() => {
        estado.registrosSesion.push(rondin);
        App.actualizarPendientes();
        // No se espera: el registro ya quedó guardado y el envío puede tardar o fallar
        Sync.solicitar();
        let texto = 'Punto guardado';
        if (rondin.omitido) texto = 'Omisión registrada';
        if (ticket) texto = `Punto y ticket (${ticket.prioridad}) guardados`;
        App.notificar(texto, 'exito');
      })
      .catch((error) => {
        App.notificar(`No se pudo guardar: ${error.message}`, 'error');
        throw error;
      });
  }

  /* ---------- Pantalla 3: registro de un punto ---------- */
  function pantallaPunto(punto) {
    limpiar();
    // RN-07: la hora sale del reloj del sistema; no hay campo editable
    estado.punto = {
      punto,
      timestampInicio: Date.now(),
      posicion: null,
      metodoValidacion: null,
      codigoZonaCapturado: null,
      respuestas: {},
      ticket: { prioridad: 'media', descripcion: '', foto: null },
      dom: {}
    };

    const tarjeta = crear('div', 'tarjeta');
    const inicio = crear('p', 'texto-secundario', 'Inicio: ');
    inicio.appendChild(crear('span', 'dato-fijo', formatearHora(estado.punto.timestampInicio)));
    tarjeta.append(crear('h2', '', punto.nombrePunto), inicio);

    const dom = estado.punto.dom;
    dom.seccionUbicacion = crear('div');
    dom.seccionChecklist = crear('div');
    dom.seccionChecklist.hidden = true;
    dom.seccionTicket = crear('div');
    dom.seccionTicket.hidden = true;
    dom.motivoBloqueo = crear('p', 'texto-secundario', 'Primero verifica la ubicación.');
    dom.botonCerrar = crearBoton('Cerrar punto', 'btn btn-exito', cerrarPunto);
    dom.botonCerrar.disabled = true;

    tarjeta.append(dom.seccionUbicacion, dom.seccionChecklist, dom.seccionTicket, dom.motivoBloqueo, dom.botonCerrar,
      crearBoton('Cancelar y volver', 'btn btn-secundario', pantallaPuntos));
    estado.contenedor.appendChild(tarjeta);
    dibujarUbicacion();
  }

  /* ---------- RN-01 / RN-02: ubicación ---------- */
  function validarUbicacion(punto, contenedorEl, intento = 1) {
    if (punto.esInteriorSinGPS) return Promise.resolve({ resultado: 'plan_b', posicion: null });

    return Geo.solicitar(contenedorEl)
      .then((posicion) => {
        const evaluacion = Geocerca.evaluar(punto, posicion, intento);
        if (evaluacion.resultado === 'reintentar') {
          App.notificar(evaluacion.mensaje, 'info');
          return validarUbicacion(punto, contenedorEl, intento + 1);
        }
        return Object.assign(evaluacion, { posicion });
      })
      .catch((error) => {
        // Sin GPS en sótanos o cuartos de máquinas → Plan B (RN-02)
        if (error.codigo === 'TIMEOUT' || error.codigo === 'NO_DISPONIBLE') {
          return { resultado: 'plan_b', posicion: null, mensaje: `${error.mensaje} Captura el código de zona.` };
        }
        throw error;   // CANCELADO / DENEGADO se muestran y se puede reintentar
      });
  }

  function dibujarUbicacion(avisoPrevio) {
    const registroActual = estado.punto;
    const { punto, dom } = registroActual;
    const seccion = dom.seccionUbicacion;
    seccion.innerHTML = '';
    seccion.appendChild(crear('h3', '', '1. Ubicación'));

    if (punto.esInteriorSinGPS) {
      dibujarPlanB('Punto interior sin GPS: captura el código rotulado en el muro.');
      return;
    }
    if (avisoPrevio) seccion.appendChild(avisoPrevio);

    const contenedorGeo = crear('div');
    const boton = crearBoton(avisoPrevio ? '📍 Verificar de nuevo' : '📍 Verificar ubicación', 'btn btn-primario', () => {
      boton.disabled = true;
      validarUbicacion(punto, contenedorGeo)
        .then((evaluacion) => {
          if (estado.punto === registroActual) mostrarResultadoUbicacion(evaluacion);
        })
        .catch((error) => {
          if (estado.punto === registroActual) dibujarUbicacion(crearAviso(error.mensaje || error.message, 'error'));
        });
    });
    seccion.append(boton, contenedorGeo);
  }

  function mostrarResultadoUbicacion(evaluacion) {
    if (evaluacion.resultado === 'valido') {
      estado.punto.posicion = evaluacion.posicion;
      estado.punto.metodoValidacion = 'gps_geocerca';
      const seccion = estado.punto.dom.seccionUbicacion;
      seccion.innerHTML = '';
      seccion.append(crear('h3', '', '1. Ubicación'), crearAviso(`✓ ${evaluacion.mensaje}`, 'exito'));
      habilitarChecklist();
    } else if (evaluacion.resultado === 'plan_b') {
      dibujarPlanB(evaluacion.mensaje);
    } else {
      // fuera_de_rango: RN-01 bloquea el registro hasta acercarse
      dibujarUbicacion(crearAviso(evaluacion.mensaje, 'error'));
    }
  }

  function dibujarPlanB(motivo) {
    const { punto, dom } = estado.punto;
    const seccion = dom.seccionUbicacion;
    seccion.innerHTML = '';
    seccion.append(crear('h3', '', '1. Ubicación — Plan B'), crearAviso(motivo));

    const etiqueta = crear('label', '', 'Código de zona rotulado en el muro');
    etiqueta.htmlFor = 'codigo-zona';
    const input = crear('input');
    input.id = 'codigo-zona';
    input.autocomplete = 'off';
    input.setAttribute('autocapitalize', 'characters');
    input.placeholder = 'Ej. ABC-PB-01';
    const error = crear('p', 'texto-secundario');

    const boton = crearBoton('Validar código', 'btn btn-primario', () => {
      if (!Rondin.validarCodigoZona(punto, input.value)) {
        error.textContent = '✗ El código no coincide con el rotulado del punto.';
        return;
      }
      estado.punto.metodoValidacion = 'codigo_interior';
      estado.punto.codigoZonaCapturado = input.value.replace(/\s+/g, '').toUpperCase();
      seccion.innerHTML = '';
      seccion.append(crear('h3', '', '1. Ubicación — Plan B'), crearAviso('✓ Código de zona verificado.', 'exito'));
      habilitarChecklist();
    });
    seccion.append(etiqueta, input, error, boton);
  }

  /* ---------- RN-04: checklist ---------- */
  function habilitarChecklist() {
    estado.punto.dom.seccionChecklist.hidden = false;
    dibujarChecklist();
  }

  function respuestasComoArreglo() {
    const { punto, respuestas } = estado.punto;
    return punto.checklistItems
      .filter((item) => respuestas[item.idItem])
      .map((item) => ({ idItem: item.idItem, respuesta: respuestas[item.idItem] }));
  }

  function dibujarChecklist() {
    const { punto, dom } = estado.punto;
    const seccion = dom.seccionChecklist;
    seccion.innerHTML = '';
    dom.progresoChecklist = crear('p', 'texto-secundario');
    seccion.append(crear('h3', '', '2. Checklist'), dom.progresoChecklist);

    const opcionesPosibles = [['ok', 'OK'], ['falla', 'Falla'], ['no_aplica', 'No aplica']];
    punto.checklistItems.forEach((item) => {
      const fila = crear('div', 'item-checklist');
      const opciones = crear('div', 'opciones');
      opcionesPosibles.forEach(([valor, etiqueta]) => {
        const boton = crearBoton(etiqueta, `opcion ${valor}`, () => {
          estado.punto.respuestas[item.idItem] = valor;
          opciones.querySelectorAll('.opcion').forEach((opcion) => opcion.classList.toggle('activa', opcion === boton));
          actualizarEstadoPunto();
        });
        opciones.appendChild(boton);
      });
      fila.append(crear('p', '', item.texto), opciones);
      seccion.appendChild(fila);
    });
    actualizarEstadoPunto();
  }

  /* ---------- RN-05 / RN-06: ticket con foto ---------- */
  function ticketCompleto() {
    const { ticket } = estado.punto;
    return ticket.descripcion.trim().length >= 5 && Boolean(ticket.foto);
  }

  function dibujarTicket() {
    const { dom, ticket } = estado.punto;
    const seccion = dom.seccionTicket;
    dom.ticketDibujado = true;
    seccion.innerHTML = '';
    seccion.append(
      crear('h3', '', '3. Ticket de mantenimiento'),
      crearAviso('Se detectó al menos una falla: el ticket y la foto de evidencia son obligatorios.', 'error')
    );

    const etiquetaPrioridad = crear('label', '', 'Prioridad');
    etiquetaPrioridad.htmlFor = 'prioridad-ticket';
    const select = crear('select');
    select.id = 'prioridad-ticket';
    [['baja', 'Baja'], ['media', 'Media'], ['critica', 'Crítica']].forEach(([valor, texto]) => {
      const opcion = crear('option', '', texto);
      opcion.value = valor;
      select.appendChild(opcion);
    });
    select.value = ticket.prioridad;
    select.addEventListener('change', () => { ticket.prioridad = select.value; });

    const etiquetaDescripcion = crear('label', '', 'Descripción de la falla');
    etiquetaDescripcion.htmlFor = 'descripcion-ticket';
    const descripcion = crear('textarea');
    descripcion.id = 'descripcion-ticket';
    descripcion.placeholder = 'Qué se encontró, dónde y qué tan grave es';
    descripcion.addEventListener('input', () => {
      ticket.descripcion = descripcion.value;
      actualizarEstadoPunto();
    });

    const vistaPrevia = crear('img', 'foto-evidencia');
    vistaPrevia.alt = 'Foto de evidencia';
    vistaPrevia.hidden = true;
    const datosFoto = crear('p', 'texto-secundario');
    const contenedorCamara = crear('div');

    const botonFoto = crearBoton('📷 Tomar foto de evidencia', 'btn btn-secundario', () => {
      botonFoto.hidden = true;
      Camara.solicitar(contenedorCamara)
        .then((foto) => {
          ticket.foto = foto;
          vistaPrevia.src = foto;
          vistaPrevia.hidden = false;
          datosFoto.textContent = `Foto comprimida: ${Math.round(foto.length * 0.75 / 1024)} KB`;
          botonFoto.textContent = '🔄 Repetir foto';
        })
        .catch((error) => { datosFoto.textContent = `✗ ${error.mensaje || error.message}`; })
        .finally(() => {
          botonFoto.hidden = false;
          actualizarEstadoPunto();
        });
    });

    seccion.append(etiquetaPrioridad, select, etiquetaDescripcion, descripcion, botonFoto, contenedorCamara, vistaPrevia, datosFoto);
  }

  function crearTicket(registroPunto, folioRondin, respuestas) {
    const fallas = registroPunto.punto.checklistItems
      .filter((item) => respuestas.some((r) => r.idItem === item.idItem && r.respuesta === 'falla'))
      .map((item) => item.texto);
    return {
      folioTicket: Rondin.nuevoFolio('T'),
      folioRondinOrigen: folioRondin,
      idPunto: registroPunto.punto.idPunto,
      prioridad: registroPunto.ticket.prioridad,
      descripcionFalla: `${registroPunto.ticket.descripcion.trim()} | Ítems con falla: ${fallas.join('; ')}`,
      evidenciaFotoBase64: registroPunto.ticket.foto,
      estatusAtencion: 'abierto',
      fechaCreacion: Date.now(),
      estatusSync: 'pendiente'
    };
  }

  // Decide si se puede cerrar el punto (RN-04 y RN-05)
  function actualizarEstadoPunto() {
    if (!estado.punto) return;   // el inspector ya salió del punto
    const { punto, dom } = estado.punto;
    const respuestas = respuestasComoArreglo();
    const checklist = Rondin.checklistCompleto(punto.checklistItems, respuestas);
    const total = punto.checklistItems.length;
    dom.progresoChecklist.textContent = `${total - checklist.faltantes.length} de ${total} respondidos`;

    const necesitaTicket = Rondin.requiereTicket(respuestas);
    dom.seccionTicket.hidden = !necesitaTicket;
    if (necesitaTicket && !dom.ticketDibujado) dibujarTicket();
    const ticketListo = !necesitaTicket || ticketCompleto();

    let motivo = '';
    if (!checklist.ok) {
      motivo = `Faltan ${checklist.faltantes.length} ítem(s) por responder.`;
    } else if (!ticketListo) {
      motivo = 'Hay una falla: completa la descripción del ticket y toma la foto de evidencia.';
    }
    dom.motivoBloqueo.textContent = motivo;
    dom.botonCerrar.disabled = motivo !== '';
  }

  /* ---------- Cierre del punto ---------- */
  function cerrarPunto() {
    const registroPunto = estado.punto;
    registroPunto.dom.botonCerrar.disabled = true;
    const respuestas = respuestasComoArreglo();
    const folioRondin = Rondin.nuevoFolio('R');

    const rondin = {
      folioRondin,
      idSesion: estado.idSesion,
      idRuta: estado.ruta.idRuta,
      idPunto: registroPunto.punto.idPunto,
      idInspector: App.inspectorActual().idInspector,
      timestampInicio: registroPunto.timestampInicio,
      timestampCierre: Date.now(),   // RN-07: reloj del sistema al cerrar
      coordenadas: registroPunto.posicion
        ? { lat: registroPunto.posicion.lat, lng: registroPunto.posicion.lng, precisionMetros: registroPunto.posicion.precisionMetros }
        : null,
      metodoValidacion: registroPunto.metodoValidacion,
      codigoZonaCapturado: registroPunto.codigoZonaCapturado,
      omitido: false,
      justificacionOmision: null,
      respuestasChecklist: respuestas,
      estatusSync: 'pendiente'
    };

    const ticket = Rondin.requiereTicket(respuestas) ? crearTicket(registroPunto, folioRondin, respuestas) : null;

    return guardarEnOutbox(rondin, ticket)
      .then(() => pantallaPuntos())
      .catch(() => { registroPunto.dom.botonCerrar.disabled = false; });
  }

  /* ---------- Entrada a la vista ---------- */
  function iniciar(contenedorEl) {
    estado.contenedor = contenedorEl;
    if (!App.inspectorActual()) {
      limpiar();
      const tarjeta = crear('div', 'tarjeta');
      tarjeta.append(
        crear('h2', '', 'Rondín'),
        crearAviso('Primero elige al inspector en turno.'),
        crearBoton('Ir a Inicio', 'btn btn-primario', () => App.mostrarVista('inicio'))
      );
      estado.contenedor.appendChild(tarjeta);
      return Promise.resolve();
    }
    // Volver a la pestaña con un rondín cargado regresa a la lista de puntos
    if (estado.ruta) {
      pantallaPuntos();
      return Promise.resolve();
    }
    return pantallaRutas();
  }

  self.VistaRondin = { iniciar };
})();
