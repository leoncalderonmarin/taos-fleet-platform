// =============================================================================
// TAOS · src/seguridad/salida.js
// Capa de seguridad — depuración de SALIDAS y control de acceso.
//
// Tres piezas:
//   1. escaparHtml ......... todo texto que se imprime en una página pasa
//                            por aquí (es la función que el proyecto ya
//                            usa en server.js y flota.js, centralizada).
//   2. cabecerasSeguridad .. middleware de Express con las cabeceras HTTP
//                            básicas de protección del navegador.
//   3. Autorización ........ comparación de tokens en TIEMPO CONSTANTE
//                            (crypto.timingSafeEqual) y limitador de tasa
//                            en memoria contra intentos repetidos.
//
// Nota de integración: server.js y src/flota/rutas.js traen su propia
// comprobación de token con «!==» (comparación normal). Esta capa ofrece
// el reemplazo seguro; el plan de integración está en docs/seguridad.md.
// =============================================================================

'use strict';

const crypto = require('crypto');

// --- 1. Escape de HTML -------------------------------------------------------
// Idéntica a la función esc()/escaparHtml() que ya usa el proyecto: se
// centraliza aquí para que exista una sola versión que mantener y probar.
function escaparHtml(valor) {
    return String(valor == null ? '' : valor)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// --- 2. Cabeceras de seguridad para Express ----------------------------------
// Pensadas para las páginas del proyecto (HTML generado en el servidor con
// estilos en línea, como ya hace flota.js): por eso el CSP permite estilos
// 'unsafe-inline' pero bloquea scripts externos y el embebido en marcos.
function cabecerasSeguridad(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy',
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
        "script-src 'self'; frame-ancestors 'none'; base-uri 'self'");
    if (typeof next === 'function') next();
}

// --- 3. Autorización por token en tiempo constante ---------------------------
// Comparar tokens con «===» permite, en teoría, adivinarlos midiendo el
// tiempo de respuesta. Aquí ambos lados se resumen con SHA-256 (longitud
// fija) y se comparan con timingSafeEqual: el tiempo ya no depende de
// cuántos caracteres coinciden.
function tokensIguales(recibido, esperado) {
    if (!recibido || !esperado) return false;
    const a = crypto.createHash('sha256').update(String(recibido)).digest();
    const b = crypto.createHash('sha256').update(String(esperado)).digest();
    return crypto.timingSafeEqual(a, b);
}

// Crea el juego de funciones de acceso a partir de los tokens del entorno.
// Jerarquía del proyecto: admin puede todo; visor solo lectura.
function crearControlAcceso({ tokenAdmin = '', tokenVisor = '' } = {}) {
    function rolDe(token) {
        if (tokenAdmin && tokensIguales(token, tokenAdmin)) return 'admin';
        if (tokenVisor && tokensIguales(token, tokenVisor)) return 'visor';
        return null;
    }

    function cumple(rol, minimo) {
        if (minimo === 'admin') return rol === 'admin';
        if (minimo === 'visor') return rol === 'admin' || rol === 'visor';
        return false;
    }

    // Middleware de Express: busca el token en ?token=, en el cuerpo o en
    // la cabecera x-token (el proyecto lo pasa por query/body en sus
    // formularios; la cabecera queda lista para clientes automatizados).
    function exigirRol(minimo) {
        return function (req, res, next) {
            if (!tokenAdmin && !tokenVisor) {
                return res.status(503).send('Deshabilitado: define ADMIN_TOKEN y/o VISOR_TOKEN en el servidor.');
            }
            const token = (req.query && req.query.token) ||
                          (req.body && req.body.token) ||
                          req.get('x-token') || '';
            const rol = rolDe(token);
            if (!cumple(rol, minimo)) {
                return res.status(403).send('Clave incorrecta o sin permiso para esta sección.');
            }
            req.rolTaos = rol;
            return next();
        };
    }

    return { rolDe, cumple, exigirRol, tokensIguales };
}

// --- Limitador de tasa simple en memoria -------------------------------------
// Cuenta intentos por clave (IP + ruta, por ejemplo) dentro de una ventana
// de tiempo. Al pasar el máximo, responde 429 hasta que la ventana expira.
// Es deliberadamente simple: vive en memoria del proceso, suficiente para
// frenar la fuerza bruta contra los tokens en un servicio de este tamaño.
function crearLimitadorTasa({ ventanaMs = 60000, maximo = 60 } = {}) {
    const cubetas = new Map(); // clave -> { inicio, conteo }

    function limpiar(ahora) {
        for (const [clave, c] of cubetas) {
            if (ahora - c.inicio >= ventanaMs) cubetas.delete(clave);
        }
    }

    // Uso como middleware de Express.
    function middleware(req, res, next) {
        const ahora = Date.now();
        const clave = `${req.ip || 'sin-ip'}:${req.path || ''}`;
        let c = cubetas.get(clave);
        if (!c || ahora - c.inicio >= ventanaMs) {
            c = { inicio: ahora, conteo: 0 };
            cubetas.set(clave, c);
        }
        c.conteo += 1;
        if (cubetas.size > 10000) limpiar(ahora); // red de seguridad de memoria
        if (c.conteo > maximo) {
            res.setHeader('Retry-After', Math.ceil((ventanaMs - (ahora - c.inicio)) / 1000));
            return res.status(429).send('Demasiados intentos. Espera un momento y vuelve a intentarlo.');
        }
        return next();
    }

    // Uso programático (chatbot, servicios): devuelve true si se permite.
    function permitir(clave) {
        const ahora = Date.now();
        let c = cubetas.get(clave);
        if (!c || ahora - c.inicio >= ventanaMs) {
            c = { inicio: ahora, conteo: 0 };
            cubetas.set(clave, c);
        }
        c.conteo += 1;
        return c.conteo <= maximo;
    }

    return { middleware, permitir };
}

module.exports = {
    escaparHtml,
    cabecerasSeguridad,
    tokensIguales,
    crearControlAcceso,
    crearLimitadorTasa
};
