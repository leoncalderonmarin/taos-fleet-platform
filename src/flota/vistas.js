// =============================================================================
// TAOS · src/flota/vistas.js
// Constantes HTML/estilos y funciones de página del módulo de flota.
//
// PROCEDENCIA: bloque íntegro y contiguo del flota.js original
// (líneas 225 a 278 de legacy/flota.js), sin cambiar ni una línea.
// Glue añadido: este comentario, el require de fechaValida (la usa
// fechaCorta, y vive en ./semaforos.js) y el module.exports del final.
// =============================================================================

const { fechaValida } = require('./semaforos');

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------

const esc = (valor) => String(valor == null ? '' : valor)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const ESTILOS = `<style>
 body{font-family:Arial,sans-serif;background:#f4f4f9;color:#222;margin:0;padding:14px;max-width:980px;margin:0 auto}
 h1{margin:4px 0 2px;font-size:22px} h2{font-size:18px;margin:18px 0 8px} h3{font-size:15px;margin:12px 0 6px}
 .sub{color:#555;font-size:13px;margin-bottom:10px}
 table{width:100%;border-collapse:collapse;background:#fff;font-size:13px}
 th,td{border:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top} th{background:#eef0f4}
 .resumen{display:flex;gap:8px;margin:10px 0;flex-wrap:wrap}
 .chip{background:#fff;border:1px solid #ddd;border-radius:10px;padding:8px 14px;font-weight:bold;font-size:15px}
 .tarjeta,details{background:#fff;border:1px solid #ddd;border-radius:10px;padding:10px;margin:10px 0}
 summary{font-weight:bold;cursor:pointer}
 label{display:block;font-size:13px;color:#444;margin-top:8px}
 input,select,textarea{width:100%;box-sizing:border-box;padding:9px;font-size:16px;border:1px solid #bbb;border-radius:6px;margin-top:3px}
 button,.boton{display:inline-block;margin-top:10px;padding:10px 14px;font-size:15px;border:0;border-radius:6px;background:#1d4ed8;color:#fff;text-decoration:none}
 .peligro{background:#b91c1c} .gris{background:#475569}
 .rojo{color:#b91c1c;font-weight:bold} .amarillo{color:#a16207;font-weight:bold} .verde{color:#15803d} .sin_dato{color:#6b7280}
 .aviso{background:#ecfdf5;border:1px solid #6ee7b7;border-radius:8px;padding:8px;margin:8px 0}
 .error{background:#fef2f2;border:1px solid #fca5a5;border-radius:8px;padding:8px;margin:8px 0}
 .pequeno{font-size:12px;color:#666}
 .interruptor{display:flex;align-items:center;gap:12px;font-size:15px;margin-top:4px}
 .interruptor input{-webkit-appearance:none;appearance:none;width:54px;height:30px;min-width:54px;border-radius:30px;background:#dc2626;position:relative;margin:0;padding:0;border:0;transition:.2s}
 .interruptor input::after{content:'';position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:.2s}
 .interruptor input:checked{background:#16a34a} .interruptor input:checked::after{left:27px}
 @media print{.noimprimir{display:none} body{background:#fff;padding:0} .tarjeta,details{border:0}}
</style>`;

const pagina = (titulo, cuerpo) => `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>${ESTILOS}</head><body>${cuerpo}</body></html>`;

const campo = (etiqueta, nombre, valor = '', extra = '') =>
    `<label>${esc(etiqueta)}<input name="${nombre}" value="${esc(valor)}" ${extra}></label>`;
const campoFecha = (etiqueta, nombre, valor = '') => campo(etiqueta, nombre, valor, 'type="date"');
const campoNumero = (etiqueta, nombre, valor = '') => campo(etiqueta, nombre, valor, 'inputmode="decimal"');
const area = (etiqueta, nombre, valor = '') =>
    `<label>${esc(etiqueta)}<textarea name="${nombre}" rows="3" maxlength="600">${esc(valor)}</textarea></label>`;
const selector = (etiqueta, nombre, opciones, valor) =>
    `<label>${esc(etiqueta)}<select name="${nombre}">${opciones.map(([v, t]) =>
        `<option value="${esc(v)}"${String(v) === String(valor) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

const insigniaAgencia = (a = {}) => a.va
    ? `<div class="pequeno">Agencia: 🟢 <b>SÍ</b>${a.agencia ? ' · ' + esc(a.agencia) : ''}${a.garantiaKm != null ? ' · garantía hasta ' + Number(a.garantiaKm).toLocaleString('es-MX') + ' km' : ''}${a.garantiaFecha ? ' / ' + esc(fechaCorta(a.garantiaFecha)) : ''}</div>`
    : '<div class="pequeno">Agencia: 🔴 NO</div>';

const nombreCompleto = (o) => [o.nombre, o.apellido1, o.apellido2].filter(Boolean).join(' ');
const nombreUnidad = (v) => [v.marca, v.modelo, v.anio].filter(Boolean).join(' ') + (v.placas ? ` (${v.placas})` : '');
const fechaCorta = (iso) => (iso && fechaValida(iso)) ? iso.split('-').reverse().join('/') : '—';

// --- Glue de módulo (añadido en la migración) ---
module.exports = {
    esc, ESTILOS, pagina, campo, campoFecha, campoNumero, area, selector,
    insigniaAgencia, nombreCompleto, nombreUnidad, fechaCorta
};
