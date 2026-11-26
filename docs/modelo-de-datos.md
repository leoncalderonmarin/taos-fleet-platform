# Modelo de datos (versión 2)

Los datos de la flota viven en un único archivo JSON (`taos-flota.json`)
dentro del disco persistente (ver `WWEBJS_DATA_PATH`). La carga, la
migración automática desde la versión 1 y el guardado atómico (archivo
temporal + renombre) están en `src/flota/datos.js`.

El texto siguiente es **íntegro** del comentario de cabecera del `flota.js`
original (líneas 1 a 28, hoy en `legacy/flota.js`):

```
// =============================================================================
// Módulo de Control de Flota TAOS (fase 1)
// Operadores · Vehículos · Documentos · Kilometraje · Servicios · Gastos · Semáforos
//
// Se conecta desde server.js con:  require('./flota')({ app, cron, ... })
// Los datos se guardan en un archivo JSON dentro del disco persistente de Render.
//
// MODELO DE DATOS (versión 2)           relaciones: -> = «pertenece a» (por id)
//
//  operadores   { id, nombre, apellido1, apellido2, edad,
//                 domicilio{calle,numero,colonia,cp,estado}, celular, celularAlterno,
//                 licencia{numero,vigencia} }
//  vehiculos    { id, propietario('TAOS'|'Operador'), operadorId->operadores, marca, modelo, version,
//                 anio, placas(única), modificaciones, hojalateria,
//                 documentos{tarjeta,verificacion,seguro{vigencia,aseguradora,poliza}},
//                 agencia{va,agencia,garantiaKm,garantiaFecha},
//                 km{valor,fecha}  <- instantánea del último registro de kilometraje,
//                 servicios[{id,nombre,intervaloKm,intervaloMeses,ultimoKm,ultimaFecha,fuente}],
//                 danios[{id,tipo,descripcion,reportado,ingreso,salida}] }
//  kilometraje  [{ id, vehiculoId->vehiculos, fecha(AAAA-MM-DD), km, fuente, operadorId, nota }]
//                 un registro por unidad y por día (si se vuelve a capturar el mismo día, se reemplaza)
//  mantenimientos (bitácora) [{ id, vehiculoId->vehiculos, fecha, tipo('preventivo'|'correctivo'), km,
//                 descripcion, servicioIds[]->vehiculos.servicios, proveedor, enAgencia,
//                 refacciones, manoObra, total, folio, facturaTaos, notas }]
//  gastos       [{ id, fecha, vehiculoId->vehiculos, tipo, monto, concepto, proveedor, folio,
//                 facturaTaos, mantenimientoId->mantenimientos (si nació de la bitácora) }]
//  config       { umbralKmAmarillo, diasVerificacion, diasAvisoMinimo, kmDiarioMax }
// =============================================================================
```

## Notas del modelo

- **Relaciones por id:** `vehiculos.operadorId -> operadores`,
  `kilometraje.vehiculoId -> vehiculos`,
  `mantenimientos.vehiculoId -> vehiculos`,
  `mantenimientos.servicioIds[] -> vehiculos.servicios`,
  `gastos.vehiculoId -> vehiculos`,
  `gastos.mantenimientoId -> mantenimientos` (cuando el gasto nació de la bitácora).
- **Kilometraje:** un registro por unidad y por día; si se captura dos
  veces el mismo día, el segundo reemplaza al primero. El campo
  `vehiculos.km` es solo la instantánea del último registro.
- **Migración v1 -> v2:** si el JSON guardado no trae `kilometraje` como
  lista separada, `cargar()` lo reconstruye desde el historial que la
  versión 1 guardaba dentro de cada vehículo (ver `src/flota/datos.js`).
- **Configuración (`config`):** umbrales de los semáforos —
  `umbralKmAmarillo` (2,000 km), `diasVerificacion` (60 días),
  `diasAvisoMinimo` (0) y `kmDiarioMax` (1,000 km/día, red contra errores
  de captura). Valores base en `CONFIG_BASE` (`src/flota/datos.js`).
