// =============================================================================
// TAOS · src/seguridad/validacion.js
// Capa de seguridad — validación y depuración de ENTRADAS.
//
// Idea central: ningún dato que venga de fuera (formularios, chatbot de
// WhatsApp, cámaras, tramas GPS, servicios automatizados) entra al sistema
// sin pasar por un validador de aquí. Cada validador es una función PURA
// que devuelve siempre el mismo formato:
//
//     { ok: true,  valor }            -> dato limpio y normalizado
//     { ok: false, errores: [...] }   -> lista de mensajes para el usuario
//
// Así, quien captura nunca decide «a ojo»: o el dato pasó, o se rechaza con
// el motivo. Esto elimina la clase de errores más común del proyecto: la
// captura manual con typos, formatos mezclados y valores imposibles.
// =============================================================================

'use strict';

// --- Utilidades internas -----------------------------------------------------

function bien(valor) {
    return { ok: true, valor };
}

function mal(...errores) {
    return { ok: false, errores: errores.flat().filter(Boolean) };
}

// Une varios resultados: si alguno falla, devuelve todos los errores juntos.
// Recibe pares [nombre, resultado] y arma el objeto de valores limpios.
function combinar(partes) {
    const errores = [];
    const valor = {};
    for (const [nombre, r] of partes) {
        if (r && r.ok) valor[nombre] = r.valor;
        else if (r) errores.push(...r.errores.map(e => `${nombre}: ${e}`));
    }
    return errores.length ? mal(errores) : bien(valor);
}

// --- Texto -------------------------------------------------------------------
// Recorta espacios, elimina caracteres de control y limita la longitud.
// Opciones: { min = 0, max = 120, requerido = false, etiqueta = 'El texto' }
function validarTexto(crudo, opciones = {}) {
    const { min = 0, max = 120, requerido = false, etiqueta = 'El texto' } = opciones;
    if (crudo === undefined || crudo === null) {
        return requerido ? mal(`${etiqueta} es obligatorio.`) : bien('');
    }
    // Fuera caracteres de control (saltos de línea incluidos salvo que se pidan)
    const limpio = String(crudo).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    if (requerido && limpio.length === 0) return mal(`${etiqueta} es obligatorio.`);
    if (limpio.length < min) return mal(`${etiqueta} es muy corto (mínimo ${min} caracteres).`);
    if (limpio.length > max) return mal(`${etiqueta} es muy largo (máximo ${max} caracteres).`);
    return bien(limpio);
}

// Igual que validarTexto pero conserva saltos de línea (notas, novedades).
function validarTextoMultilinea(crudo, opciones = {}) {
    const { max = 2500, requerido = false, etiqueta = 'El texto' } = opciones;
    if (crudo === undefined || crudo === null) {
        return requerido ? mal(`${etiqueta} es obligatorio.`) : bien('');
    }
    const limpio = String(crudo).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    if (requerido && limpio.length === 0) return mal(`${etiqueta} es obligatorio.`);
    if (limpio.length > max) return mal(`${etiqueta} es muy largo (máximo ${max} caracteres).`);
    return bien(limpio);
}

// --- Fechas AAAA-MM-DD -------------------------------------------------------
// Misma regla que fechaValida() de flota: formato estricto y fecha real
// (rechaza 2026-02-30, por ejemplo).
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

function validarFechaISO(crudo, opciones = {}) {
    const { requerido = false, etiqueta = 'La fecha', noFutura = false, hoy = null } = opciones;
    const textoCrudo = crudo === undefined || crudo === null ? '' : String(crudo).trim();
    if (!textoCrudo) return requerido ? mal(`${etiqueta} es obligatoria.`) : bien('');
    if (!FECHA_RE.test(textoCrudo)) return mal(`${etiqueta} debe venir como AAAA-MM-DD (recibí «${textoCrudo}»).`);
    const d = new Date(textoCrudo + 'T00:00:00Z');
    if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== textoCrudo) {
        return mal(`${etiqueta} no es una fecha real («${textoCrudo}»).`);
    }
    if (noFutura && hoy && textoCrudo > hoy) return mal(`${etiqueta} no puede ser futura.`);
    return bien(textoCrudo);
}

// --- Números y montos --------------------------------------------------------
// Acepta "12500", "12,500" y "12,500.50"; devuelve Number o error.
// Opciones: { min = 0, max = Number.MAX_SAFE_INTEGER, requerido, etiqueta }
function validarNumero(crudo, opciones = {}) {
    const { min = 0, max = Number.MAX_SAFE_INTEGER, requerido = false, etiqueta = 'El número' } = opciones;
    if (crudo === undefined || crudo === null || String(crudo).trim() === '') {
        return requerido ? mal(`${etiqueta} es obligatorio.`) : bien(null);
    }
    const n = parseFloat(String(crudo).replace(/,/g, '').trim());
    if (!Number.isFinite(n)) return mal(`${etiqueta} no es un número válido («${crudo}»).`);
    if (n < min) return mal(`${etiqueta} no puede ser menor que ${min}.`);
    if (n > max) return mal(`${etiqueta} no puede ser mayor que ${max}.`);
    return bien(n);
}

