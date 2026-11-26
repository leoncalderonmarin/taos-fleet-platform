// =============================================================================
// TAOS · tests/semaforos.test.js
// Pruebas de las funciones puras de semáforos (src/flota/semaforos.js).
// Se corren con el runner nativo de Node:  npm test   (node --test tests/)
//
// Reglas de negocio que se fijan aquí (las del propio código de flota):
//   🔴 rojo ..... venció (el día del vencimiento YA cuenta), se rebasó el
//                 kilometraje del servicio, o la unidad está en el taller.
//   🟡 amarillo . el vencimiento cae en el mismo mes, falta poco (umbral de
//                 aviso), o el daño está reportado pero aún no entra.
//   🟢 verde .... todo en orden.
//   ⚪ sin dato . falta capturar la información (en el semáforo general de
//                 una unidad, lo que falta capturar cuenta como amarillo).
// =============================================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    fechaValida, diasEntre, sumarMeses, numero,
    peorNivel, nivelGeneral, nivelPorFecha, nivelServicio, nivelDanio,
    serviciosPorDefecto, nuevoId
} = require('../src/flota/semaforos');

const HOY = '2026-03-10';

// --- Utilidades de fecha -----------------------------------------------------

test('fechaValida acepta fechas reales en AAAA-MM-DD', () => {
    assert.equal(fechaValida('2026-02-28'), true);
    assert.equal(fechaValida('2024-02-29'), true); // año bisiesto
});

test('fechaValida rechaza fechas imposibles y otros formatos', () => {
    assert.equal(fechaValida('2026-02-30'), false);
    assert.equal(fechaValida('28/02/2026'), false);
    assert.equal(fechaValida(''), false);
    assert.equal(fechaValida(null), false);
});

test('diasEntre cuenta días completos entre dos fechas', () => {
    assert.equal(diasEntre('2026-03-01', '2026-03-10'), 9);
    assert.equal(diasEntre('2026-03-10', '2026-03-10'), 0);
    assert.equal(diasEntre('2026-03-10', '2026-03-01'), -9);
});

test('sumarMeses suma meses y ajusta al último día del mes destino', () => {
    assert.equal(sumarMeses('2025-06-15', 12), '2026-06-15');
    assert.equal(sumarMeses('2026-01-31', 1), '2026-02-28');
    assert.equal(sumarMeses('2026-12-15', 2), '2027-02-15');
});

test('numero acepta comas de miles y rechaza lo que no es número', () => {
    assert.equal(numero('12,500'), 12500);
    assert.equal(numero('12500.5'), 12500.5);
    assert.equal(numero('abc'), null);
    assert.equal(numero(''), null);
    assert.equal(numero(null), null);
});

// --- nivelPorFecha -----------------------------------------------------------

test('nivelPorFecha: sin fecha capturada es sin_dato', () => {
    assert.equal(nivelPorFecha('', HOY).nivel, 'sin_dato');
    assert.equal(nivelPorFecha('no-es-fecha', HOY).nivel, 'sin_dato');
});

test('nivelPorFecha: el día del vencimiento ya es rojo («Vence hoy»)', () => {
    const r = nivelPorFecha('2026-03-10', HOY);
    assert.equal(r.nivel, 'rojo');
    assert.equal(r.texto, 'Vence hoy');
});

test('nivelPorFecha: vencido es rojo y dice hace cuántos días', () => {
    const r = nivelPorFecha('2026-03-05', HOY);
    assert.equal(r.nivel, 'rojo');
    assert.match(r.texto, /Vencido hace 5 día/);
});

test('nivelPorFecha: si vence dentro del mismo mes es amarillo', () => {
    assert.equal(nivelPorFecha('2026-03-25', HOY).nivel, 'amarillo');
    assert.equal(nivelPorFecha('2026-03-11', HOY).nivel, 'amarillo');
});

test('nivelPorFecha: lejos y en otro mes es verde', () => {
    assert.equal(nivelPorFecha('2026-06-15', HOY).nivel, 'verde');
});

test('nivelPorFecha: diasAvisoMinimo de la config adelanta el amarillo', () => {
    // 2026-04-20 está a 41 días: sin aviso sería verde; con aviso de 45, amarillo.
    assert.equal(nivelPorFecha('2026-04-20', HOY).nivel, 'verde');
    assert.equal(nivelPorFecha('2026-04-20', HOY, { diasAvisoMinimo: 45 }).nivel, 'amarillo');
});

test('nivelPorFecha: diasExtra (verificación, 60 días) adelanta el amarillo', () => {
    // 2026-04-25 está a 46 días: verde normal, amarillo con 60 días extra.
    assert.equal(nivelPorFecha('2026-04-25', HOY).nivel, 'verde');
    assert.equal(nivelPorFecha('2026-04-25', HOY, {}, 60).nivel, 'amarillo');
});

// --- nivelServicio -----------------------------------------------------------

const SERVICIO_KM = { nombre: 'Aceite y filtro de motor', intervaloKm: 10000, intervaloMeses: null, ultimoKm: 40000, ultimaFecha: '' };

test('nivelServicio: sin intervalo definido es sin_dato y no cuenta (definido=false)', () => {
    const r = nivelServicio({ nombre: 'Cadena / banda de distribución', intervaloKm: null, intervaloMeses: null }, 45000, HOY);
    assert.equal(r.nivel, 'sin_dato');
    assert.equal(r.definido, false);
});

