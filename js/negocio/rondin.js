/* =========================================================
   rondin.js — Reglas de negocio del recorrido
   Funciones puras (sin DOM ni IndexedDB) para validar orden,
   checklists, tickets obligatorios, códigos de zona y turnos.
   ========================================================= */

const MOTIVOS_OMISION = ['Acceso bloqueado', 'Área restringida'];

// 'R-1733300000000-a1b2c'. Único por dispositivo: evita duplicados al reenviar.
function nuevoFolio(prefijo) {
  return `${prefijo}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// RN-03: no se puede registrar un punto si alguno anterior de la ruta sigue sin
// registrarse ni justificarse en la sesión actual
function puedeIniciarPunto(puntosOrdenados, registrosSesion, idPunto) {
  const registrados = new Set(registrosSesion.map((registro) => registro.idPunto));

  if (registrados.has(idPunto)) {
    return { ok: false, idPuntoPendiente: null, mensaje: 'Este punto ya se registró en este rondín.' };
  }

  const indice = puntosOrdenados.indexOf(idPunto);
  for (let i = 0; i < indice; i++) {
    if (!registrados.has(puntosOrdenados[i])) {
      return {
        ok: false,
        idPuntoPendiente: puntosOrdenados[i],
        mensaje: `Primero registra el punto ${puntosOrdenados[i]} o justifica por qué no se pudo acceder.`
      };
    }
  }
  return { ok: true, idPuntoPendiente: null, mensaje: '' };
}

// RN-04: todos los ítems deben tener respuesta (ok / falla / no_aplica)
function checklistCompleto(items, respuestas) {
  const respondidos = new Set(respuestas.map((respuesta) => respuesta.idItem));
  const faltantes = items
    .filter((item) => !respondidos.has(item.idItem))
    .map((item) => item.idItem);
  return { ok: faltantes.length === 0, faltantes };
}

// RN-05: con una sola falla se exige ticket + foto
function requiereTicket(respuestas) {
  return respuestas.some((respuesta) => respuesta.respuesta === 'falla');
}

// RN-02 (Plan B): sin importar mayúsculas ni espacios
function validarCodigoZona(punto, textoCapturado) {
  const normalizar = (texto) => String(texto || '').replace(/\s+/g, '').toUpperCase();
  return normalizar(textoCapturado) !== '' && normalizar(textoCapturado) === normalizar(punto.codigoZona);
}

// 06–14 matutino · 14–22 vespertino · 22–06 nocturno
function turnoDeHora(timestamp) {
  const hora = new Date(timestamp).getHours();
  if (hora >= 6 && hora < 14) return 'matutino';
  if (hora >= 14 && hora < 22) return 'vespertino';
  return 'nocturno';
}

self.Rondin = {
  MOTIVOS_OMISION,
  nuevoFolio,
  puedeIniciarPunto,
  checklistCompleto,
  requiereTicket,
  validarCodigoZona,
  turnoDeHora
};
