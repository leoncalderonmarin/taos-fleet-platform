# Arquitectura

## Componentes

```
                         ┌──────────────────────────────────────────────┐
                         │              server.js (raíz)                │
   Tramas GPS            │  Express · WhatsApp (whatsapp-web.js) · cron │
  ─────────────────────► │                                              │
   POST /api/gps         │  · Reporte matutino 5:30 a. m. (IA: Claude)  │
                         │  · Registro de grupos de WhatsApp            │
   Operadores            │  · /grupos, /novedades, /api/reporte-*       │
  ─────────────────────► │                                              │
   Panel web / WhatsApp  │        │ require('./flota')                  │
                         └────────┼─────────────────────────────────────┘
                                  ▼
                         ┌──────────────────────────────────────────────┐
                         │        Módulo de flota (src/flota/)          │
                         │                                              │
                         │  rutas.js ..... rutas /flota y /flota/admin, │
                         │                 tablero, formularios, CSV,   │
                         │                 alerta diaria 8:00 a. m.     │
                         │  semaforos.js . funciones puras de estado    │
                         │                 (fechas, servicios, daños)   │
                         │  vistas.js .... HTML, estilos y campos       │
                         │  datos.js ..... carga/guardado del JSON      │
                         └────────┬─────────────────────────────────────┘
                                  ▼
                         taos-flota.json  (disco persistente)

   Capa transversal: src/seguridad/  (validación de entradas, adaptadores
   de canal, escape de salidas, tokens en tiempo constante, tasa límite)
```

## Flujo GPS → API → panel / WhatsApp

1. **Captura:** cada unidad envía su posición a `POST /api/gps`
   (`{ device, latitude, longitude, timestamp }`). El adaptador
   `seguridad.entradas.desdeTramaGPS` valida dispositivo y rangos de
   coordenadas antes de aceptar la trama (ver `docs/seguridad.md`).
2. **Estado en memoria:** la última posición de cada unidad queda en el
   servidor y se consulta en `GET /api/unidades`.
3. **Panel:** el tablero de flota (`/flota`, solo lectura con `VISOR_TOKEN`
   o `ADMIN_TOKEN`) y la administración (`/flota/admin`, solo `ADMIN_TOKEN`)
   los dibuja `src/flota/rutas.js` con las vistas de `src/flota/vistas.js`.
4. **Semáforos:** `src/flota/semaforos.js` evalúa documentos, servicios por
   km/fecha y daños de cada unidad y produce el nivel 🟢🟡🔴⚪ del tablero.
5. **WhatsApp (salida):**
   - 5:20 a. m. se generan las «novedades» del día (búsqueda con IA).
   - 5:30 a. m. se envía el **reporte matutino** de tráfico al destino
     configurado (`WHATSAPP_REPORTE_DESTINO`).
   - 8:00 a. m. el módulo de flota envía su **alerta diaria** solo si hay
     semáforos en 🟡 o 🔴.
6. **Persistencia:** grupos detectados y novedades se guardan en
   `taos-datos.json`; operadores, vehículos, kilometraje, bitácora y
   gastos en `taos-flota.json`. Ambos con escritura atómica
   (temporal + renombre) dentro de `WWEBJS_DATA_PATH`.

## Tareas programadas (node-cron)

| Hora (America/Mexico_City) | Tarea | Dónde |
| :--- | :--- | :--- |
| 5:20 a. m. | Generar novedades del día con IA | `server.js` |
| 5:30 a. m. | Enviar reporte matutino por WhatsApp | `server.js` |
| 8:00 a. m. | Alerta de flota si hay 🟡/🔴 | `src/flota/rutas.js` |

## Despliegue

Pensado para **Render**: `apt.toml` y `.puppeteerrc.cjs` preparan el
Chromium que `whatsapp-web.js` necesita; la sesión de WhatsApp y los JSON
viven en el disco persistente (`WWEBJS_DATA_PATH`) para sobrevivir a los
reinicios sin re-vincular el teléfono.