test('nivelServicio: con intervalo pero sin último registro es sin_dato (definido=true)', () => {
    const r = nivelServicio({ nombre: 'Aceite', intervaloKm: 10000, intervaloMeses: null, ultimoKm: null, ultimaFecha: '' }, 45000, HOY);
    assert.equal(r.nivel, 'sin_dato');
    assert.equal(r.definido, true);
});

test('nivelServicio por km: lejos del próximo servicio es verde', () => {
    // Próximo a los 50,000 km; van 45,000 -> faltan 5,000 (> umbral 2,000)
    assert.equal(nivelServicio(SERVICIO_KM, 45000, HOY).nivel, 'verde');
});

test('nivelServicio por km: a 2,000 km o menos del servicio es amarillo', () => {
    assert.equal(nivelServicio(SERVICIO_KM, 48500, HOY).nivel, 'amarillo'); // faltan 1,500
    assert.equal(nivelServicio(SERVICIO_KM, 48000, HOY).nivel, 'amarillo'); // faltan 2,000 exactos
});

test('nivelServicio por km: al llegar al kilometraje exacto es rojo', () => {
    const r = nivelServicio(SERVICIO_KM, 50000, HOY);
    assert.equal(r.nivel, 'rojo');
    assert.equal(r.texto, 'Toca servicio ahora');
});

test('nivelServicio por km: rebasado es rojo', () => {
    assert.equal(nivelServicio(SERVICIO_KM, 51200, HOY).nivel, 'rojo');
});

test('nivelServicio por km: sin kilometraje actual es sin_dato', () => {
    assert.equal(nivelServicio(SERVICIO_KM, null, HOY).nivel, 'sin_dato');
});

test('nivelServicio por meses: usa la fecha del último servicio + intervalo', () => {
    const s = { nombre: 'Anticongelante', intervaloKm: null, intervaloMeses: 12, ultimoKm: null, ultimaFecha: '2025-06-15' };
    // Próximo: 2026-06-15
    assert.equal(nivelServicio(s, null, '2026-03-10').nivel, 'verde');
    assert.equal(nivelServicio(s, null, '2026-06-01').nivel, 'amarillo'); // mismo mes
    assert.equal(nivelServicio(s, null, '2026-06-15').nivel, 'rojo');     // vence ese día
});

test('nivelServicio: manda el peor nivel entre km y meses', () => {
    const s = { nombre: 'Mixto', intervaloKm: 10000, intervaloMeses: 12, ultimoKm: 40000, ultimaFecha: '2025-06-15' };
    // Por km sería verde (faltan 5,000) pero por fecha ya venció -> rojo.
    assert.equal(nivelServicio(s, 45000, '2026-06-20').nivel, 'rojo');
});

// --- nivelDanio --------------------------------------------------------------

test('nivelDanio: daño ya resuelto (salida pasada) no se muestra (null)', () => {
    assert.equal(nivelDanio({ tipo: 'pintura', ingreso: '2026-03-01', salida: '2026-03-05' }, HOY), null);
});

test('nivelDanio: unidad en el taller es rojo', () => {
    const r = nivelDanio({ tipo: 'pintura', ingreso: '2026-03-08' }, HOY);
    assert.equal(r.nivel, 'rojo');
    assert.match(r.etiqueta, /EN TALLER/);
});

test('nivelDanio: ingreso futuro es amarillo (daño reportado)', () => {
    const r = nivelDanio({ tipo: 'hojalateria', ingreso: '2026-03-20' }, HOY);
    assert.equal(r.nivel, 'amarillo');
});

test('nivelDanio: sin fecha de ingreso es amarillo y pide la fecha', () => {
    const r = nivelDanio({ tipo: 'ambos' }, HOY);
    assert.equal(r.nivel, 'amarillo');
    assert.match(r.texto, /Falta la fecha de ingreso/);
});

// --- peorNivel / nivelGeneral -------------------------------------------------

test('peorNivel devuelve el nivel más severo', () => {
    assert.equal(peorNivel(['verde', 'rojo', 'amarillo']), 'rojo');
    assert.equal(peorNivel(['verde', 'verde']), 'verde');
    assert.equal(peorNivel([]), 'sin_dato');
});

test('nivelGeneral: cualquier rojo manda; lo que falta capturar cuenta amarillo', () => {
    assert.equal(nivelGeneral(['verde', 'verde']), 'verde');
    assert.equal(nivelGeneral(['verde', 'sin_dato']), 'amarillo');
    assert.equal(nivelGeneral(['amarillo', 'verde']), 'amarillo');
    assert.equal(nivelGeneral(['rojo', 'verde']), 'rojo');
    assert.equal(nivelGeneral([]), 'amarillo');
});

// --- serviciosPorDefecto / nuevoId --------------------------------------------

test('serviciosPorDefecto trae la lista base con ids propios', () => {
    const lista = serviciosPorDefecto();
    assert.equal(lista.length, 10);
    assert.equal(lista[0].nombre, 'Aceite y filtro de motor');
    assert.ok(lista.every(s => typeof s.id === 'string' && s.id.startsWith('srv_')));
    // La cadena/banda no trae intervalo: depende de la especificación de agencia.
    const cadena = lista.find(s => s.nombre.startsWith('Cadena'));
    assert.equal(cadena.intervaloKm, null);
    assert.equal(cadena.intervaloMeses, null);
});

test('nuevoId antepone el prefijo y genera sufijos distintos', () => {
    const a = nuevoId('km');
    const b = nuevoId('km');
    assert.ok(a.startsWith('km_'));
    assert.notEqual(a, b);
});
