# CheckIn Águila

PWA *offline-first* para el control de rondines de seguridad, checklists técnicos por punto de control
y tickets de mantenimiento con evidencia fotográfica. Funciona sin conexión en sótanos, cuartos de máquinas
y zonas perimetrales, y sincroniza automáticamente al volver la red.

**Demo:** https://torres9429.github.io/checkin-aguila-pwa/

**Restricciones del proyecto:** JavaScript Vanilla (sin frameworks ni librerías de PWA o base de datos),
sin `async`/`await` (solo `new Promise`, `.then`, `.catch`, `Promise.all`) y rutas relativas `./`.

## Equipo

| Integrante | GitHub | Módulo |
|---|---|---|
| Integrante 1 | [alexadeher](https://github.com/alexadeher) | Arquitectura base, Cache API e instalabilidad |
| Integrante 2 | [Torres9429](https://github.com/Torres9429) | Motor de persistencia (IndexedDB + Outbox) |
| Integrante 3 | [AmadorCDR](https://github.com/AmadorCDR) | Background Sync, geolocalización y cámara |
| Integrante 4 | [Antonio7347](https://github.com/Antonio7347) | Reglas de negocio, geocercas y panel de supervisión |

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

Base `checkin-aguila-db`, versión 1. Los stores e índices se crean en `onupgradeneeded`.

| Object store | Llave (`keyPath`) | Índices | Contenido |
|---|---|---|---|
| `rutas_control` | `idRuta` | — | Copia de `api/rutas.json` |
| `checklists_zona` | `idPunto` | — | Puntos de control con su checklist |
| `outbox_rondines` | `folioRondin` | `estatusSync`, `idSesion` | Registro de cada punto (`RegistroRondin`) |
| `ordenes_mantenimiento` | `folioTicket` | `estatusSync`, `folioRondinOrigen` | Tickets con foto en base64 |

**Patrón Outbox:** todo registro se guarda **primero** en IndexedDB con `estatusSync: 'pendiente'` y después
se pide la sincronización. Si no hay red el dato no se pierde; cuando se envía pasa a `'sincronizado'`.

**Estados (`estatusSync`):** `pendiente` → `sincronizado`, o `escalado` si es un ticket de prioridad
`critica`: además de enviarse, queda marcado para que la jefatura lo atienda primero (`DB.listarEscalados()`
lo consulta con el índice `estatusSync`).

**Transacciones:** cada operación es un `new Promise` que se resuelve en `tx.oncomplete` (hasta ese momento el
dato no está confirmado en disco) y se rechaza en `tx.onerror` / `tx.onabort`. El rondín y su ticket se guardan
en **una sola transacción sobre los dos stores**: o se guardan ambos o ninguno.

**Inmutabilidad (RN-07):** `DB.actualizar` lee y escribe en la misma transacción; si el registro ya está
`'sincronizado'` o `'escalado'` llama a `tx.abort()` y rechaza con `RegistroInmutable`.

**Espacio:** `QuotaExceededError` se traduce a un mensaje para el usuario y se pide almacenamiento persistente
con `navigator.storage.persist()`.

<!-- I3 -->
## Sincronización y hardware (Integrante 3)

### Background Sync

```
Guardar 'pendiente' → Sync.solicitar()
   ├─ Con SyncManager (Chrome Android): registration.sync.register('sync-checkin')
   │     └─ al volver la red, aunque la app esté cerrada: evento 'sync' en el SW
   │          └─ SyncCore.sincronizarTodo() → postMessage SYNC_COMPLETADO → la página se actualiza
   ├─ Si register() falla: postMessage SINCRONIZAR_AHORA al SW que controla la página
   └─ Sin SyncManager (Safari / iOS): se envía desde la página con el evento 'online'
         y al abrir la app si quedaron pendientes
```

`sincronizarTodo()` envía los dos stores en paralelo con
`Promise.all([enviar('outbox_rondines'), enviar('ordenes_mantenimiento')])`. Cada registro tiene su propio
`catch`: los que sí se enviaron quedan sincronizados y los que fallaron siguen pendientes. Si quedó alguno, el
SW rechaza la promesa de `waitUntil` para que el navegador reintente.

### Comunicación bidireccional con `postMessage`

- **SW → página:** al terminar un envío, `clients.matchAll()` + `postMessage` con `SYNC_COMPLETADO` o
  `SYNC_ERROR`; la página actualiza el contador y las etiquetas.
- **Página → SW:** si `sync.register()` falla pero hay un SW controlando la página,
  `navigator.serviceWorker.controller.postMessage({ tipo: 'SINCRONIZAR_AHORA' })`; el SW envía y responde por
  el mismo canal.

### Pre-permisos y sensores

- Ningún sensor se activa al abrir la app. Antes de `getCurrentPosition()` o `getUserMedia()` se muestra una
  tarjeta que explica para qué se usa; el permiso nativo solo se pide si el usuario acepta.
- **Ubicación:** `enableHighAccuracy: true`, `timeout: 15000`, `maximumAge: 0`. Errores 1/2/3 →
  `DENEGADO` / `NO_DISPONIBLE` / `TIMEOUT`.
- **Cámara:** cámara trasera en `<video autoplay playsinline muted>`; la foto se dibuja en un `<canvas>` de
  800 px de ancho máximo y se exporta como JPEG 0.7 (RN-06). Después se llama a `track.stop()`.
- **iOS:** la PWA instalada y Safari no comparten permisos; la app instalada vuelve a pedirlos.

<!-- I4 -->
## Reglas de negocio y geocerca (Integrante 4)

### Fórmula de Haversine

$$a = \sin^2\left(\frac{\Delta\varphi}{2}\right) + \cos\varphi_1 \cos\varphi_2 \sin^2\left(\frac{\Delta\lambda}{2}\right)$$

$$d = 2R \cdot \operatorname{atan2}\left(\sqrt{a}, \sqrt{1-a}\right), \quad R = 6\,371\,000\ \text{m}$$

```js
function distanciaMetros(lat1, lng1, lat2, lng2) {
  const dLat = aRadianes(lat2 - lat1);
  const dLng = aRadianes(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(aRadianes(lat1)) * Math.cos(aRadianes(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return RADIO_TIERRA_METROS * c;
}
```

### Decisión de geocerca (`Geocerca.evaluar`)

| Condición | Resultado |
|---|---|
| Punto interior (`esInteriorSinGPS`) o precisión > 100 m o GPS en `TIMEOUT` | **Plan B**: capturar el `codigoZona` rotulado en el muro (RN-02) |
| Precisión entre 41 y 100 m | Se pide otra lectura; al segundo intento, Plan B |
| Precisión ≤ 40 m y distancia > radio | **Bloqueado**: "Estás X m fuera del rango" (RN-01) |
| Precisión ≤ 40 m y distancia ≤ radio | Válido |

`coords.accuracy` es el radio en metros donde está la posición real con 68 % de confianza: con más de 40 m
la distancia calculada no es confiable para decidir si alguien está dentro de 50 m.

### Reglas

| Regla | Dónde |
|---|---|
| RN-01 Geocerca | `Geocerca.evaluar` |
| RN-02 Plan B | `Geocerca.evaluar` + `Rondin.validarCodigoZona` |
| RN-03 Orden de la ruta | `Rondin.puedeIniciarPunto` (un punto omitido con justificación cuenta como registrado) |
| RN-04 Checklist completo | `Rondin.checklistCompleto` |
| RN-05 Ticket + foto ante falla | `Rondin.requiereTicket` + vista del rondín |
| RN-06 Compresión | `Camara.comprimir` (800 px, JPEG 0.7) |
| RN-07 Hora del sistema e inmutabilidad | `Date.now()` sin campos editables + `DB.actualizar` |

El tablero calcula el cumplimiento por ruta y turno con los registros de hoy en IndexedDB y muestra los
tickets locales (con etiqueta pendiente/sincronizado/escalado) y el historial del servidor.

## Cómo probar

1. Abrir la URL de Pages en Android (Chrome) e instalar con el botón de la app.
2. Activar el modo avión, abrir la app instalada y elegir inspector y ruta.
3. Registrar un punto exterior (geocerca), uno interior (Plan B con el código del muro) y marcar una **Falla**
   para generar el ticket con foto.
4. Cerrar la app por completo, quitar el modo avión y esperar: los registros pasan a `sincronizado` y el ticket
   de prioridad `critica` a `escalado`.
5. En DevTools → Application revisar *Manifest*, *Service Workers*, *Cache Storage* e
   *IndexedDB* (`checkin-aguila-db`).
6. En iOS: abrir en Safari, *Compartir → Agregar a inicio* y repetir los pasos 2 a 4 (el envío se hace al
   volver la red con la app abierta).
