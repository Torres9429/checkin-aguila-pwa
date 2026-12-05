/* =========================================================
   camera-helper.js — Evidencia fotográfica
   Pre-permiso → cámara trasera → Capturar → compresión 800 px / JPEG 0.7
   track.stop(). Usa PrePermiso de geo-helper.js (se carga antes).
   ========================================================= */

const MENSAJES_ERROR_CAMARA = {
    DENEGADO: 'Permiso de cámara denegado. Actívalo en los ajustes del navegador (Permisos del sitio → Cámara) y vuelve a intentar.',
    SIN_CAMARA: 'No se encontró una cámara en este dispositivo.',
    OCUPADA: 'La cámara está ocupada por otra app o no se liberó. Ciérrala e intenta de nuevo.',
    NO_SOPORTADO: 'Este navegador no permite usar la cámara (se requiere HTTPS).',
    CANCELADO: 'Se canceló la captura.',
    INTERRUMPIDA: 'La cámara se apagó porque la app pasó a segundo plano.'
};

let camaraExplicada = false;     // la tarjeta se muestra una vez por sesión
let streamActivo = null;         // MediaStream encendido (null = apagada)
let interrumpirCaptura = null;   // rechaza la captura en curso si la app se oculta

function errorCamara(codigo, detalle) {
    return { codigo, mensaje: MENSAJES_ERROR_CAMARA[codigo] || detalle, detalle: detalle || '' };
}

// error.name de getUserMedia → código del contrato
function traducirErrorCamara(error) {
    if (error && error.codigo) return error;   // ya viene traducido
    const nombre = error && error.name;
    if (nombre === 'NotAllowedError' || nombre === 'SecurityError') return errorCamara('DENEGADO', error.message);
    if (nombre === 'NotFoundError' || nombre === 'OverconstrainedError') return errorCamara('SIN_CAMARA', error.message);
    if (nombre === 'NotReadableError' || nombre === 'AbortError') return errorCamara('OCUPADA', error.message);
    return errorCamara('NO_SOPORTADO', error && error.message);
}

// Libera el hardware. Sin esto el sensor sigue ocupado (y el indicador de cámara encendido)
function detenerCamara() {
    if (streamActivo) {
        streamActivo.getTracks().forEach((track) => track.stop());
        streamActivo = null;
        console.log('[Camara] Sensor liberado (track.stop)');
    }
}

function crearBotonCamara(texto, clase) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = clase;
    boton.textContent = texto;
    return boton;
}

// videoWidth vale 0 hasta que llega el primer cuadro
function esperarVideoListo(video) {
    return new Promise((resolve) => {
        if (video.videoWidth > 0) {
            resolve();
            return;
        }
        video.addEventListener('loadedmetadata', () => resolve(), { once: true });
    });
}

function encenderCamara(contenedorEl) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return Promise.reject(errorCamara('NO_SOPORTADO'));
    }

    const envoltura = document.createElement('div');
    const marco = document.createElement('div');
    marco.className = 'marco-video';
    const video = document.createElement('video');
    // playsinline + muted: en iOS evita que el video se abra en pantalla completa
    video.setAttribute('autoplay', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.muted = true;
    marco.appendChild(video);

    const fila = document.createElement('div');
    fila.className = 'fila-botones';
    const btnCancelar = crearBotonCamara('Cancelar', 'btn btn-secundario');
    const btnCapturar = crearBotonCamara('📸 Capturar', 'btn btn-primario');
    btnCapturar.disabled = true;
    fila.append(btnCancelar, btnCapturar);

    envoltura.append(marco, fila);
    contenedorEl.appendChild(envoltura);

    const restricciones = { video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false };

    return navigator.mediaDevices.getUserMedia(restricciones)
        .then((stream) => {
            streamActivo = stream;
            video.srcObject = stream;
            return video.play().catch(() => { /* autoplay ya lo maneja */ })
                .then(() => esperarVideoListo(video));
        })
        .then(() => {
            btnCapturar.disabled = false;
            return { video, envoltura, btnCapturar, btnCancelar };
        })
        .catch((error) => {
            detenerCamara();
            envoltura.remove();
            throw traducirErrorCamara(error);
        });
}

// Se resuelve con el clic en Capturar; se rechaza con Cancelar o si la app se oculta
function esperarCaptura(camara) {
    return new Promise((resolve, reject) => {
        interrumpirCaptura = () => reject(errorCamara('INTERRUMPIDA'));
        camara.btnCapturar.addEventListener('click', () => resolve(camara.video), { once: true });
        camara.btnCancelar.addEventListener('click', () => reject(errorCamara('CANCELADO')), { once: true });
    });
}

// RN-06: canvas oculto, ancho máximo 800 px, JPEG calidad 0.7
function comprimir(fuente, anchoMax = 800, calidad = 0.7) {
    return new Promise((resolve, reject) => {
        const anchoOriginal = fuente.videoWidth || fuente.naturalWidth || fuente.width;
        const altoOriginal = fuente.videoHeight || fuente.naturalHeight || fuente.height;
        if (!anchoOriginal || !altoOriginal) {
            reject(new Error('La cámara todavía no entrega imagen'));
            return;
        }

        const escala = Math.min(1, anchoMax / anchoOriginal);   // nunca se agranda
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(anchoOriginal * escala);
        canvas.height = Math.round(altoOriginal * escala);
        canvas.getContext('2d').drawImage(fuente, 0, 0, canvas.width, canvas.height);

        const dataURL = canvas.toDataURL('image/jpeg', calidad);
        const kb = Math.round(dataURL.length * 0.75 / 1024);   // base64 ocupa ~4/3 del binario
        console.log(`[Camara] Foto ${canvas.width}x${canvas.height} · ${kb} KB`);
        resolve(dataURL);
    });
}

function solicitarFoto(contenedorEl) {
    const explicar = camaraExplicada
        ? Promise.resolve(true)
        : PrePermiso.mostrar(contenedorEl, {
            titulo: '📷 Evidencia de la falla',
            texto: 'Se encenderá la cámara trasera solo para tomar 1 foto del hallazgo.',
            puntos: [
                'La foto se comprime y se guarda en este dispositivo.',
                'Se envía junto con el ticket de mantenimiento.',
                'La cámara se apaga en cuanto tomas la foto.'
            ],
            textoAceptar: 'Encender cámara'
        });

    let camara = null;
    return explicar
        .then((acepto) => {
            if (!acepto) throw errorCamara('CANCELADO');
            camaraExplicada = true;
            return encenderCamara(contenedorEl);
        })
        .then((camaraEncendida) => {
            camara = camaraEncendida;
            return esperarCaptura(camara);
        })
        .then((video) => comprimir(video))   // se comprime ANTES de apagar: necesita el cuadro actual
        .finally(() => {
            detenerCamara();
            interrumpirCaptura = null;
            if (camara) camara.envoltura.remove();
        });
}

// Si la app pasa a segundo plano no se deja el sensor encendido
document.addEventListener('visibilitychange', () => {
    if (document.hidden && streamActivo) {
        detenerCamara();
        if (interrumpirCaptura) interrumpirCaptura();
    }
});

self.Camara = { solicitar: solicitarFoto, comprimir };