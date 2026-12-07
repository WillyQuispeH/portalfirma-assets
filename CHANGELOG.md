# CHANGELOG

Historial de cambios por aplicación y servicio. Versionado semántico (MAJOR.MINOR.PATCH) independiente por servicio.
Las versiones vigentes están en [VERSION.md](./VERSION.md).

---

## [2026-12-07] Revisión notarial (asset-notary) y mensajes sin responder por WhatsApp — Willy Quispe
**Rama:** `migracion-react-y-api`
**Servicios:** `api` 1.2.1 → 1.3.0 · `asset-admin` 1.2.0 → 1.3.0 · `asset-notary` (nuevo) 1.0.0 · `desktop` 0.18.33 → 0.18.34

### api — v1.3.0 (MINOR)
**Fecha:** 2026-12-07
**Descripción:** Revisión notarial: el corredor manda un documento a la notaría con un link; la notaría lo ve, baja el Word, sube su versión o lo aprueba, y la versión final se envía a firmar. Además, los mensajes de WhatsApp que el servidor no alcanzó a responder quedan guardados y a la vista de soporte.

Archivos modificados:
- controllers / services
  - `api/src/documentos/revision-notarial.ts` [NUEVO]:
    - `RevisionNotarialService`: crear (Word o PDF → las dos versiones en R2), subir versión, marcar final (con `pdfSha256`), reabrir, anular, nuevo link y PDF de la final para firmar.
    - `RevisionNotarialController` (`/v1/revisiones-notariales`, con sesión y por corredora).
    - `NotaryController` (`/v1/notary/:token`, `@Publico` con `@Throttle`): ver la revisión, bajar PDF/Word, `versiones/:n/ver` (PDF en línea, sin CSP, `no-store`), subir versión y aprobar.
    - El link es un token largo que vence; en la base queda su hash (`tokenHash`) y el token cifrado (`tokenCifrado`, `CifradoService`) para volver a copiar el mismo link.
  - `api/src/documentos/adobe-pdf.ts` [NUEVO]: `AdobePdfService`, conversión Word ↔ PDF con Adobe PDF Services (OAuth server-to-server).
  - `api/src/app.module.ts` [ACTUALIZADO]: registra los controladores y servicios nuevos.
  - `api/src/main.ts` [ACTUALIZADO]: cuerpo de hasta 30 MB en `/v1/revisiones-notariales` y `/v1/notary`.
  - `api/src/whatsapp/equipo.ts` [ACTUALIZADO]:
    - `anotarSinResponder`: guarda en el vínculo (`sinResponder`, máx. 30) lo que escribió el corredor cuando el servidor no pudo responder.
    - `anotarRespuestaAsset`: la respuesta que manda su Asset (escritorio) entra en la conversación del asistente que firma («*Nombre* · …»).
    - Lo pendiente se junta con el mensaje nuevo (`juntar`) y se relee el vínculo antes de guardar para no pisar lo anotado mientras la IA respondía.
  - `api/src/whatsapp/ejecutivo.ts` [ACTUALIZADO]: llama a `anotarRespuestaAsset` al enviar y a `anotarSinResponder` cuando nadie contesta.
  - `api/src/soporte/soporte.ts` [ACTUALIZADO]: `hilos` devuelve también `sinResponder`.
- config
  - `api/src/config/env.ts` [ACTUALIZADO]: `ADOBE_CLIENT_ID`, `ADOBE_CLIENT_SECRET`, `ADOBE_URL` (solo pruebas) y `NOTARY_URL_PUBLICA`.
- models / migrations
  - `api/prisma/schema.prisma` [ACTUALIZADO]: modelos `RevisionNotarial` y `RevisionVersion`; relación `revisionesNotariales` en `Corredora`.
  - `api/prisma/migrations/20261207162633_revisiones_notariales/migration.sql` [NUEVO]: tablas `revisiones_notariales` y `revision_versiones`.
  - `api/prisma/migrations/20261207190148_revision_link_cifrado/migration.sql` [NUEVO]: columna `token_cifrado`.
- tests
  - `api/test/revision-notarial-e2e.js` [NUEVO]: flujo completo con Adobe falso (27 pruebas): crear, ver por link, subir versión, aprobar, final, reabrir, anular, volver a copiar el link.
  - `api/test/notary-pagina-e2e.js` [NUEVO]: la página de la notaría en Chromium (visor sin iframe, sin scroll, descarga del Word, aprobar, estado cerrado).

