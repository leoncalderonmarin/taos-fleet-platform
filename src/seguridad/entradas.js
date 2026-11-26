// =============================================================================
// TAOS · src/seguridad/entradas.js
// Capa de seguridad — adaptadores de CANALES DE ENTRADA.
//
// La captura manual (teclear kilometrajes, montos y fechas en formularios)
// es la mayor fuente de errores del sistema. Estos adaptadores sustituyen
// esa captura por canales estructurados:
//
//   1. Chatbot de WhatsApp .... comandos con formato fijo que se validan
//                               palabra por palabra antes de aceptarse.
//   2. Cámara fotográfica ..... evidencias (accidentes, documentos): se
//                               validan metadatos, tipo y tamaño, y se
//                               genera un registro listo para guardar.
//   3. Servicios automatizados  tramas GPS y lecturas automáticas: se
//                               validan rangos antes de tocar el estado.
//
// TODOS los adaptadores devuelven el MISMO formato interno:
//
//   { ok: true,  registro: { canal, tipo, datos, recibidoEn } }
//   { ok: false, canal, errores: [...] }
//
// El resto del sistema solo consume registros ya validados: nunca texto
// crudo de un canal.
// =============================================================================

'use strict';

const crypto = require('crypto');
const V = require('./validacion');

function registro(canal, tipo, datos) {
    return {
        ok: true,
        registro: {
            canal,
            tipo,
            datos,
            recibidoEn: new Date().toISOString()
        }
    };
}

function rechazo(canal, errores) {
    return { ok: false, canal, errores: Array.isArray(errores) ? errores : [errores] };
}

// -----------------------------------------------------------------------------
// 1. Chatbot de WhatsApp
// -----------------------------------------------------------------------------
// Comandos aceptados (sin distinción de mayúsculas en la palabra de mando):
//
//   KM    <placas> <kilometraje> [AAAA-MM-DD]
//   GASTO <placas> <monto> <concepto...>
//   DANIO <placas> <hojalateria|pintura|ambos> <descripción...>
//   AYUDA
//
// Ejemplo: «KM ABC123 45200» o «GASTO ABC123 850.50 gasolina magna».
// Si el comando no cuadra, se responde con el motivo exacto y el formato
// esperado: el operador corrige en el mismo chat, sin abrir formularios.

const AYUDA_CHATBOT = [
    'Comandos disponibles:',
    '· KM <placas> <kilometraje> [fecha AAAA-MM-DD]',
    '· GASTO <placas> <monto> <concepto>',
    '· DANIO <placas> <hojalateria|pintura|ambos> <descripción>',
    'Ejemplo: KM ABC123 45200'
].join('\n');

function desdeChatbotWhatsApp(textoCrudo, remitenteCrudo) {
    const canal = 'chatbot-whatsapp';
    const remitente = V.validarTelefono(remitenteCrudo, { etiqueta: 'El remitente' });
    if (!remitente.ok) return rechazo(canal, remitente.errores);

    const textoLimpio = String(textoCrudo === undefined || textoCrudo === null ? '' : textoCrudo)
        .replace(/\s+/g, ' ').trim();
    if (!textoLimpio) return rechazo(canal, 'El mensaje llegó vacío. ' + AYUDA_CHATBOT);

    const partes = textoLimpio.split(' ');
    const comando = partes[0].toUpperCase();
    const args = partes.slice(1);

    if (comando === 'AYUDA' || comando === 'INICIO' || comando === 'HOLA') {
        return registro(canal, 'ayuda', { remitente: remitente.valor, texto: AYUDA_CHATBOT });
    }

    if (comando === 'KM') {
        if (args.length < 2 || args.length > 3) {
            return rechazo(canal, 'Formato: KM <placas> <kilometraje> [AAAA-MM-DD]. Ejemplo: KM ABC123 45200');
        }
        const r = V.combinar([
            ['placas', V.validarPlacas(args[0])],
            ['km', V.validarKilometraje(args[1])],
            ['fecha', V.validarFechaISO(args[2] || '', { etiqueta: 'La fecha' })]
        ]);
        if (!r.ok) return rechazo(canal, r.errores);
        return registro(canal, 'kilometraje', { remitente: remitente.valor, ...r.valor });
    }

    if (comando === 'GASTO') {
        if (args.length < 3) {
            return rechazo(canal, 'Formato: GASTO <placas> <monto> <concepto>. Ejemplo: GASTO ABC123 850.50 gasolina magna');
        }
        const r = V.combinar([
            ['placas', V.validarPlacas(args[0])],
            ['monto', V.validarMonto(args[1], { requerido: true })],
            ['concepto', V.validarTexto(args.slice(2).join(' '), { requerido: true, max: 200, etiqueta: 'El concepto' })]
        ]);
        if (!r.ok) return rechazo(canal, r.errores);
        return registro(canal, 'gasto', { remitente: remitente.valor, ...r.valor });
    }

    if (comando === 'DANIO' || comando === 'DAÑO') {
        if (args.length < 3) {
            return rechazo(canal, 'Formato: DANIO <placas> <hojalateria|pintura|ambos> <descripción>.');
        }
        const tipoDanio = args[1].toLowerCase();
        if (!['hojalateria', 'pintura', 'ambos'].includes(tipoDanio)) {
            return rechazo(canal, `El tipo de daño debe ser hojalateria, pintura o ambos (recibí «${args[1]}»).`);
        }
        const r = V.combinar([
            ['placas', V.validarPlacas(args[0])],
            ['descripcion', V.validarTexto(args.slice(2).join(' '), { requerido: true, max: 300, etiqueta: 'La descripción' })]
        ]);
        if (!r.ok) return rechazo(canal, r.errores);
        return registro(canal, 'danio', { remitente: remitente.valor, tipoDanio, ...r.valor });
    }

    return rechazo(canal, `No reconozco el comando «${comando}». ` + AYUDA_CHATBOT);
}

