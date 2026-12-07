# Registro de las apps de Meta (desarrollo y producción)

Regla (2026-11-27): **todo lo que se hace en la app de desarrollo se repite igual en la de producción.** Este archivo anota cada cambio, en orden, para poder repetirlo. Lo que cambia entre las dos son solo las direcciones (ngrok vs. `channels-asset.portalfirma.cl`), el ID/clave de la app y el Config ID.

| | Producción (la que se revisa) | Desarrollo (clon de prueba) |
|---|---|---|
| Nombre | PortalFirma Asset | PortalFirma Asset Dev |
| ID de la app | 2257639948968043 | 1526831045952116 |
| Negocio (portfolio) | PortalFirma (id 994916185109623), verificado | el mismo |
| Direcciones | `https://channels-asset.portalfirma.cl` (aún no existe) | ngrok: `https://bachelorly-noninformatively-cheree.ngrok-free.dev` |
| Modo | sin publicar → Live al aprobarse la revisión | sin publicar siempre |

## Estado de la app de producción al 2026-11-27 (punto de partida del clon)

- Casos de uso: Conectar con clientes por WhatsApp · Messenger from Meta · Administrar mensajes y contenido en Instagram · Administrar todos los aspectos de la página · Captar y administrar clientes potenciales con la API de marketing.
- Inicio de sesión con Facebook para empresas: configuración «Asset Facebook e Instagram» (id 2146009592709609, 10 permisos: los 7 de páginas/Messenger/Lead Ads/negocio + `instagram_basic`, `instagram_manage_messages`, `instagram_content_publish`) y «registro insertado de WhatsApp con token de 60 días» (id 2479933565749265).
- Ajustes de OAuth: inicio de sesión del cliente OAuth y OAuth web **sí**; **SDK para JavaScript sí** (se encendió el 2026-11-27: sin esto el registro de WhatsApp da «La opción de JSSDK está desactivada»); dominio permitido del SDK = la dirección pública de channels; URI de redirección = `<dirección>/v1/meta/callback`; desautorizar = `<dirección>/v1/meta/desautorizar`; borrado de datos = `<dirección>/v1/meta/borrar-datos`.
- Webhooks (todos a `<dirección>/v1/meta/webhook` con el token de verificación del `.env`): WhatsApp (10 campos), Page (`messages`, `messaging_postbacks`, `message_echoes`, `leadgen`), Instagram (`messages`, `messaging_postbacks`, `referral`).
- Roles: un solo administrador (Willy Abad QH).
- **Conviértete en proveedor de tecnología: confirmado** (2026-11-27; el menú «Revisar» apareció). No se puede revertir.
- Configuración básica **sin completar**: política de privacidad, términos, categoría, icono, sitio web.

## Cambios en la app de desarrollo (hacerlos también en producción)

_(se van agregando abajo, con fecha y qué se tocó)_

### 2026-11-27 · Creación de la app de desarrollo
- «Crear app de prueba» (clon oficial de Meta) **falló**: «Couldn't create test app» (sin más detalle). Se creó una app normal desde cero.
- Asistente «Crear una app»: nombre `PortalFirma Asset Dev`, correo de contacto el mismo de la app de producción, 5 casos de uso (Conectar con clientes por WhatsApp · Messenger from Meta · Administrar mensajes y contenido en Instagram · Administrar todos los aspectos de la página · Captar y administrar clientes potenciales de anuncios con la API de marketing), portfolio PortalFirma (verificado). Pidió contraseña de Facebook y código SMS al confirmar.
- Resultado: app **1526831045952116** (modo desarrollo). En producción esto ya estaba hecho con los mismos casos de uso.


### 2026-11-27 · Ajustes de OAuth (Inicio de sesión con Facebook para empresas › Configurar)
Hecho en DEV (app 1526831045952116); **repetir en PRODUCCIÓN** con `https://channels-asset.portalfirma.cl` en vez de ngrok:
- URI de redireccionamiento de OAuth válidos: `<dirección>/v1/meta/callback`.
- **Iniciar sesión con el SDK para JavaScript = Sí** (obligatorio para el registro de WhatsApp) y **Dominios permitidos para el SDK** = `<dirección>` (Meta lo guarda con «/» final).
- URL de autorización cancelada: `<dirección>/v1/meta/desautorizar`.
- URL de solicitud de eliminación de datos: `<dirección>/v1/meta/borrar-datos`.
- Lo demás se deja como viene (OAuth de cliente y OAuth web activos, HTTPS y modo estricto activos).

