// =============================================================================
// TAOS · src/flota/semaforos.js
// Funciones puras de semáforos y utilidades de fecha/número.
//
// PROCEDENCIA: bloque íntegro y contiguo del flota.js original
// (líneas 34 a 223 de la copia guardada en legacy/flota.js), sin cambiar
// ni una línea de la lógica. El único «glue» añadido es este comentario,
// el require de 'crypto' (lo usa nuevoId), una copia de una línea de
// fechaCorta() (la usa nivelDanio; ver la nota junto al module.exports)
// y el module.exports del final.
// Estas funciones no dependen de disco, red ni estado global: se pueden
// probar de forma aislada (ver tests/semaforos.test.js).
// =============================================================================

const crypto = require('crypto');

// ---------------------------------------------------------------------------
// Utilidades de fechas y números
// ---------------------------------------------------------------------------

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

function fechaValida(texto) {
    if (!FECHA_RE.test(texto || '')) return false;
    const d = new Date(texto + 'T00:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

function diasEntre(desdeISO, hastaISO) {
    return Math.round((Date.parse(hastaISO + 'T00:00:00Z') - Date.parse(desdeISO + 'T00:00:00Z')) / 86400000);
}

function sumarMeses(iso, meses) {
    const [anio, mes, dia] = iso.split('-').map(Number);
    const total = (mes - 1) + meses;
    const anioNuevo = anio + Math.floor(total / 12);
    const mesNuevo = ((total % 12) + 12) % 12;
    const ultimoDia = new Date(Date.UTC(anioNuevo, mesNuevo + 1, 0)).getUTCDate();
    return `${anioNuevo}-${String(mesNuevo + 1).padStart(2, '0')}-${String(Math.min(dia, ultimoDia)).padStart(2, '0')}`;
}

// Acepta "12,500" o "12500.5"; devuelve null si no es un número válido
function numero(valor) {
    if (valor === undefined || valor === null || String(valor).trim() === '') return null;
    const n = parseFloat(String(valor).replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
}

const texto = (valor, max = 120) => String(valor == null ? '' : valor).trim().slice(0, max);

// ---------------------------------------------------------------------------
// Semáforos (funciones puras, fáciles de probar)
//   🟢 verde: todo en orden
//   🟡 amarillo: documentos -> inicia el mes del vencimiento (la verificación ambiental, desde 60 días antes);
//                servicios  -> faltan 2,000 km o menos; daños -> reportado, antes de ingresar al taller
//   🔴 rojo: venció (el día del vencimiento ya cuenta), se rebasó el kilometraje, o la unidad está en el taller
//   ⚪ sin dato
// ---------------------------------------------------------------------------

const SEVERIDAD = { sin_dato: 0, verde: 1, amarillo: 2, rojo: 3 };
const PUNTO = { verde: '🟢', amarillo: '🟡', rojo: '🔴', sin_dato: '⚪' };

function peorNivel(niveles) {
    return niveles.reduce((peor, n) => (SEVERIDAD[n] > SEVERIDAD[peor] ? n : peor), 'sin_dato');
}

// Para el semáforo general de una unidad: lo que falta capturar cuenta como amarillo
function nivelGeneral(niveles) {
    const peor = peorNivel(niveles);
    if (niveles.includes('rojo')) return 'rojo';
    if (niveles.includes('amarillo') || niveles.includes('sin_dato')) return 'amarillo';
    return peor === 'sin_dato' ? 'amarillo' : 'verde';
}

function nivelPorFecha(vigencia, hoy, config = {}, diasExtra = 0) {
    if (!vigencia || !fechaValida(vigencia)) return { nivel: 'sin_dato', texto: 'Sin fecha capturada' };
    const dias = diasEntre(hoy, vigencia);
    if (dias <= 0) {
        return { nivel: 'rojo', dias, texto: dias === 0 ? 'Vence hoy' : `Vencido hace ${-dias} día(s)` };
    }
    const mismoMes = hoy.slice(0, 7) === vigencia.slice(0, 7);
    if (mismoMes || dias <= Math.max(diasExtra || 0, config.diasAvisoMinimo || 0)) {
        return { nivel: 'amarillo', dias, texto: `Vence en ${dias} día(s)` };
    }
    return { nivel: 'verde', dias, texto: `Vigente · faltan ${dias} días` };
}

function nivelServicio(servicio, kmActual, hoy, config = {}, promedio = null) {
    const sinIntervalo = !(numero(servicio.intervaloKm) > 0) && !(numero(servicio.intervaloMeses) > 0);
    if (sinIntervalo) {
        return { nivel: 'sin_dato', definido: false, texto: 'Sin intervalo definido (ver la especificación de la agencia)', proximoKm: null, proximaFecha: null };
    }
    const partes = [];
    const umbral = config.umbralKmAmarillo == null ? 2000 : config.umbralKmAmarillo;
    let proximoKm = null;
    let proximaFecha = null;

    if (numero(servicio.intervaloKm) > 0 && numero(servicio.ultimoKm) !== null) {
        proximoKm = numero(servicio.ultimoKm) + numero(servicio.intervaloKm);
        if (kmActual === null) {
            partes.push({ nivel: 'sin_dato', texto: 'Falta el kilometraje actual' });
        } else {
            const restante = proximoKm - kmActual;
            if (restante < 0) partes.push({ nivel: 'rojo', texto: `Rebasado por ${Math.abs(restante).toLocaleString('es-MX')} km` });
            else if (restante === 0) partes.push({ nivel: 'rojo', texto: 'Toca servicio ahora' });
            else {
                const estimado = promedio > 0 ? ` (~${Math.max(1, Math.round(restante / promedio))} día(s) a ${Math.round(promedio)} km/día)` : '';
                partes.push({ nivel: restante <= umbral ? 'amarillo' : 'verde', texto: `Faltan ${restante.toLocaleString('es-MX')} km${estimado}` });
            }
        }
    }

    if (numero(servicio.intervaloMeses) > 0 && fechaValida(servicio.ultimaFecha)) {
        proximaFecha = sumarMeses(servicio.ultimaFecha, numero(servicio.intervaloMeses));
        partes.push(nivelPorFecha(proximaFecha, hoy, config));
    }

    if (partes.length === 0) {
        return { nivel: 'sin_dato', definido: true, texto: 'Falta registrar el último servicio', proximoKm, proximaFecha };
    }
    const ordenadas = partes.slice().sort((a, b) => SEVERIDAD[b.nivel] - SEVERIDAD[a.nivel]);
    return { nivel: ordenadas[0].nivel, definido: true, texto: ordenadas.map(p => p.texto).join(' · '), proximoKm, proximaFecha };
}

// Ciclo de un daño físico: 🟡 desde que se reporta hasta el día de ingreso al taller,
// 🔴 mientras la unidad está en el taller, y al salir queda resuelto (🟢, ya no se muestra).
const TIPOS_DANIO = { hojalateria: 'Hojalatería', pintura: 'Pintura', ambos: 'Hojalatería y pintura' };

function nivelDanio(danio, hoy) {
    if (danio.salida && fechaValida(danio.salida) && diasEntre(hoy, danio.salida) <= 0) return null; // ya salió: resuelto
    const tipo = TIPOS_DANIO[danio.tipo] || 'Daño físico';
    const detalle = danio.descripcion ? ` · ${danio.descripcion}` : '';
    if (danio.ingreso && fechaValida(danio.ingreso) && diasEntre(hoy, danio.ingreso) <= 0) {
        return {
            nivel: 'rojo', etiqueta: `${tipo} · EN TALLER`,
            texto: `Ingresó el ${fechaCorta(danio.ingreso)}` + (danio.salida && fechaValida(danio.salida) ? ` · salida estimada ${fechaCorta(danio.salida)}` : ' · salida sin fecha') + detalle
        };
    }
    if (danio.ingreso && fechaValida(danio.ingreso)) {
        return { nivel: 'amarillo', etiqueta: `${tipo} · daño reportado`, texto: `Ingresa al taller el ${fechaCorta(danio.ingreso)} (faltan ${diasEntre(hoy, danio.ingreso)} día(s))${detalle}` };
    }
    return { nivel: 'amarillo', etiqueta: `${tipo} · daño reportado`, texto: `Falta la fecha de ingreso al taller${detalle}` };
}

const DOCUMENTOS_VEHICULO = [
    ['tarjeta', 'Tarjeta de circulación'],
    ['verificacion', 'Verificación ambiental'],
    ['seguro', 'Seguro']
];

function evaluarOperador(operador, hoy, config) {
    const r = nivelPorFecha(operador.licencia && operador.licencia.vigencia, hoy, config);
    return { etiqueta: 'Licencia de manejo', fecha: operador.licencia && operador.licencia.vigencia, ...r };
}

function evaluarVehiculo(vehiculo, operador, hoy, config, promedio = null) {
    const items = [];
    for (const [clave, nombre] of DOCUMENTOS_VEHICULO) {
        const doc = (vehiculo.documentos || {})[clave] || {};
        const diasExtra = clave === 'verificacion' ? (config.diasVerificacion == null ? 60 : config.diasVerificacion) : 0;
        items.push({ tipo: 'documento', etiqueta: nombre, fecha: doc.vigencia || '', ...nivelPorFecha(doc.vigencia, hoy, config, diasExtra) });
    }
    for (const danio of vehiculo.danios || []) {
        const r = nivelDanio(danio, hoy);
        if (r) items.push({ tipo: 'daño', ...r });
    }
    if (operador) {
        items.push({ tipo: 'documento', ...evaluarOperador(operador, hoy, config), etiqueta: `Licencia de ${operador.nombre}` });
    }
    const km = vehiculo.km && numero(vehiculo.km.valor) !== null ? numero(vehiculo.km.valor) : null;
    for (const servicio of vehiculo.servicios || []) {
        items.push({ tipo: 'servicio', etiqueta: servicio.nombre, ...nivelServicio(servicio, km, hoy, config, promedio) });
    }
    // Los servicios sin intervalo definido se muestran, pero no cuentan para el semáforo general
    const agencia = { va: Boolean(vehiculo.agencia && vehiculo.agencia.va), ...(vehiculo.agencia || {}) };
    return { nivel: nivelGeneral(items.filter(i => i.definido !== false).map(i => i.nivel)), items, agencia };
}

// ---------------------------------------------------------------------------
// Servicios de arranque. OJO: son valores GENÉRICOS, no de fábrica de cada modelo.
// Deben corregirse con el manual de cada unidad (por eso se marca la fuente).
// ---------------------------------------------------------------------------

function serviciosPorDefecto() {
    // [nombre, cada km, cada meses]  (null = sin intervalo definido: se captura según la agencia)
    const base = [
        ['Aceite y filtro de motor', 10000, 12],
        ['Filtro de aire', 20000, 24],
        ['Filtro de cabina', 20000, 12],
        ['Filtro de combustible', 40000, 48],
        ['Bujías', 40000, 48],
        ['Cadena / banda de distribución', null, null],
        ['Anticongelante', 60000, 36],
        ['Aceite de transmisión', 60000, 48],
        ['Líquido de frenos', null, 24],
        ['Revisión de frenos', 20000, 12]
    ];
    return base.map(([nombre, km, meses]) => ({
        id: nuevoId('srv'), nombre, intervaloKm: km, intervaloMeses: meses,
        ultimoKm: null, ultimaFecha: '', fuente: 'genérico (verificar con la especificación de la agencia)'
    }));
}

function nuevoId(prefijo) {
    return `${prefijo}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
}

// --- Glue de módulo (añadido en la migración) ---
// nivelDanio() usa fechaCorta(), que en el archivo original vivía en la
// sección HTML (hoy en ./vistas.js). Para que este módulo sea autónomo y
// sin requires circulares, se incluye aquí la misma función de una línea,
// idéntica a la del original; la copia que usan las páginas sigue en
// vistas.js.
const fechaCorta = (iso) => (iso && fechaValida(iso)) ? iso.split('-').reverse().join('/') : '—';

module.exports = {
    fechaValida, diasEntre, sumarMeses, numero, texto,
    SEVERIDAD, PUNTO, peorNivel, nivelGeneral,
    nivelPorFecha, nivelServicio, TIPOS_DANIO, nivelDanio,
    DOCUMENTOS_VEHICULO, evaluarOperador, evaluarVehiculo,
    serviciosPorDefecto, nuevoId
};