### asset-admin — v1.3.0 (MINOR)
**Fecha:** 2026-12-07
**Descripción:** En Usuario › WhatsApp, soporte ve los mensajes que el equipo no alcanzó a responder.

Archivos modificados:
- components
  - `asset-admin/src/components/functional/Usuario.tsx` [ACTUALIZADO]: bloque «Sin respuesta» con los mensajes pendientes.
- interfaces
  - `asset-admin/src/store/interfaces/soporte.interface.ts` [ACTUALIZADO]: `IHiloWhatsApp.sinResponder`.

### asset-notary — v1.0.0 (nuevo)
**Fecha:** 2026-12-07
**Descripción:** La página que abre la notaría con el link (notary-asset.portalfirma.cl/<token>): ver el documento, bajar PDF o Word de cualquier versión, subir su versión o aprobar sin cambios. Mismo diseño que Asset escritorio, a pantalla completa y sin scroll.

Archivos modificados:
- pages
  - `asset-notary/src/app/[token]/page.tsx` [NUEVO]: cabecera, visor del documento y panel de acciones e historial.
  - `asset-notary/src/app/page.tsx`, `asset-notary/src/app/not-found.tsx` [NUEVO]: pantallas sin link o con link no válido.
  - `asset-notary/src/app/layout.tsx`, `asset-notary/src/app/globals.css` [NUEVO]: tokens de color, radios y botones del escritorio.
- components
  - `asset-notary/src/components/notaria/Cabecera.tsx`, `CabeceraRevision.tsx`, `Visor.tsx`, `Acciones.tsx`, `Historial.tsx` [NUEVO]: barra superior, banda con título y estado, visor con descargas, aprobar/subir versión y línea de versiones.
  - `asset-notary/src/components/ui/*` [NUEVO]: kit reutilizable (`Aviso`, `Avatar`, `BarraSuperior`, `Boton`, `CabeceraPagina`, `Campo`, `Etiqueta`, `Icono`, `Kpi`, `Marca`, `Pantalla`, `Spinner`, `Tarjeta`, `ZonaArchivo`, `cx`) y `VisorPdf` (pdf.js, muestra la hoja entera, zoom y páginas; sin iframe).
- lib
  - `asset-notary/src/lib/api.ts` [NUEVO]: `llamar`, tipos `Revision`/`Version`, `ErrorApi`, formatos de fecha.
  - `asset-notary/src/lib/vacio.ts` [NUEVO]: módulo vacío para `canvas` (pdf.js).
- config / despliegue
  - `asset-notary/package.json`, `yarn.lock`, `tsconfig.json`, `eslint.config.mjs`, `.gitignore`, `.dockerignore`, `AGENTS.md` [NUEVO].
  - `asset-notary/next.config.ts` [NUEVO]: reenvía `/api-asset/notary/*` a la API, cabeceras de seguridad, límites del proxy y alias de `canvas`.
  - `asset-notary/Dockerfile` [NUEVO]: imagen standalone en el puerto 4573.
  - `asset-notary/scripts/desplegar.sh`, `asset-notary/scripts/nginx/notary-asset.portalfirma.cl.conf` [NUEVO].
  - `asset-notary/public/logo.png`, `public/file.svg`, `public/pdfjs/*` [NUEVO]: logo y worker, fuentes y cmaps de pdf.js.

### desktop — v0.18.34 (PATCH)
**Fecha:** 2026-12-07
**Descripción:** Sección «Notaría» en la ficha del negocio para mandar documentos a revisión notarial; los documentos de las etapas ya no piden la sesión de Portalfirma.

Archivos modificados:
- components
  - `desktop/src/ui/components/functional/negocios/RevisionNotarial.tsx` [NUEVO] (modal-159): crear la revisión (archivo, documento, notaría, WhatsApp, correo, comentario), copiar solo el link o mandarlo por WhatsApp, versiones con su menú, subir otra versión, marcar final y enviar a firmar; `resumenNotaria`.
  - `desktop/src/ui/components/functional/negocios/FichaNegocio.tsx` [ACTUALIZADO]: quinta sección `ngPlNot` «Notaría»; el contenido de una sección puede recibir `cerrar`.
  - `desktop/src/ui/components/ui/MenuMas.tsx` [ACTUALIZADO]: z-index 1600 para que el menú se use dentro de un modal.