// Monto en pesos: como validarNumero pero con tope sano y 2 decimales.
function validarMonto(crudo, opciones = {}) {
    const r = validarNumero(crudo, { min: 0, max: 100000000, etiqueta: 'El monto', ...opciones });
    if (!r.ok) return r;
    if (r.valor === null) return r;
    return bien(Math.round(r.valor * 100) / 100);
}

// Kilometraje: entero no negativo con tope de cordura.
function validarKilometraje(crudo, opciones = {}) {
    const r = validarNumero(crudo, { min: 0, max: 5000000, requerido: true, etiqueta: 'El kilometraje', ...opciones });
    if (!r.ok) return r;
    return bien(Math.round(r.valor));
}

// Año de vehículo: entero dentro de un rango razonable.
function validarAnio(crudo, opciones = {}) {
    const anioMax = new Date().getFullYear() + 1;
    const r = validarNumero(crudo, { min: 1980, max: anioMax, requerido: true, etiqueta: 'El año', ...opciones });
    if (!r.ok) return r;
    return bien(Math.trunc(r.valor));
}

// --- Placas ------------------------------------------------------------------
// Normaliza a mayúsculas sin espacios y exige el patrón general de placas
// mexicanas: letras y dígitos (con guiones opcionales), 5 a 9 caracteres.
function validarPlacas(crudo, opciones = {}) {
    const { requerido = true, etiqueta = 'Las placas' } = opciones;
    const limpio = String(crudo === undefined || crudo === null ? '' : crudo)
        .toUpperCase().replace(/[\s-]/g, '');
    if (!limpio) return requerido ? mal(`${etiqueta} son obligatorias.`) : bien('');
    if (!/^[A-Z0-9]{5,9}$/.test(limpio)) {
        return mal(`${etiqueta} no tienen un formato válido («${crudo}»): usa solo letras y números.`);
    }
    if (!/[A-Z]/.test(limpio) || !/[0-9]/.test(limpio)) {
        return mal(`${etiqueta} deben combinar letras y números («${crudo}»).`);
    }
    return bien(limpio);
}

// --- Identificadores ---------------------------------------------------------
// Los ids del proyecto se ven como «km_ab12cd34ef» (prefijo + sufijo seguro).
// Se acepta ese formato o un identificador simple de letras/dígitos/guión bajo.
function validarId(crudo, opciones = {}) {
    const { requerido = true, etiqueta = 'El identificador' } = opciones;
    const limpio = String(crudo === undefined || crudo === null ? '' : crudo).trim();
    if (!limpio) return requerido ? mal(`${etiqueta} es obligatorio.`) : bien('');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(limpio)) {
        return mal(`${etiqueta} contiene caracteres no permitidos («${crudo}»).`);
    }
    return bien(limpio);
}

// --- Teléfonos ---------------------------------------------------------------
// Normaliza a solo dígitos con código de país (sin «+» ni espacios).
// Acepta 10 dígitos (México, se antepone 52) o internacional de 11 a 15.
function validarTelefono(crudo, opciones = {}) {
    const { requerido = false, etiqueta = 'El teléfono' } = opciones;
    const digitos = String(crudo === undefined || crudo === null ? '' : crudo).replace(/\D/g, '');
    if (!digitos) return requerido ? mal(`${etiqueta} es obligatorio.`) : bien('');
    if (digitos.length === 10) return bien('52' + digitos);
    if (digitos.length >= 11 && digitos.length <= 15) return bien(digitos);
    return mal(`${etiqueta} no es válido («${crudo}»): se esperaban 10 dígitos o el número internacional.`);
}

// --- Coordenadas GPS ---------------------------------------------------------
// Latitud -90..90, longitud -180..180. Devuelve { lat, lng } ya numéricos.
function validarCoordenadas(latCruda, lngCruda) {
    const lat = validarNumero(latCruda, { min: -90, max: 90, requerido: true, etiqueta: 'La latitud' });
    const lng = validarNumero(lngCruda, { min: -180, max: 180, requerido: true, etiqueta: 'La longitud' });
    const errores = [];
    if (!lat.ok) errores.push(...lat.errores);
    if (!lng.ok) errores.push(...lng.errores);
    if (errores.length) return mal(errores);
    if (lat.valor === 0 && lng.valor === 0) {
        return mal('Las coordenadas 0,0 no son una posición real (suele ser una trama sin señal GPS).');
    }
    return bien({ lat: lat.valor, lng: lng.valor });
}

// --- Tokens de acceso --------------------------------------------------------
// Un token válido es texto sin espacios de al menos 8 caracteres. La
// COMPARACIÓN contra el token real no se hace aquí: vive en salida.js y
// usa comparación de tiempo constante.
function validarFormatoToken(crudo) {
    const limpio = String(crudo === undefined || crudo === null ? '' : crudo).trim();
    if (!limpio) return mal('Falta el token de acceso.');
    if (limpio.length < 8) return mal('El token de acceso es demasiado corto.');
    if (/\s/.test(limpio)) return mal('El token de acceso no debe llevar espacios.');
    return bien(limpio);
}

module.exports = {
    validarTexto,
    validarTextoMultilinea,
    validarFechaISO,
    validarNumero,
    validarMonto,
    validarKilometraje,
    validarAnio,
    validarPlacas,
    validarId,
    validarTelefono,
    validarCoordenadas,
    validarFormatoToken,
    combinar
};
