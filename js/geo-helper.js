/* =========================================================
   geo-helper.js — Pre-permiso y geolocalización
   Ningún sensor se activa al abrir la app: la ubicación solo se pide
   cuando el inspector pulsa "Verificar ubicación" y acepta la tarjeta.
   ========================================================= */

/* ---------- Tarjeta de pre-permiso (la usan Geo y Camara) ---------- */
// Explica para qué se usa el sensor ANTES del cuadro nativo del navegador.
// Si el usuario niega el cuadro nativo por sorpresa, el bloqueo puede ser permanente.
function mostrarPrePermiso(contenedorEl, { titulo, texto, puntos = [], textoAceptar }) {
    return new Promise((resolve) => {
        const tarjeta = document.createElement('div');
        tarjeta.className = 'aviso';

        const encabezado = document.createElement('strong');
        encabezado.textContent = titulo;
        const parrafo = document.createElement('p');
        parrafo.textContent = texto;
        tarjeta.append(encabezado, parrafo);

        if (puntos.length > 0) {
            const lista = document.createElement('ul');
            puntos.forEach((textoPunto) => {
                const li = document.createElement('li');
                li.textContent = textoPunto;
                lista.appendChild(li);
            });
            tarjeta.appendChild(lista);
        }

        const nota = document.createElement('p');
        nota.className = 'texto-secundario';
        nota.textContent = 'A continuación tu navegador mostrará su propio cuadro de permiso.';

        const fila = document.createElement('div');
        fila.className = 'fila-botones';
        const btnNo = document.createElement('button');
        btnNo.type = 'button';
        btnNo.className = 'btn btn-secundario';
        btnNo.textContent = 'Ahora no';
        const btnSi = document.createElement('button');
        btnSi.type = 'button';
        btnSi.className = 'btn btn-primario';
        btnSi.textContent = textoAceptar;
        fila.append(btnNo, btnSi);

        tarjeta.append(nota, fila);
        contenedorEl.appendChild(tarjeta);
        tarjeta.scrollIntoView({ behavior: 'smooth', block: 'center' });

        const cerrar = (acepto) => {
            tarjeta.remove();
            resolve(acepto);
        };
        btnNo.addEventListener('click', () => cerrar(false), { once: true });
        btnSi.addEventListener('click', () => cerrar(true), { once: true });
    });
}

self.PrePermiso = { mostrar: mostrarPrePermiso };

/* ---------- Geolocalización ---------- */
const CODIGOS_ERROR_GEO = { 1: 'DENEGADO', 2: 'NO_DISPONIBLE', 3: 'TIMEOUT' };
const MENSAJES_ERROR_GEO = {
    DENEGADO: 'Permiso de ubicación denegado. Actívalo en los ajustes del navegador (Permisos del sitio → Ubicación) y vuelve a intentar.',
    NO_DISPONIBLE: 'El dispositivo no pudo calcular la ubicación.',
    TIMEOUT: 'El GPS tardó demasiado en responder.',
    NO_SOPORTADO: 'Este navegador no tiene geolocalización.',
    CANCELADO: 'No se autorizó el uso de la ubicación.'
};
const OPCIONES_GPS = { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 };

let ubicacionExplicada = false;   // la tarjeta se muestra una vez por sesión

function errorGeo(codigo, detalle) {
    return { codigo, mensaje: MENSAJES_ERROR_GEO[codigo], detalle: detalle || '' };
}

// getCurrentPosition usa callbacks: se envuelve en una Promesa
function obtenerPosicion() {
    return new Promise((resolve, reject) => {
        if (!('geolocation' in navigator)) {
            reject(errorGeo('NO_SOPORTADO'));
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (posicion) => {
                const resultado = {
                    lat: posicion.coords.latitude,
                    lng: posicion.coords.longitude,
                    // accuracy: radio en metros donde está la posición real (68 % de confianza)
                    precisionMetros: Math.round(posicion.coords.accuracy),
                    timestamp: posicion.timestamp
                };
                console.log(`[Geo] ${resultado.lat.toFixed(6)}, ${resultado.lng.toFixed(6)} ±${resultado.precisionMetros} m`);
                resolve(resultado);
            },
            (error) => reject(errorGeo(CODIGOS_ERROR_GEO[error.code] || 'NO_DISPONIBLE', error.message)),
            OPCIONES_GPS
        );
    });
}

function solicitarUbicacion(contenedorEl) {
    const explicar = ubicacionExplicada
        ? Promise.resolve(true)
        : mostrarPrePermiso(contenedorEl, {
            titulo: '📍 Verificación de ubicación',
            texto: 'Para confirmar que estás físicamente en el punto de control, CheckIn Águila necesita tu ubicación en este momento.',
            puntos: [
                'Se toma una sola lectura al validar el punto.',
                'No se rastrea tu recorrido.',
                'Si no hay GPS (sótanos, cuartos de máquinas) usarás el código de zona.'
            ],
            textoAceptar: 'Permitir ubicación'
        });

    return explicar.then((acepto) => {
        if (!acepto) throw errorGeo('CANCELADO');
        ubicacionExplicada = true;

        const estado = document.createElement('p');
        estado.className = 'texto-secundario';
        estado.textContent = '📡 Obteniendo ubicación…';
        contenedorEl.appendChild(estado);

        return obtenerPosicion().finally(() => estado.remove());
    });
}

function calidadSenal(precisionMetros) {
    if (precisionMetros <= 40) return 'buena';
    if (precisionMetros <= 100) return 'regular';
    return 'mala';
}

self.Geo = { solicitar: solicitarUbicacion, calidadSenal };