// -----------------------------------------------------------------------------
// 2. Cámara fotográfica (evidencias)
// -----------------------------------------------------------------------------
// El operador fotografía la evidencia (daño, documento, odómetro) en lugar
// de describirla a mano. Antes de aceptarla se validan los metadatos:
// tipo de imagen permitido, tamaño máximo y, si la foto trae GPS, que las
// coordenadas sean reales. Se genera un registro con folio propio y, si se
// recibe el contenido (Buffer), su huella SHA-256 para detectar duplicados
// o alteraciones posteriores.

const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const TAMANO_MAX_FOTO = 15 * 1024 * 1024; // 15 MB

function desdeCamaraFoto(meta, contenido) {
    const canal = 'camara';
    const m = meta || {};
    const errores = [];

    const tipo = String(m.tipoMime || '').toLowerCase();
    if (!TIPOS_IMAGEN.includes(tipo)) {
        errores.push(`El archivo debe ser una imagen (${TIPOS_IMAGEN.join(', ')}); recibí «${m.tipoMime || 'sin tipo'}».`);
    }
    const tamano = Number(m.tamanoBytes);
    if (!Number.isFinite(tamano) || tamano <= 0) errores.push('No se pudo determinar el tamaño de la foto.');
    else if (tamano > TAMANO_MAX_FOTO) errores.push(`La foto pesa ${(tamano / 1048576).toFixed(1)} MB y el máximo es 15 MB.`);

    let coordenadas = null;
    if (m.lat !== undefined || m.lng !== undefined) {
        const c = V.validarCoordenadas(m.lat, m.lng);
        if (!c.ok) errores.push(...c.errores);
        else coordenadas = c.valor;
    }

    const r = V.combinar([
        ['vehiculoId', V.validarId(m.vehiculoId, { etiqueta: 'El vehículo' })],
        ['motivo', V.validarTexto(m.motivo || 'evidencia', { max: 120, etiqueta: 'El motivo' })],
        ['fechaCaptura', V.validarFechaISO(m.fechaCaptura || '', { etiqueta: 'La fecha de captura' })]
    ]);
    if (!r.ok) errores.push(...r.errores);
    if (errores.length) return rechazo(canal, errores);

    const huella = Buffer.isBuffer(contenido)
        ? crypto.createHash('sha256').update(contenido).digest('hex')
        : null;

    return registro(canal, 'evidencia-fotografica', {
        ...r.valor,
        tipoMime: tipo,
        tamanoBytes: tamano,
        coordenadas,
        huellaSha256: huella,
        folio: 'foto_' + crypto.randomUUID().replace(/-/g, '').slice(0, 10)
    });
}

// -----------------------------------------------------------------------------
// 3. Servicios automatizados (tramas GPS y lecturas programadas)
// -----------------------------------------------------------------------------
// Las tramas llegan solas, sin humano: por eso la validación es estricta.
// Una trama con coordenadas fuera de rango o sin dispositivo se descarta
// entera y se cuenta como rechazada; nunca contamina el mapa.

function desdeTramaGPS(trama) {
    const canal = 'servicio-gps';
    const t = trama || {};
    const errores = [];

    const dispositivo = V.validarId(t.device !== undefined ? t.device : t.dispositivo, { etiqueta: 'El dispositivo' });
    if (!dispositivo.ok) errores.push(...dispositivo.errores);

    const coords = V.validarCoordenadas(t.latitude !== undefined ? t.latitude : t.lat,
                                         t.longitude !== undefined ? t.longitude : t.lng);
    if (!coords.ok) errores.push(...coords.errores);

    if (errores.length) return rechazo(canal, errores);

    // La marca de tiempo del dispositivo se acepta solo si es parseable;
    // si no, manda la hora de recepción del servidor.
    let marca = new Date().toISOString();
    if (t.timestamp) {
        const d = new Date(t.timestamp);
        if (!isNaN(d.getTime())) marca = d.toISOString();
    }

    return registro(canal, 'posicion-gps', {
        dispositivo: dispositivo.valor,
        lat: coords.valor.lat,
        lng: coords.valor.lng,
        marcaDispositivo: marca
    });
}

module.exports = {
    desdeChatbotWhatsApp,
    desdeCamaraFoto,
    desdeTramaGPS,
    AYUDA_CHATBOT,
    TIPOS_IMAGEN,
    TAMANO_MAX_FOTO
};
