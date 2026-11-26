// =============================================================================
// TAOS · tests/validacion.test.js
// Pruebas de la capa de seguridad de entradas (src/seguridad/validacion.js)
// y de los adaptadores de canal (src/seguridad/entradas.js).
// Se corren con el runner nativo de Node:  npm test   (node --test tests/)
//
// Contrato de todos los validadores:
//   { ok: true, valor }            -> dato limpio y normalizado
//   { ok: false, errores: [...] }  -> motivos del rechazo
// =============================================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const V = require('../src/seguridad/validacion');
const E = require('../src/seguridad/entradas');
const S = require('../src/seguridad/salida');

// --- validarTexto --------------------------------------------------------------

test('validarTexto recorta espacios y colapsa caracteres de control', () => {
    assert.deepEqual(V.validarTexto('  hola   mundo  '), { ok: true, valor: 'hola mundo' });
    assert.equal(V.validarTexto('a\tb\nc').valor, 'a b c');
});

test('validarTexto exige el texto cuando es requerido y limita la longitud', () => {
    assert.equal(V.validarTexto('', { requerido: true }).ok, false);
    assert.equal(V.validarTexto('x'.repeat(121)).ok, false); // máx. por defecto: 120
    assert.equal(V.validarTexto('x'.repeat(200), { max: 300 }).ok, true);
});

test('validarTextoMultilinea conserva los saltos de línea', () => {
    const r = V.validarTextoMultilinea('línea 1\nlínea 2');
    assert.equal(r.ok, true);
    assert.equal(r.valor, 'línea 1\nlínea 2');
});

// --- validarFechaISO -----------------------------------------------------------

test('validarFechaISO acepta fechas reales y rechaza imposibles', () => {
    assert.deepEqual(V.validarFechaISO('2026-02-28'), { ok: true, valor: '2026-02-28' });
    assert.equal(V.validarFechaISO('2026-02-30').ok, false);
    assert.equal(V.validarFechaISO('28/02/2026').ok, false);
    assert.equal(V.validarFechaISO('').ok, true);            // opcional: vacío permitido
    assert.equal(V.validarFechaISO('', { requerido: true }).ok, false);
});

test('validarFechaISO con noFutura rechaza fechas posteriores a hoy', () => {
    assert.equal(V.validarFechaISO('2026-03-11', { noFutura: true, hoy: '2026-03-10' }).ok, false);
    assert.equal(V.validarFechaISO('2026-03-10', { noFutura: true, hoy: '2026-03-10' }).ok, true);
});

// --- validarNumero / validarMonto / validarKilometraje / validarAnio -----------

test('validarNumero acepta comas de miles y decimales', () => {
    assert.deepEqual(V.validarNumero('12,500.50'), { ok: true, valor: 12500.5 });
    assert.equal(V.validarNumero('abc').ok, false);
    assert.equal(V.validarNumero('').valor, null); // opcional vacío -> null
    assert.equal(V.validarNumero('-1').ok, false); // mínimo por defecto: 0
    assert.equal(V.validarNumero('200', { max: 100 }).ok, false);
});

test('validarMonto redondea a centavos', () => {
    assert.equal(V.validarMonto('1,200').valor, 1200);
    assert.equal(V.validarMonto('850.5').valor, 850.5);
    assert.equal(V.validarMonto('-10').ok, false);
});

test('validarKilometraje devuelve enteros y rechaza negativos', () => {
    assert.equal(V.validarKilometraje('45200').valor, 45200);
    assert.equal(V.validarKilometraje('45200.7').valor, 45201);
    assert.equal(V.validarKilometraje('-5').ok, false);
    assert.equal(V.validarKilometraje('').ok, false); // es requerido
});

test('validarAnio limita el rango de años de vehículo', () => {
    assert.equal(V.validarAnio('2020').valor, 2020);
    assert.equal(V.validarAnio('1970').ok, false);
    assert.equal(V.validarAnio('2099').ok, false);
});

// --- validarPlacas ---------------------------------------------------------------

test('validarPlacas normaliza a mayúsculas sin guiones ni espacios', () => {
    assert.deepEqual(V.validarPlacas('abc-123'), { ok: true, valor: 'ABC123' });
    assert.deepEqual(V.validarPlacas(' ABC 123 '), { ok: true, valor: 'ABC123' });
});

