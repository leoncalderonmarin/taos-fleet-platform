// =============================================================================
// TAOS · src/flota/datos.js
// Carga y guardado del archivo JSON de la flota (con migración v1 -> v2).
//
// PROCEDENCIA: el cuerpo de crearDatos() es el bloque íntegro y contiguo
// del flota.js original (líneas 295 a 343 de legacy/flota.js): el apartado
// «Datos en disco» que vivía dentro de iniciarFlota(). No se cambió ni una
// línea de la lógica; el bloque conserva su indentación original porque la
// fábrica cumple el mismo papel de cierre (closure) que iniciarFlota().
//
// Glue añadido: este comentario, los require, la firma de la fábrica y el
// objeto devuelto. La fábrica expone `datos` con get/set para que quien la
// usa (rutas.js) y guardar() compartan siempre el mismo objeto, igual que
// ocurría con la variable del cierre original.
// =============================================================================

const fs = require('fs');
const path = require('path');
const { fechaValida, numero, nuevoId } = require('./semaforos');

function crearDatos(rutaDatos) {
    // ----- Datos en disco -----
    const CONFIG_BASE = { umbralKmAmarillo: 2000, diasVerificacion: 60, diasAvisoMinimo: 0, kmDiarioMax: 1000 };

    function cargar() {
        try {
            const crudo = JSON.parse(fs.readFileSync(rutaDatos, 'utf8'));
            const vehiculos = crudo.vehiculos || {};
            let kilometraje = Array.isArray(crudo.kilometraje) ? crudo.kilometraje : null;

            // Migración desde la versión 1: el historial de km estaba dentro de cada unidad
            if (!kilometraje) {
                kilometraje = [];
                for (const v of Object.values(vehiculos)) {
                    const porDia = new Map();
                    ((v.km && v.km.historial) || []).forEach(h => {
                        if (h && fechaValida(h.fecha) && numero(h.valor) !== null) porDia.set(h.fecha, numero(h.valor));
                    });
                    porDia.forEach((km, fecha) => kilometraje.push({
                        id: nuevoId('km'), vehiculoId: v.id, fecha, km, fuente: 'migrado', operadorId: '', nota: '', creado: new Date().toISOString()
                    }));
                    v.km = { valor: v.km && v.km.valor != null ? v.km.valor : null, fecha: (v.km && v.km.fecha) || '' };
                }
            }
            return {
                version: 2,
                operadores: crudo.operadores || {},
                vehiculos,
                kilometraje,
                mantenimientos: Array.isArray(crudo.mantenimientos) ? crudo.mantenimientos : [],
                gastos: Array.isArray(crudo.gastos) ? crudo.gastos : [],
                config: { ...CONFIG_BASE, ...(crudo.config || {}) }
            };
        } catch (error) {
            return { version: 2, operadores: {}, vehiculos: {}, kilometraje: [], mantenimientos: [], gastos: [], config: { ...CONFIG_BASE } };
        }
    }

    let datos = cargar();

    function guardar() {
        try {
            fs.mkdirSync(path.dirname(rutaDatos), { recursive: true });
            const temporal = rutaDatos + '.tmp';
            fs.writeFileSync(temporal, JSON.stringify(datos, null, 2), 'utf8');
            fs.renameSync(temporal, rutaDatos);
        } catch (error) {
            console.warn('⚠️ No se pudo guardar el archivo de flota:', error.message);
        }
    }

    // --- Glue de módulo (añadido en la migración) ---
    return {
        CONFIG_BASE,
        cargar,
        guardar,
        recargar() { datos = cargar(); return datos; },
        get datos() { return datos; },
        set datos(nuevo) { datos = nuevo; }
    };
}

module.exports = { crearDatos };