- services / interfaces
  - `desktop/src/revision-notarial.js` [NUEVO]: llamadas a la API (`listar`, `ver`, `crear`, `version`, `final`, `reabrir`, `anular`, `nuevoLink`, `abrir`, `pdfFinal`).
  - `desktop/src/main.js`, `desktop/src/preload.js` [ACTUALIZADO]: IPC `rn:*`.
  - `desktop/src/ui/store/services/revision-notarial.service.ts`, `desktop/src/ui/store/interfaces/revision-notarial.interface.ts` [NUEVO].
  - `desktop/src/ui/global.d.ts` [ACTUALIZADO]: tipo de `__negCtx`.
- renderer
  - `desktop/src/renderer/agenda.js`, `desktop/src/renderer/etapas.js` [ACTUALIZADO]: orden de visita, carta oferta, mandatos, promesa, contrato, acta de entrega y escritura ya no pasan por `window.members` (los arma y envía el servidor con la API de Portalfirma de la corredora).
- tests
  - `desktop/test/revision-notarial-api-e2e.js` [NUEVO]: flujo de la sección Notaría contra la API.

### Repositorio / infraestructura (sin versión)
- `docker-compose.yml` [ACTUALIZADO]: servicio `notary` (127.0.0.1:4573, solo lectura, sin privilegios).
- `start-dev.ps1` [ACTUALIZADO]: levanta asset-notary en http://localhost:3030; opción `-SinNotary`; `-Detener` también lo cierra.
- `docs/meta-revision/registro-apps-meta.md` [ACTUALIZADO]: paso de producción a `channels-asset.portalfirma.cl` (URLs y webhooks).
- `docs/meta-revision/textos-revision.md` [ACTUALIZADO]: usuario de revisión creado en producción; la clave no se guarda en git.

---

## [2026-12-04] Documentación de la API del sitio web renovada — Willy Quispe
**Rama:** `migracion-react-y-api`
**Servicios:** `api` 1.2.0 → 1.2.1

### api — v1.2.1 (PATCH)
**Fecha:** 2026-12-04
**Descripción:** `/v1/publico/docs` con diseño de documentación moderna: barra lateral por secciones, cada endpoint con sus parámetros a la izquierda y la solicitud (cURL, JavaScript, PHP) y la respuesta a la derecha; modo oscuro; sin scripts.

Archivos modificados:
- `api/src/sitio-web/docs-pagina.ts` [NUEVO]: la página (HTML + CSS, pestañas con CSS).
- `api/src/sitio-web/docs.ts` [ACTUALIZADO]: usa la página nueva; descripciones del objeto Propiedad y del cuerpo de contacto.

---

## [2026-12-04] API del sitio web de las corredoras — Willy Quispe
**Rama:** `migracion-react-y-api`
**Servicios:** `api` 1.1.0 → 1.2.0 · `asset-admin` 1.1.0 → 1.2.0 · `desktop` 0.18.32 → 0.18.33

### api — v1.2.0 (MINOR)
**Fecha:** 2026-12-04
**Descripción:** API pública para que la web propia de cada corredora muestre sus propiedades y reciba contactos como leads, con llaves por corredora y documentación.

Archivos modificados:
- controllers / services
  - `api/src/sitio-web/sitio-web.ts` [NUEVO]:
    - Llaves pública (`pk_live_…`, solo desde dominios autorizados) y secreta (`sk_live_…`, solo desde servidor), guardadas como hash en registros › `sitio_web`.
    - Qué sale en la web: lo publicado en el canal «Sitio web» y, con «publicar todo», todas las disponibles; nunca lo pausado/retirado, archivado, vendido o arrendado.
    - Rutas `GET/PUT /v1/sitio-web`, `POST/DELETE /v1/sitio-web/llaves` (ADMIN) y `/v1/soporte/sitio-web` (soporte, para asset-admin).
  - `api/src/sitio-web/publico.ts` [NUEVO]:
    - `/v1/publico`: `propiedades` (filtros, orden, páginas), `propiedades/:codigo`, `similares`, `destacadas`, `filtros`, `corredora`, `corredores`, `logo/:corredoraId`.
    - `POST /v1/publico/contacto`: crea o suma al lead (canal `web`), avisa por WhatsApp al captador; trampa para robots y 5 envíos por minuto.
  - `api/src/sitio-web/docs.ts` [NUEVO]:
    - Documentación en `/v1/publico/docs` y OpenAPI 3.1 en `/v1/publico/openapi.json`.
  - `api/src/main.ts` [ACTUALIZADO]:
    - CORS y `Cross-Origin-Resource-Policy` para `/v1/publico`.
  - `api/src/propiedades/feeds.ts` [ACTUALIZADO]:
    - La dirección de los feeds de portales llevaba `/feeds/…` sin `/v1`.
