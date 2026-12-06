/* =========================================================
    CheckIn Águila — app.js
    Arranca la app: registra el SW, navega entre vistas, avisa al
    usuario, muestra pendientes y maneja la instalación.
   ========================================================= */

const VISTAS = ['inicio', 'rondin', 'tablero'];
const CLAVE_INSPECTOR = 'checkin-inspector';
let inspectorSeleccionado = null;
let inspectoresCargados = [];
let temporizadorAviso = null;

/* ---------- Navegación entre vistas ---------- */
function mostrarVista(nombre) {
    VISTAS.forEach((vista) => {
        document.getElementById(`vista-${vista}`).hidden = vista !== nombre;
    });
    document.querySelectorAll('.btn-nav').forEach((boton) => {
        boton.classList.toggle('activo', boton.dataset.vista === nombre);
    });

    // Las vistas se dibujan dentro de su contenedor cada vez que se entra
    if (nombre === 'rondin') {
        VistaRondin.iniciar(document.getElementById('contenedor-rondin'));
    } else if (nombre === 'tablero') {
        VistaTablero.iniciar(document.getElementById('contenedor-tablero'));
    }
}

/* ---------- Aviso temporal ---------- */
function notificar(texto, tipo = 'info') {
    const aviso = document.getElementById('aviso-app');
    aviso.textContent = texto;
    aviso.className = `toast toast-${tipo}`;
    aviso.hidden = false;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => { aviso.hidden = true; }, 3500);
}

/* ---------- Contador de registros por enviar ---------- */
// Lee los pendientes de los dos stores en paralelo
function actualizarContadorPendientes() {
    return Promise.all([
        DB.listarPendientes(DB.STORES.RONDINES),
        DB.listarPendientes(DB.STORES.TICKETS)
    ])
        .then(([rondines, tickets]) => {
        const total = rondines.length + tickets.length;
        const badge = document.getElementById('badge-pendientes');
        badge.textContent = `${total} por enviar`;
        badge.hidden = total === 0;
        return total;
        })
        .catch((error) => console.error('[App] No se pudieron contar los pendientes:', error));
}

self.App = {
    mostrarVista,
    notificar,
    inspectorActual: () => inspectorSeleccionado,
    actualizarPendientes: actualizarContadorPendientes
};

/* ---------- Service Worker ---------- */
if ('serviceWorker' in navigator) {
    // Si ya había un SW controlando la página, un cambio de controlador significa versión nueva
    const habiaControlador = Boolean(navigator.serviceWorker.controller);

    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { scope: './' })
        .then((registro) => console.log('[App] SW registrado. Scope:', registro.scope))
        .catch((error) => console.error('[App] Error al registrar el SW:', error));
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (habiaControlador) {
        notificar('Se instaló una versión nueva. Cierra y vuelve a abrir la app.', 'info');
        }
    });
}

/* ---------- Indicador de red ---------- */
function actualizarIndicadorRed() {
    const badge = document.getElementById('badge-red');
    badge.textContent = navigator.onLine ? 'En línea' : 'Sin conexión';
    badge.className = navigator.onLine ? 'badge online' : 'badge offline';
}
window.addEventListener('online', actualizarIndicadorRed);
window.addEventListener('offline', actualizarIndicadorRed);

/* ---------- Sincronización ---------- */
// Sync: avisa aquí cada vez que termina un envío, venga del SW o del fallback
Sync.alSincronizar((resultado) => {
    actualizarContadorPendientes();
    if (resultado.error) {
        console.warn('[App] La sincronización falló, se reintentará:', resultado.error);
        return;
    }
    const enviados = (resultado.rondines || 0) + (resultado.tickets || 0);
    if (enviados > 0) {
        notificar(`Sincronizados: ${resultado.rondines} punto(s) y ${resultado.tickets} ticket(s)`, 'exito');
    }
    if (resultado.fallidos > 0) {
        notificar(`${resultado.fallidos} registro(s) no se pudieron enviar; se reintentará`, 'error');
    }
});

/* ---------- Pantalla de inicio ---------- */
document.querySelectorAll('.btn-nav').forEach((boton) => {
    boton.addEventListener('click', () => mostrarVista(boton.dataset.vista));
});