test('validarPlacas rechaza formatos sin letras, sin números o muy cortos', () => {
    assert.equal(V.validarPlacas('12345').ok, false);
    assert.equal(V.validarPlacas('ABCDEF').ok, false);
    assert.equal(V.validarPlacas('AB1').ok, false);
    assert.equal(V.validarPlacas('').ok, false);
});

// --- validarId / validarTelefono -------------------------------------------------

test('validarId acepta los ids del proyecto y rechaza caracteres raros', () => {
    assert.equal(V.validarId('km_ab12cd34ef').ok, true);
    assert.equal(V.validarId('id con espacios').ok, false);
    assert.equal(V.validarId('').ok, false);
});

test('validarTelefono normaliza a dígitos con código de país', () => {
    assert.equal(V.validarTelefono('55 1234 5678').valor, '525512345678');
    assert.equal(V.validarTelefono('+52 55 1234 5678').valor, '525512345678');
    assert.equal(V.validarTelefono('123').ok, false);
    assert.equal(V.validarTelefono('').valor, ''); // opcional
});

// --- validarCoordenadas ------------------------------------------------------------

test('validarCoordenadas acepta posiciones reales (CDMX)', () => {
    const r = V.validarCoordenadas('19.4326', '-99.1332');
    assert.equal(r.ok, true);
    assert.deepEqual(r.valor, { lat: 19.4326, lng: -99.1332 });
});

test('validarCoordenadas rechaza fuera de rango y el 0,0 sin señal', () => {
    assert.equal(V.validarCoordenadas('91', '0').ok, false);
    assert.equal(V.validarCoordenadas('0', '-181').ok, false);
    assert.equal(V.validarCoordenadas('0', '0').ok, false);
    assert.equal(V.validarCoordenadas('abc', '0').ok, false);
});

// --- validarFormatoToken / combinar --------------------------------------------------

test('validarFormatoToken exige mínimo 8 caracteres sin espacios', () => {
    assert.equal(V.validarFormatoToken('abcd1234').ok, true);
    assert.equal(V.validarFormatoToken('corto').ok, false);
    assert.equal(V.validarFormatoToken('con espacios largos').ok, false);
    assert.equal(V.validarFormatoToken('').ok, false);
});

test('combinar junta valores limpios o acumula errores con su nombre', () => {
    const bueno = V.combinar([['placas', V.validarPlacas('ABC123')], ['km', V.validarKilometraje('100')]]);
    assert.equal(bueno.ok, true);
    assert.deepEqual(bueno.valor, { placas: 'ABC123', km: 100 });
    const malo = V.combinar([['placas', V.validarPlacas('')], ['km', V.validarKilometraje('-1')]]);
    assert.equal(malo.ok, false);
    assert.equal(malo.errores.length, 2);
});

// --- Adaptadores de canal (entradas.js) ----------------------------------------------

test('chatbot: comando KM válido se normaliza a registro de kilometraje', () => {
    const r = E.desdeChatbotWhatsApp('KM abc-123 45200', '55 1234 5678');
    assert.equal(r.ok, true);
    assert.equal(r.registro.canal, 'chatbot-whatsapp');
    assert.equal(r.registro.tipo, 'kilometraje');
    assert.equal(r.registro.datos.placas, 'ABC123');
    assert.equal(r.registro.datos.km, 45200);
    assert.equal(r.registro.datos.remitente, '525512345678');
});

test('chatbot: comando KM con kilometraje imposible se rechaza con motivo', () => {
    const r = E.desdeChatbotWhatsApp('KM ABC123 -50', '5512345678');
    assert.equal(r.ok, false);
    assert.ok(r.errores.length >= 1);
});

test('chatbot: comando desconocido responde con la ayuda', () => {
    const r = E.desdeChatbotWhatsApp('FOO bar', '5512345678');
    assert.equal(r.ok, false);
    assert.match(r.errores[0], /AYUDA|Comandos/);
    const ayuda = E.desdeChatbotWhatsApp('AYUDA', '5512345678');
    assert.equal(ayuda.ok, true);
    assert.equal(ayuda.registro.tipo, 'ayuda');
});

