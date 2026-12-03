# asset-channels

Integraciones de canales de PortalFirma Asset con **nuestra propia app de Meta**: WhatsApp (Cloud API + registro insertado), Facebook (Messenger, Lead Ads, publicar) e Instagram (mensajes y publicar). Corre **en paralelo con wechatia**: cada corredora usa uno u otro.

Este servicio **solo transporta**: guarda los tokens de Meta (cifrados), sabe qué cuenta de Meta es de qué corredora, recibe los webhooks y le entrega eventos ordenados a la API. La lógica de negocio (leads, asistentes, avisos) sigue en `api/`.

```
Meta ──webhook firmado──▶ asset-channels ──evento firmado (HMAC)──▶ api  /v1/canales/eventos
                          ▲                                           │
                          └──── /v1/interno/* (Bearer CLAVE_INTERNA) ─┘
```

## Desarrollo

```bash
cp .env.example .env      # y completar (o lo arma start-dev.ps1 si ya existe)
yarn install && yarn db:generar
yarn dev                  # http://localhost:3010/v1/salud — espera el túnel BD de la API (15432)
yarn test                 # pruebas sin red
yarn test:e2e             # prueba completa: PostgreSQL desechable en Docker + Meta falso
```

`start-dev.ps1` (raíz) lo levanta en su propio panel si existe `asset-channels/.env`. Usa la base de la API (`asset_dev`) en el esquema `channels`.

## Rutas

| Ruta | Quién la usa | Protección |
|---|---|---|
| `GET /v1/salud` | monitoreo | — |
| `GET /v1/interno/estado` | API | `Authorization: Bearer CLAVE_INTERNA` (nginx no la publica) |
| `POST /v1/interno/conexiones/iniciar` `{corredoraId, usuarioId?, tipo: FACEBOOK\|WHATSAPP}` → `{url}` | API | ídem |
| `GET /v1/interno/conexiones?corredoraId=` | API | ídem |
| `DELETE /v1/interno/conexiones/:id?corredoraId=` | API | ídem |
| `POST /v1/interno/whatsapp/enviar` `{corredoraId, numeroId?, para, texto \| plantilla{nombre, idioma, componentes} \| media{tipo, url, texto?, nombre?}, respondeA?}` → `{id, para}` | API | ídem |
| `GET/POST /v1/interno/whatsapp/plantillas`, `DELETE /v1/interno/whatsapp/plantillas/:nombre` | API | ídem |
| `GET /v1/interno/whatsapp/media/:mediaId?corredoraId=` (descarga el archivo recibido) | API | ídem |
| `POST /v1/interno/meta/enviar` `{corredoraId, canal: messenger\|instagram, cuentaId, para, texto \| media}` | API | ídem |
| `GET /v1/meta/callback` | Meta (Facebook Login for Business) | `state` de un solo uso, 10 min |
| `GET /v1/meta/whatsapp?state=` y `POST /v1/meta/whatsapp/finalizar` | navegador (registro insertado) | `state` de un solo uso |
| `GET/POST /v1/meta/webhook` | Meta | token de verificación / firma `X-Hub-Signature-256` |
| `POST /v1/meta/borrar-datos`, `POST /v1/meta/desautorizar` | Meta | `signed_request` firmado |

## Eventos que recibe la API

`POST API_EVENTOS_URL` con `{ id, corredoraId, tipo, datos, creadoEn }` y cabecera `X-Asset-Channels-Firma: t=<seg>,v1=<hex>` (verificar con `eventoValido` de `src/comun/firmas.ts`; rechaza firmas de más de 5 min). Se reintenta hasta recibir 2xx; la API debe descartar repetidos por `id` o por `datos.id`.

| tipo | datos |
|---|---|
| `mensaje.recibido` | `canal` (whatsapp/messenger/instagram), `id`, `de`, `nombre`, `texto`, `adjunto(s)`, `respondeA`, `fecha` |
| `mensaje.eco` | lo enviado desde la página o desde el celular (coexistencia) |
| `mensaje.estado` | `id`, `estado` (sent/delivered/read/failed), `errores` |
| `lead.recibido` | `leadId`, `formularioId`, `campos` (respuestas), `anuncio`, `campana` |
| `whatsapp.cuenta` | plantillas aprobadas/rechazadas, calidad del número… |
| `conexion.actualizada` | `conexionId` (conectó, desconectó o venció: pedir el listado) |

## Reglas

- Una cuenta de Meta (página, Instagram, WABA, número) es de **una sola corredora**: `(tipo, externo_id)` es único y no se toma si otra la tiene activa.
- Los tokens nunca salen del servicio (ni en el listado interno).
- Si Meta rechaza un token (código 190), la conexión queda `VENCIDA` y se avisa a la API.

## Producción

`docker-compose.yml` (servicio `channels`, puerto 4571) y `scripts/nginx/channels-asset.portalfirma.cl.conf`. Misma base que la API (`asset_prod`), esquema `channels`; migraciones con `docker compose run --rm channels-migrar`.

Si Meta rechaza un envío, la respuesta es **422** `{ message, codigo }` con un texto claro (p. ej. `131047`: pasaron más de 24 horas desde el último mensaje del cliente → usar una plantilla).
