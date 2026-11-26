# Seguridad

La capa de seguridad vive en `src/seguridad/` y se importa desde un solo
punto: `const seguridad = require('./src/seguridad');`

## 1. Entradas: nadie captura a mano si puede evitarse

La captura manual es la mayor fuente de errores (typos en kilometrajes,
fechas en formatos mezclados, montos con comas). Por eso toda entrada pasa
por **validadores puros** (`src/seguridad/validacion.js`) que devuelven
`{ ok, valor }` o `{ ok: false, errores }`:

| Validador | Qué depura |
| :--- | :--- |
| `validarTexto` / `validarTextoMultilinea` | Longitud, caracteres de control, espacios |
| `validarFechaISO` | Formato AAAA-MM-DD estricto y fecha real; opción `noFutura` |
| `validarNumero` / `validarMonto` / `validarKilometraje` / `validarAnio` | Comas de miles, rangos sanos, redondeo a centavos |
| `validarPlacas` | Mayúsculas sin guiones; exige letras + números |
| `validarId` | Solo `[A-Za-z0-9_-]`, como los ids del proyecto (`km_…`, `srv_…`) |
| `validarTelefono` | Normaliza a dígitos con código de país (10 dígitos MX -> `52…`) |
| `validarCoordenadas` | Latitud -90..90, longitud -180..180; rechaza el 0,0 «sin señal» |
| `validarFormatoToken` | Mínimo 8 caracteres, sin espacios |

### Canales de entrada (adaptadores)

`src/seguridad/entradas.js` normaliza cada canal al mismo formato interno
`{ canal, tipo, datos, recibidoEn }`, ya validado:

- **Chatbot de WhatsApp** (`desdeChatbotWhatsApp`): comandos estructurados
  `KM <placas> <km> [fecha]`, `GASTO <placas> <monto> <concepto>`,
  `DANIO <placas> <tipo> <descripción>`, `AYUDA`. Si algo no cuadra, el
  operador recibe el motivo exacto y el formato esperado en el mismo chat.
- **Cámara fotográfica** (`desdeCamaraFoto`): evidencias sin teclear —
  valida tipo de imagen (JPEG/PNG/WebP/HEIC), tamaño máximo 15 MB, GPS de
  la foto si viene, y genera folio propio + huella SHA-256 del contenido
  para detectar duplicados o alteraciones.
- **Servicios automatizados** (`desdeTramaGPS`): tramas GPS estrictas;
  una trama fuera de rango se descarta entera y nunca contamina el mapa.

## 2. Salidas depuradas

`src/seguridad/salida.js`:

- **`escaparHtml`** — la misma función que el proyecto ya usa (`esc` en
  flota, `escaparHtml` en server.js), centralizada: todo texto de usuario
  que se imprime en una página pasa por ella.
- **`cabecerasSeguridad`** — middleware Express: `nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` y un CSP
  conservador que permite los estilos en línea que las páginas ya usan.
- **CSV** — las exportaciones del módulo de flota ya escapan comillas
  duplicándolas (ver `enviarCsv` en `src/flota/rutas.js`).

## 3. Acceso por token y límite de tasa

- **`tokensIguales`** compara con `crypto.timingSafeEqual` sobre resúmenes
  SHA-256 (longitud fija): el tiempo de respuesta no filtra cuántos
  caracteres coinciden, a diferencia de un `===` directo.
- **`crearControlAcceso({ tokenAdmin, tokenVisor })`** devuelve `rolDe`,
  `cumple` y el middleware `exigirRol('admin' | 'visor')`, con la jerarquía
  del proyecto: admin puede todo, visor solo lectura. Busca el token en
  `?token=`, en el cuerpo o en la cabecera `x-token`.
- **`crearLimitadorTasa({ ventanaMs, maximo })`** — contador en memoria
  por IP + ruta (middleware) o por clave arbitraria (`permitir`), con
  respuesta 429 y `Retry-After` al exceder la ventana.

## 4. Secretos y datos

- Los tokens y la llave de Anthropic viven solo en variables de entorno
  (ver `.env.example`); el repositorio no contiene ninguno.
- `.gitignore` excluye `.wwebjs_auth/` (la sesión vinculada de WhatsApp)
  y los JSON de datos de la operación real.

## 5. Pendientes de integración (a propósito, sin romper producción)

`server.js` y `src/flota/rutas.js` son copias fieles del código en
producción y **conservan su comprobación de token original** (con `!==` en
`validarAdmin` y en `iguales`/`rolDe` de flota). La integración segura,
paso a paso y sin cambiar rutas ni comportamiento visible:

1. En `server.js`, montar `cabecerasSeguridad` tras crear la app y
   sustituir la comparación de `validarAdmin` por `tokensIguales`.
2. En `src/flota/rutas.js`, sustituir `iguales` por
   `seguridad.salida.tokensIguales` (misma firma y mismo resultado).
3. En `POST /api/gps`, pasar el cuerpo por `desdeTramaGPS` y responder
   400 con sus `errores` cuando la trama no sea válida.
4. Conectar el chatbot: en el manejador de mensajes de WhatsApp, pasar el
   texto por `desdeChatbotWhatsApp` y, si el registro es válido,
   despacharlo según `registro.tipo` (kilometraje, gasto, daño).
5. Aplicar `crearLimitadorTasa` a las rutas con token (`/grupos`,
   `/flota`, `/flota/admin`) para frenar la fuerza bruta.

Cada paso es independiente y reversible; ninguno se aplicó todavía porque
la prioridad de esta migración fue no alterar el comportamiento del
sistema que está operando.