document.getElementById('select-inspector').addEventListener('change', (event) => {
    inspectorSeleccionado = inspectoresCargados.find((i) => i.idInspector === event.target.value) || null;
    // Se recuerda para que al reabrir la app no haya que elegirlo otra vez
    if (inspectorSeleccionado) {
        localStorage.setItem(CLAVE_INSPECTOR, inspectorSeleccionado.idInspector);
    } else {
        localStorage.removeItem(CLAVE_INSPECTOR);
    }
});

document.getElementById('btn-iniciar-rondin').addEventListener('click', () => {
    if (!inspectorSeleccionado) {
        notificar('Elige primero al inspector en turno.', 'error');
        return;
    }
    mostrarVista('rondin');
});

function mostrarTurno() {
    document.getElementById('texto-turno').textContent = `Turno actual: ${Rondin.turnoDeHora(Date.now())}`;
}

function llenarInspectores() {
    return Catalogos.cargar()
        .then(({ inspectores }) => {
        inspectoresCargados = inspectores;
        const select = document.getElementById('select-inspector');
        select.innerHTML = '';
        const opcionVacia = document.createElement('option');
        opcionVacia.value = '';
        opcionVacia.textContent = 'Selecciona…';
        select.appendChild(opcionVacia);
        inspectores.forEach((inspector) => {
            const opcion = document.createElement('option');
            opcion.value = inspector.idInspector;
            opcion.textContent = `${inspector.nombreCompleto} (${inspector.rol})`;
            select.appendChild(opcion);
        });

        const guardado = localStorage.getItem(CLAVE_INSPECTOR);
        inspectorSeleccionado = inspectores.find((i) => i.idInspector === guardado) || null;
        if (inspectorSeleccionado) select.value = inspectorSeleccionado.idInspector;
        })
        .catch((error) => {
        console.error('[App] No se pudieron cargar los catálogos:', error);
        notificar('No se pudieron cargar los catálogos.', 'error');
        });
}

/* =========================================================
    Instalación
   ========================================================= */
let eventoInstalacionDiferido = null;
const btnInstalar = document.getElementById('btn-instalar');
const estadoInstalacion = document.getElementById('estado-instalacion');

// Android / Chrome: el navegador avisa que se puede instalar (HTTPS + SW + manifest válido)
window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();               // evita el mini-banner automático
    eventoInstalacionDiferido = event;    // se guarda para lanzarlo desde nuestro botón
    btnInstalar.hidden = false;
    estadoInstalacion.textContent = 'Puedes instalar esta app en tu dispositivo.';
});

btnInstalar.addEventListener('click', () => {
    if (!eventoInstalacionDiferido) return;
    eventoInstalacionDiferido.prompt();
    eventoInstalacionDiferido.userChoice
        .then((resultado) => {
        estadoInstalacion.textContent = resultado.outcome === 'accepted'
            ? 'Instalando… búscala en tu pantalla de inicio.'
            : 'Instalación cancelada. Puedes intentarlo de nuevo.';
        })
        .catch((error) => console.error('[App] Error en la instalación:', error))
        .finally(() => {
        eventoInstalacionDiferido = null;  // el evento solo se puede usar una vez
        btnInstalar.hidden = true;
        });
});

window.addEventListener('appinstalled', () => {
    btnInstalar.hidden = true;
    eventoInstalacionDiferido = null;
    estadoInstalacion.textContent = '✅ App instalada correctamente.';
});

// iPadOS 13+ dice ser "MacIntel", pero a diferencia de una Mac tiene pantalla táctil
function esIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

// navigator.standalone solo existe en iOS; display-mode es el estándar
function estaInstalada() {
    return window.navigator.standalone === true ||
            window.matchMedia('(display-mode: standalone)').matches;
}

// Safari nunca dispara beforeinstallprompt: en iPhone se muestran instrucciones manuales
    function verificarEntornoIOS() {
    if (estaInstalada()) {
        estadoInstalacion.textContent = '✅ Ejecutándose como app instalada.';
        return;
    }
    if (esIOS()) {
        document.getElementById('instrucciones-ios').hidden = false;
        estadoInstalacion.textContent = 'En iPhone la instalación se hace desde el menú de Safari.';
    } else if (!eventoInstalacionDiferido) {
        estadoInstalacion.textContent = 'Si no aparece el botón, usa el menú del navegador → "Instalar app".';
    }
}

verificarEntornoIOS();

/* ---------- Arranque ---------- */
actualizarIndicadorRed();
mostrarTurno();
llenarInspectores();
actualizarContadorPendientes();
mostrarVista('inicio');