- tests
  - `api/test/sitio-web-unit.js` [NUEVO]: 47 pruebas (qué sale, filtros, privacidad, dominios, documentación).
  - `api/test/feeds-unit.js` [ACTUALIZADO]: base pública sin `/v1`, como en producción.

### asset-admin — v1.2.0 (MINOR)
**Fecha:** 2026-12-04
**Descripción:** Soporte crea y revoca las llaves del sitio web de cada corredora.

Archivos modificados:
- components
  - `asset-admin/src/components/functional/SitioWeb.tsx` [NUEVO]: llaves (crear, ver una vez, revocar), dominios autorizados y «publicar todo», en Integraciones de la corredora.
  - `asset-admin/src/components/functional/Integraciones.tsx` [ACTUALIZADO]: muestra la sección Sitio web.
- services
  - `asset-admin/src/store/services/sitio-web.service.ts` [NUEVO].

### desktop — v0.18.33 (PATCH)
**Fecha:** 2026-12-04
**Descripción:** Canal «Sitio web» en Publicar y sección Sitio web en Configuración › Integraciones.

Archivos modificados:
- `desktop/src/publicaciones.js` [ACTUALIZADO]: portal `web` (siempre disponible; publicar/pausar/retirar).
- `desktop/src/ui/components/functional/integraciones/Integraciones.tsx` [ACTUALIZADO]: tarjeta Sitio web (llaves, dominios, publicar todo, documentación).
- `desktop/src/main.js`, `desktop/src/preload.js`, `desktop/src/ui/store/services/integraciones.service.ts` [ACTUALIZADO]: IPC `sw:*`.
- `desktop/src/ui/components/functional/publicaciones/comun.tsx`, `CardsPortales.tsx`, `publicacion.interface.ts` [ACTUALIZADO]: vía `web`.

---

## [2026-12-03] Traer leads de Meta, despliegue de channels y admin, consumo de transcripción — Willy Quispe
**Rama:** `migracion-react-y-api`
**Servicios:** `api` 1.0.0 → 1.1.0 · `asset-admin` 1.0.0 → 1.1.0 · `asset-channels` 1.0.0 → 1.1.0 · `desktop` 0.18.31 → 0.18.32

> Línea base: se crea el versionado en este commit. `api`, `asset-admin` y `asset-channels` parten en 1.0.0; `desktop` mantiene la numeración de sus instaladores.

### api — v1.1.0 (MINOR)
**Fecha:** 2026-12-03
**Descripción:** Ruta para traer los leads de los formularios de Meta y consumo de transcripción de audios separado en soporte.

Archivos modificados:
- controllers / services
  - `api/src/canales/channels.ts` [ACTUALIZADO]:
    - Nuevo `traerLeads(u)` que llama a `POST leads/traer` de asset-channels con la corredora del usuario.
    - Nueva ruta `POST /v1/canales-meta/leads/traer` (`@HttpCode(200)`).
  - `api/src/soporte/soporte-ia.ts` [ACTUALIZADO]:
    - Los tokens de IA de texto excluyen la transcripción (`uso NOT LIKE 'transcripcion:%'`).
    - Nuevo bloque `transcripcion` en `/soporte/ia/consumo`: segundos de audio, tokens y costo estimado en USD (AssemblyAI, whisper-1, gpt-4o-transcribe) por modelo/clave, uso, corredora, día y las últimas 100 peticiones.
- scripts
  - `api/scripts/dominio-nuevo.sh` [ACTUALIZADO]:
    - Acepta `ASSET_CONF` para instalar el nginx de otro servicio (channels, admin) con el mismo flujo de certificado.
- tests
  - `api/test/soporte-ia-transcripcion-e2e.js` [NUEVO]:
    - Prueba e2e contra la API local: la transcripción va aparte y no se suma a los tokens.