test('chatbot: GASTO exige concepto y DANIO valida el tipo', () => {
    assert.equal(E.desdeChatbotWhatsApp('GASTO ABC123 850.50', '5512345678').ok, false);
    const g = E.desdeChatbotWhatsApp('GASTO ABC123 850.50 gasolina magna', '5512345678');
    assert.equal(g.ok, true);
    assert.equal(g.registro.datos.monto, 850.5);
    assert.equal(E.desdeChatbotWhatsApp('DANIO ABC123 techo golpe en puerta', '5512345678').ok, false);
    assert.equal(E.desdeChatbotWhatsApp('DANIO ABC123 pintura golpe en puerta', '5512345678').ok, true);
});

test('cámara: evidencia válida genera folio y huella si hay contenido', () => {
    const r = E.desdeCamaraFoto(
        { vehiculoId: 'veh_1', tipoMime: 'image/jpeg', tamanoBytes: 204800, motivo: 'daño puerta' },
        Buffer.from('contenido-de-prueba')
    );
    assert.equal(r.ok, true);
    assert.equal(r.registro.tipo, 'evidencia-fotografica');
    assert.ok(r.registro.datos.folio.startsWith('foto_'));
    assert.equal(r.registro.datos.huellaSha256.length, 64);
});

test('cámara: rechaza tipos no imagen y fotos demasiado pesadas', () => {
    assert.equal(E.desdeCamaraFoto({ vehiculoId: 'veh_1', tipoMime: 'application/pdf', tamanoBytes: 1000 }).ok, false);
    assert.equal(E.desdeCamaraFoto({ vehiculoId: 'veh_1', tipoMime: 'image/png', tamanoBytes: 20 * 1024 * 1024 }).ok, false);
});

test('GPS: trama válida se normaliza; trama sin señal o fuera de rango se descarta', () => {
    const r = E.desdeTramaGPS({ device: 'gps_01', latitude: '19.4326', longitude: '-99.1332' });
    assert.equal(r.ok, true);
    assert.equal(r.registro.tipo, 'posicion-gps');
    assert.equal(r.registro.datos.lat, 19.4326);
    assert.equal(E.desdeTramaGPS({ device: 'gps_01', latitude: 0, longitude: 0 }).ok, false);
    assert.equal(E.desdeTramaGPS({ latitude: 19.4, longitude: -99.1 }).ok, false); // sin dispositivo
});

// --- Salida: escape y tokens -----------------------------------------------------------

test('escaparHtml neutraliza etiquetas y comillas', () => {
    assert.equal(S.escaparHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    assert.equal(S.escaparHtml(null), '');
});

test('tokensIguales compara sin importar la longitud y rechaza vacíos', () => {
    assert.equal(S.tokensIguales('secreto123', 'secreto123'), true);
    assert.equal(S.tokensIguales('secreto123', 'secreto124'), false);
    assert.equal(S.tokensIguales('corto', 'una-clave-mucho-mas-larga'), false);
    assert.equal(S.tokensIguales('', 'secreto123'), false);
    assert.equal(S.tokensIguales('secreto123', ''), false);
});

test('crearControlAcceso respeta la jerarquía admin > visor', () => {
    const acceso = S.crearControlAcceso({ tokenAdmin: 'admin1234', tokenVisor: 'visor1234' });
    assert.equal(acceso.rolDe('admin1234'), 'admin');
    assert.equal(acceso.rolDe('visor1234'), 'visor');
    assert.equal(acceso.rolDe('otra-clave'), null);
    assert.equal(acceso.cumple('admin', 'visor'), true);
    assert.equal(acceso.cumple('visor', 'admin'), false);
});

test('crearLimitadorTasa corta al pasar el máximo de la ventana', () => {
    const lim = S.crearLimitadorTasa({ ventanaMs: 60000, maximo: 3 });
    assert.equal(lim.permitir('ip1'), true);
    assert.equal(lim.permitir('ip1'), true);
    assert.equal(lim.permitir('ip1'), true);
    assert.equal(lim.permitir('ip1'), false);
    assert.equal(lim.permitir('ip2'), true); // otra clave no se ve afectada
});
