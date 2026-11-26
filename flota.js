// =============================================================================
// TAOS · flota.js (raíz) — punto de entrada compatible
//
// server.js (copia exacta del original) carga el módulo de flota con
// require('./flota'). La implementación vive ahora en src/flota/rutas.js;
// este archivo solo la reexporta para no tener que tocar server.js.
// =============================================================================
module.exports = require('./src/flota/rutas');