### asset-admin — v1.1.0 (MINOR)
**Fecha:** 2026-12-03
**Descripción:** Consumo de transcripción en el panel de soporte y despliegue en `admin-asset.portalfirma.cl`.

Archivos modificados:
- components
  - `asset-admin/src/components/functional/ConsumoIa.tsx` [ACTUALIZADO]:
    - Nueva sección `Transcripcion`: peticiones, minutos de audio, tokens y costo estimado; tablas por modelo, uso, corredora y últimas peticiones.
- interfaces
  - `asset-admin/src/store/interfaces/soporte.interface.ts` [ACTUALIZADO]:
    - Nuevos `IIaAudio` e `IIaTranscripcion`; campo `transcripcion` en la respuesta de consumo.
- config / despliegue
  - `asset-admin/Dockerfile` [NUEVO]: imagen Next standalone en `127.0.0.1:4572`, con `ASSET_API_URL` fijado al construir.
  - `asset-admin/.dockerignore` [NUEVO].
  - `asset-admin/scripts/desplegar.sh` [NUEVO]: construye en el servidor, reemplaza el contenedor y vuelve atrás si no queda sano.
  - `asset-admin/scripts/nginx/admin-asset.portalfirma.cl.conf` [NUEVO]: sitio HTTPS que apunta a `127.0.0.1:4572`.

### asset-channels — v1.1.0 (MINOR)
**Fecha:** 2026-12-03
**Descripción:** Traer leads de los formularios de Lead Ads bajo demanda y despliegue en `channels-asset.portalfirma.cl`.

Archivos modificados:
- services
  - `asset-channels/src/meta/webhook.ts` [ACTUALIZADO]:
    - Nuevo `traerLeads(corredoraId, dias = 90)`: recorre las páginas activas, lista `/{page}/leadgen_forms`, lee `/{form}/leads` y encola `lead.recibido` por cada lead (la API descarta los repetidos).
- controllers
  - `asset-channels/src/conexiones/interno.ts` [ACTUALIZADO]:
    - Nueva ruta interna `POST leads/traer` (`CorredoraDto`).
- scripts / config
  - `asset-channels/scripts/desplegar.sh` [NUEVO]: build, `prisma migrate deploy` del esquema `channels`, reemplazo del contenedor y vuelta atrás si no queda sano.
  - `asset-channels/scripts/nginx/channels.portalfirma.cl.conf` → `asset-channels/scripts/nginx/channels-asset.portalfirma.cl.conf` [RENOMBRADO]: dominio definitivo.
  - `asset-channels/scripts/publica.js` [ACTUALIZADO]: URL pública `channels-asset.portalfirma.cl`.
  - `asset-channels/README.md` [ACTUALIZADO]: dominio nuevo.

### desktop — v0.18.32 (PATCH)
**Fecha:** 2026-12-03
**Descripción:** Botón «Traer leads» en Integraciones para los formularios de Facebook.

Archivos modificados:
- components
  - `desktop/src/ui/components/functional/integraciones/Integraciones.tsx` [ACTUALIZADO]:
    - Botón secundario «Traer leads» en la fila de Facebook; muestra un aviso con páginas, formularios y leads traídos.
- services
  - `desktop/src/ui/store/services/integraciones.service.ts` [ACTUALIZADO]: `metaTraerLeads`.
  - `desktop/src/main.js` [ACTUALIZADO]: `meta:traerLeads` → `POST /canales-meta/leads/traer`.
  - `desktop/src/preload.js` [ACTUALIZADO]: expone `metaTraerLeads`.
- config
  - `desktop/package.json` [ACTUALIZADO]: versión 0.18.32.

### Repositorio / infraestructura (sin versión)
- `docker-compose.yml` [ACTUALIZADO]: servicio `admin` (host, solo lectura, healthcheck en 4572) y dominio de channels.
- `.gitignore` [ACTUALIZADO]: excluye `docs/meta-revision/videos/`.
- `.claude/skills/prod/SKILL.md` [NUEVO]: skill `/prod` para publicar Asset.
- `docs/meta-revision/textos-revision.md` [NUEVO]: textos por permiso e instrucciones para revisores de Meta.
- `docs/meta-revision/registro-apps-meta.md` [ACTUALIZADO]: dominio `channels-asset.portalfirma.cl`.

---
