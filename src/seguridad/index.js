// =============================================================================
// TAOS · src/seguridad/index.js
// Punto único de importación de la capa de seguridad.
//
//   const seguridad = require('./src/seguridad');
//   seguridad.validacion.validarPlacas(...)
//   seguridad.entradas.desdeTramaGPS(...)
//   seguridad.salida.crearControlAcceso({ tokenAdmin, tokenVisor })
//
// Ver docs/seguridad.md para el detalle de cada capa y el plan de
// integración con server.js y src/flota/rutas.js.
// =============================================================================

'use strict';

module.exports = {
    validacion: require('./validacion'),
    entradas: require('./entradas'),
    salida: require('./salida')
};
