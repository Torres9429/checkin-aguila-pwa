# CheckIn Águila

PWA *offline-first* para el control de rondines de seguridad, checklists técnicos por punto de control
y tickets de mantenimiento con evidencia fotográfica. Funciona sin conexión en sótanos, cuartos de máquinas
y zonas perimetrales, y sincroniza automáticamente al volver la red.

**Demo:** https://Torres9429.github.io/checkin-aguila/

**Restricciones del proyecto:** JavaScript Vanilla (sin frameworks ni librerías de PWA o base de datos),
sin `async`/`await` (solo `new Promise`, `.then`, `.catch`, `Promise.all`) y rutas relativas `./`.

## Equipo

| Integrante | Módulo |
|---|---|
| Integrante 1 | Arquitectura base, Cache API e instalabilidad |
| Integrante 2 | Motor de persistencia (IndexedDB + Outbox) |
| Integrante 3 | Background Sync, geolocalización y cámara |
| Integrante 4 | Reglas de negocio, geocercas y panel de supervisión |

## Arquitectura

```
index.html ── css/app.css
   │
   ├─ js/db-helper.js ......... DB          IndexedDB (4 object stores)        ← también en el SW
   ├─ js/catalogos.js ......... Catalogos   ./api/*.json → IndexedDB
   ├─ js/sync-core.js ......... SyncCore    envío de pendientes                ← también en el SW
   ├─ js/sync-client.js ....... Sync        Background Sync o fallback 'online'
   ├─ js/geo-helper.js ........ Geo, PrePermiso
   ├─ js/camera-helper.js ..... Camara
   ├─ js/negocio/geocerca.js .. Geocerca    Haversine + decisión de geocerca
   ├─ js/negocio/rondin.js .... Rondin      reglas RN-03 a RN-05
   ├─ js/vistas/*.js .......... VistaRondin, VistaTablero
   └─ js/app.js ............... App         navegación, avisos, instalación

sw.js ── importScripts(db-helper, sync-core, sw-sync) + estrategias de caché
```

Cada archivo expone un solo objeto global (`self.Nombre`). `self` es `window` en la página y el propio
Service Worker dentro del SW, por eso los mismos archivos sirven en los dos lados.

<!-- I1 -->
## Instalación y estrategias de caché (Integrante 1)

### Instalación

- **Android / Chrome:** se captura `beforeinstallprompt`, se guarda el evento y se muestra un botón propio
  que llama a `prompt()`. `appinstalled` confirma la instalación.
- **iOS / Safari:** no existe `beforeinstallprompt`. Se detecta la plataforma (`userAgent` y iPadOS con
  `maxTouchPoints`) y se muestran instrucciones: *Compartir → Agregar a inicio*. El ícono sale de
  `<link rel="apple-touch-icon">`.
- `manifest.json`: `display: "standalone"`, `start_url: "./index.html"`, `scope: "./"`, íconos de 192 y 512 px.

### Estrategias de caché (`sw.js`)

| Recurso | Estrategia | Caché | Vigencia |
|---|---|---|---|
| Shell: HTML, CSS, JS, íconos | Cache First | `shell-vN` | Hasta que cambie `CACHE_VERSION` |
| `api/rutas.json`, `puntos.json`, `inspectores.json` | Cache First con TTL | `catalogos-vN` | 24 h (`x-sw-timestamp`); sin red se usa la copia vencida |
| `api/tickets.json?turno=…` | Network First | `dinamica-vN` | Máximo 30 respuestas, se borra la más antigua (FIFO) |
| `POST` y otros dominios | No se interceptan | — | — |

**TTL con `x-sw-timestamp`:** al guardar una respuesta se crea una `new Response` con las mismas cabeceras
más `x-sw-timestamp = Date.now()` (las cabeceras de una respuesta no se pueden modificar). Al leerla se compara
la edad contra el TTL.

**FIFO:** `cache.keys()` devuelve las entradas en orden de inserción; mientras haya más de 30 se borra `keys[0]`.

**Cuota:** al activar el SW se registra `navigator.storage.estimate()` (uso y cuota del origen).

<!-- I2 -->
## IndexedDB y patrón Outbox (Integrante 2)

_Pendiente._

<!-- I3 -->
## Sincronización y hardware (Integrante 3)

_Pendiente._

<!-- I4 -->
## Reglas de negocio y geocerca (Integrante 4)

_Pendiente._

## Cómo probar

1. Abrir la URL de Pages en Android (Chrome) e instalar con el botón de la app.
2. Activar el modo avión, abrir la app instalada y elegir inspector y ruta.
3. Registrar un punto exterior (geocerca), uno interior (Plan B con el código del muro) y marcar una **Falla**
   para generar el ticket con foto.
4. Cerrar la app por completo, quitar el modo avión y esperar: los registros pasan a `sincronizado`.
