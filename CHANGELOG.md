# CHANGELOG

Historial de cambios por aplicación y servicio. Versionado semántico (MAJOR.MINOR.PATCH) independiente por servicio.
Las versiones vigentes están en [VERSION.md](./VERSION.md).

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
