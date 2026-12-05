/* =========================================================
    CheckIn Águila — app.js 
    Arranca la app: registra el SW, navega entre vistas y avisa al usuario.
   ========================================================= */

const VISTAS = ['inicio', 'rondin', 'tablero'];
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

    // Las vistas de I4 se dibujan dentro de su contenedor cada vez que se entra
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

self.App = {
    mostrarVista,
    notificar,
    inspectorActual: () => inspectorSeleccionado
};

/* ---------- Service Worker ---------- */
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { scope: './' })
        .then((registro) => console.log('[App] SW registrado. Scope:', registro.scope))
        .catch((error) => console.error('[App] Error al registrar el SW:', error));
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

/* ---------- Pantalla de inicio ---------- */
document.querySelectorAll('.btn-nav').forEach((boton) => {
    boton.addEventListener('click', () => mostrarVista(boton.dataset.vista));
});

document.getElementById('select-inspector').addEventListener('change', (event) => {
    inspectorSeleccionado = inspectoresCargados.find((i) => i.idInspector === event.target.value) || null;
});

document.getElementById('btn-iniciar-rondin').addEventListener('click', () => {
    if (!inspectorSeleccionado) {
        notificar('Elige primero al inspector en turno.', 'error');
        return;
    }
    mostrarVista('rondin');
});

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
        })
        .catch((error) => {
        console.error('[App] No se pudieron cargar los catálogos:', error);
        notificar('No se pudieron cargar los catálogos.', 'error');
        });
}

actualizarIndicadorRed();
llenarInspectores();
mostrarVista('inicio');