### 2026-11-27 · Permisos de Instagram y configuraciones de inicio de sesión
Hecho en DEV; **repetir en PRODUCCIÓN** (en producción ya existen, con otros ID):
- Caso de uso «Administrar mensajes y contenido en Instagram» › Permisos: **agregar** `instagram_basic`, `instagram_manage_messages` e `instagram_content_publish` (al agregarlos Meta avisa que afecta a Messenger: es normal).
- Inicio de sesión con Facebook para empresas › Configuraciones › **«Asset Facebook e Instagram»**: variación General · token de acceso de **usuario** · sin activos · 10 permisos: `business_management`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_messages`, `leads_retrieval`, `pages_manage_ads`, `pages_manage_metadata`, `pages_messaging`, `pages_read_engagement`, `pages_show_list`.
  - Meta marca/desmarca solos permisos que dependen de otros: conviene comprobar al final que queden los 10.
  - Config ID en DEV: **1017470107392333** (producción: 2146009592709609).
- Configuraciones › Plantillas › **«Configuración de registro insertado de WhatsApp con un token que caduca en 60 días»** (usar la plantilla tal cual: registro insertado, token de usuario del sistema, 60 días, activos = cuentas de WhatsApp).
  - Config ID en DEV: **2370637513692405** (producción: 2479933565749265).

### 2026-11-27 · Webhooks
Hecho en DEV; **repetir en PRODUCCIÓN** con `https://channels-asset.portalfirma.cl/v1/meta/webhook` y el token de verificación de producción (distinto al de desarrollo). Ruta en Meta: Casos de uso › Personalizar › (WhatsApp) Configuración / (Messenger o Instagram) Webhooks. En todos: «Verificar y guardar» y después suscribir los campos **uno por uno, esperando el aviso «Se suscribió correctamente»** (si se activan muy rápido, Meta ignora varios):
- **WhatsApp** (10): `account_alerts`, `account_update`, `history`, `message_template_quality_update`, `message_template_status_update`, `messages`, `phone_number_name_update`, `phone_number_quality_update`, `smb_app_state_sync`, `smb_message_echoes`.
- **Page** (4): `messages`, `messaging_postbacks`, `message_echoes`, `leadgen`.
- **Instagram** (3): `messages`, `messaging_postbacks`, `messaging_referral`.
- Aviso de Meta en WhatsApp: «mientras la app esté sin publicar solo recibe webhooks de prueba». Para probar mensajes reales en DEV la app tendrá que pasar a modo Live (con acceso estándar no necesita revisión, pero sí política de privacidad, términos, categoría e icono).

### 2026-11-27 · Conexión de `asset-channels` con cada app
- `asset-channels/.env` (desarrollo) → app DEV: `META_APP_ID=1526831045952116`, su clave secreta, `META_CONFIG_ID_FACEBOOK=1017470107392333`, `META_CONFIG_ID_WHATSAPP=2370637513692405`, `META_WEBHOOK_TOKEN` (el mismo que se puso en los webhooks de DEV).
- `asset-channels/.env.production` → app de PRODUCCIÓN (`2257639948968043`, Config IDs `2146009592709609` y `2479933565749265`): sin cambios; cuando exista `channels-asset.portalfirma.cl` se le ponen las URL de producción en Meta.
- La clave secreta se lee desde Configuración › Básica › «Mostrar» (pide la contraseña de Facebook) y nunca se escribe en documentos ni en git.
- Pendiente en DEV: reiniciar `asset-channels`; para recibir mensajes reales hay que dejar la app DEV en modo Live (política de privacidad, términos, categoría e icono).

### 2026-11-27 · Configuración básica (Configuración de la app › Básica) — hecha en DEV y en PRODUCCIÓN
- **Dominios de la app:** `portalfirma.cl`.
- **URL de la política de privacidad:** `https://www.portalfirma.cl/asset/politica-de-privacidad` (página nueva en `portal-firma-vehicle/www/src/app/asset/`; **hay que desplegar el sitio** para que responda).
- **URL de las condiciones del servicio:** `https://www.portalfirma.cl/asset/terminos-del-servicio` (idem).
- **Categoría:** Negocios y páginas.
- **Icono:** `desktop/build/icon.png` (1024×1024). Meta no toma el archivo por el selector: se sube arrastrando y soltando, se pulsa «Aplicar» y luego «Guardar cambios».
- **Eliminación de datos de usuario:** URL de devolución de llamada `<dirección>/v1/meta/borrar-datos` (en producción sigue con ngrok hasta tener `channels-asset.portalfirma.cl`).
- Correo de contacto: el que ya tenía cada app. Sitio web / plataformas (iOS, Android…): sin agregar.
- Pendiente para Live/revisión: cambiar en PRODUCCIÓN las direcciones de ngrok por `https://channels-asset.portalfirma.cl`.

### 2026-12-01 · Proveedor de tecnología en la app de desarrollo
- Panel › «Conviértete en proveedor de tecnología» › «Sí, soy proveedor de tecnología» (irreversible). Sin esto el registro insertado de WhatsApp muestra «PortalFirma no puede registrar clientes en este momento». La app de producción ya lo tenía desde el 2026-11-27.
- Tras esto aparece el menú «Revisar» en la app de desarrollo.

### 2026-12-03 · Producción pasa a `https://channels-asset.portalfirma.cl`
- Configuración › Básica: URL de eliminación de datos → `<dirección>/v1/meta/borrar-datos`; se quitó el dominio de ngrok de «Dominios de la app» (queda `portalfirma.cl`).
- Inicio de sesión con Facebook para empresas › Configuración: redirección `<dirección>/v1/meta/callback`, dominio del SDK `<dirección>/`, desautorizar `<dirección>/v1/meta/desautorizar`, borrado `<dirección>/v1/meta/borrar-datos` (se quitaron los de ngrok).
- Webhooks (por la API `POST /{app-id}/subscriptions` con el token de app y el `META_WEBHOOK_TOKEN` de producción): page (4), instagram (3) y whatsapp_business_account (10) apuntan a `<dirección>/v1/meta/webhook`; Meta verificó los tres.
- Desde ahora la app de producción ya no envía nada al ngrok de desarrollo: para probar en local se usa la app DEV.
