# 🚀 TAOS Fleet & Operations Platform

Plataforma integral, unificada e inteligente para la gestión de transporte ejecutivo, monitoreo satelital en tiempo real, control de flota, mantenimiento preventivo/correctivo y automatización operativa para **TAOS**.

---

## 📌 ¿Qué es este sistema y hacia dónde se dirige?

Este software no es un proyecto aislado; constituye el **core backend unificado** de una solución integral diseñada para controlar toda la operación de transporte ejecutivo y turístico. El ecosistema abarca:

1. **Monitoreo Satelital y Mapa Interactivo (GPS):** Recepción en tiempo real de las tramas de geolocalización de las unidades (`/api/gps`) reflejadas en tableros interactivos para la supervisión de la flota.
2. **Control Integral de Mantenimiento:** Gestión de servicios mecánicos, hojalatería, pintura y verificaciones ambientales mediante semáforos de estado para asegurar la disponibilidad operativa.
3. **Semáforos y Registros de Puntualidad:** Seguimiento automatizado del desempeño de los operadores, con métricas de puntualidad y reportes matutinos diarios integrados con Inteligencia Artificial.
4. **Expediente e Historial del Operador:** Control individualizado por chofer, bitácora de viajes realizados, confirmación de servicios culminados con éxito y consulta de acumulados históricos accesibles de manera interactiva (por ejemplo, consultándoselo directamente a Gemini).
5. **Portal Móvil para Operadores:** Acceso móvil directo para que cada operador consulte su información personal, realice trámites de aclaraciones de puntualidad, reporte incidencias, suba registros fotográficos (como evidencias en caso de accidentes) y gestione su día a día sin requerir privilegios de servidor.
6. **Automatización Inteligente con WhatsApp:** Envío de reportes de tráfico de la CDMX generados automáticamente a las 5:30 a. m. mediante búsqueda web en tiempo real (Anthropic Claude), además de alertas y notificaciones a grupos de trabajo.

---

## 🛠️ Arquitectura Tecnológica

El sistema está desarrollado con tecnologías modernas y ligeras optimizadas para la nube (Render):

* **Node.js & Express:** Servidor backend, manejo de APIs RESTful y rutas web.
* **WhatsApp Web API (`whatsapp-web.js`):** Automatización de mensajería, sesión persistente y gestión de chats.
* **Node-Cron:** Programador de tareas automáticas para los reportes diarios.
* **Puppeteer:** Automatización de navegador para mantener la sesión activa de WhatsApp en entornos en la nube.

El detalle de componentes y flujos está en [`docs/arquitectura.md`](docs/arquitectura.md).

---

## 📂 Estructura del Repositorio

```
server.js                  Núcleo del servidor: endpoints GPS, WhatsApp y tareas programadas.
flota.js                   Punto de entrada compatible: reexporta src/flota/rutas.js.
src/
  flota/
    rutas.js               Módulo de flota: rutas /flota y /flota/admin, tablero y capturas.
    semaforos.js           Funciones puras de semáforos (documentos, servicios, daños).
    datos.js               Carga/guardado del JSON de flota, con migración v1 -> v2.
    vistas.js              HTML, estilos y campos de las páginas de flota.
  seguridad/
    validacion.js          Validadores/depuradores de todas las entradas.
    entradas.js            Adaptadores de canal: chatbot WhatsApp, cámara, tramas GPS.
    salida.js              Escape HTML, cabeceras de seguridad, tokens y límite de tasa.
    index.js               Punto único de importación de la capa de seguridad.
tests/                     Pruebas con el runner nativo de Node (node:test).
docs/                      Arquitectura, modelo de datos y seguridad.
legacy/                    Copias íntegras de server.js y flota.js tal como operaban
                           antes de la reorganización (respaldo histórico).
.wwebjs_auth/              Persistencia local de la sesión de WhatsApp y de los JSON
                           de datos (taos-datos.json, taos-flota.json). No se versiona.
```

> **Nota de migración:** el código se reorganizó sin cambiar su lógica.
> Cada archivo de `src/flota/` es un bloque contiguo y fiel del `flota.js`
> original (conservado en `legacy/`), con el «glue» de módulos documentado
> en la cabecera de cada archivo.

---

## 🔐 Seguridad

La plataforma incluye una capa de seguridad propia en `src/seguridad/`:

* **Entradas depuradas:** ningún dato externo entra sin validación
  (textos, fechas, montos, placas, ids, teléfonos, coordenadas GPS).
* **Canales sin captura manual:** chatbot de WhatsApp con comandos
  estructurados, evidencias por cámara fotográfica con validación de
  metadatos y huella SHA-256, y tramas GPS de servicios automatizados.
* **Salidas depuradas:** escape HTML centralizado y cabeceras HTTP de
  seguridad para Express.
* **Acceso por token:** comparación en tiempo constante
  (`crypto.timingSafeEqual`) con jerarquía admin/visor y limitador de
  tasa en memoria contra fuerza bruta.

Detalle y plan de integración paso a paso: [`docs/seguridad.md`](docs/seguridad.md).

---

## ⚙️ Variables de Entorno (Configuración en Render)

Para que la aplicación opere correctamente en producción, debes configurar las siguientes variables (ver también `.env.example`):

| Variable | Descripción |
| :--- | :--- |
| `PORT` | Puerto del servidor (por defecto 3000). |
| `WHATSAPP_PAIR_PHONE` | Número telefónico para vincular WhatsApp. |
| `WHATSAPP_REPORTE_DESTINO` | ID del chat o grupo de destino para los reportes (`@g.us` o `@c.us`). |
| `ADMIN_TOKEN` | Token secreto de acceso para paneles administrativos. |
| `VISOR_TOKEN` | Token para tableros de lectura de flota. |
| `ANTHROPIC_API_KEY` | Llave de API de Anthropic para la generación de reportes de tráfico con IA. |
| `WWEBJS_DATA_PATH` | Carpeta de persistencia de la sesión de WhatsApp y los JSON (en Render, el disco persistente). |

---

## ▶️ Puesta en marcha

```bash
npm install   # instala dependencias y el Chromium de Puppeteer (postinstall)
npm start     # arranca el servidor (node server.js)
npm run dev   # desarrollo, con recarga al guardar (node --watch)
```

## ✅ Pruebas

```bash
npm test      # node --test tests/
```

Las pruebas cubren las funciones puras de semáforos
(`tests/semaforos.test.js`: reglas de vencimientos, servicios por km y por
fecha, daños y semáforo general) y la capa de seguridad
(`tests/validacion.test.js`: cada validador, los adaptadores de canal, el
escape de salidas y el control de acceso por token).

---

## 📄 Licencia

MIT — ver [`LICENSE`](LICENSE).
