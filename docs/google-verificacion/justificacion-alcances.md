# Verificación OAuth de Google — proyecto `portalfirma-studio` (n.º 117516626618)

Textos para pegar en Cloud Console › Google Auth Platform › Acceso a los datos / Verification Center. Van en inglés porque los revisa Google.

## Alcances que la app pide (deben coincidir exactos con la consola)

| Alcance | Categoría | Dónde se pide |
|---|---|---|
| `openid`, `email` | No sensible | Para mostrar qué cuenta quedó conectada |
| `https://www.googleapis.com/auth/calendar.events` | **Sensible** | Solo por cada corredor (conexión «Tu cuenta de Google») |
| `https://www.googleapis.com/auth/drive.file` | No sensible | Corredor y, aparte, el administrador para el Drive de la empresa |

No se piden alcances restringidos (nada de `drive`, `drive.readonly`, `gmail.*`), así que **no aplica CASA**. En la consola deben figurar exactamente esos cuatro y ninguno más: quitar cualquier otro que haya quedado declarado.

## Justificación de `calendar.events` (pegar)

> PortalFirma Asset is a CRM for Chilean real-estate brokers. When a broker schedules a property visit, a meeting or a follow-up inside Asset, the app creates the matching event in the broker's primary Google Calendar so it shows up on the phone and calendar the broker already uses. If the broker reschedules or cancels it in Asset, the same event is updated or deleted in Google Calendar.
>
> The app only writes events that Asset itself created (insert, patch, delete on `calendars/primary/events`). It never reads, lists or modifies other events in the user's calendar. `calendar.events` is the narrowest scope that allows creating, editing and deleting events: `calendar.events.owned` and `calendar.app.created` would not let us write to the user's primary calendar, which is the whole point of the feature (brokers do not want a secondary calendar), and `calendar` / `calendar.readonly` are broader than needed. We do not invite attendees; the event contains only the title, place, notes and the property code.

## Justificación de `drive.file` (pegar)

> Once a document (visit order, offer letter, rental contract, delivery record) is sent for signature, Asset saves a copy in the broker's Drive, and the administrator can connect a company Drive for the same purpose. Files go into a folder tree that Asset creates: `Portalfirma Asset / Propiedades / <property> / <deal> / file.pdf`. When the document is fully signed, the signed PDF is added to the same folder.
>
> `drive.file` limits the app to files and folders it created itself, so Asset cannot see or touch anything else in the user's Drive. A broader scope (`drive`, `drive.readonly`) is not needed and we do not request it.

## Justificación de `openid` y `email` (pegar)

> Used only to show the broker which Google account is connected (for example "Connected as name@company.com") and to let them verify it is the right one before disconnecting.

## Datos y uso de IA (contestar «No» donde pregunte por entrenamiento)

- Asset **no lee** datos de Google Calendar ni de Drive: solo escribe eventos y sube PDF que genera la propia app.
- Los datos de Google no se envían a ningún servicio de IA ni se usan para entrenar modelos.
- Verificar antes de contestar: que ninguna función de IA de Asset reciba contenido que venga de Google (hoy no lo recibe: solo se guardan tokens y el id de los eventos creados).

## Declaración «Limited Use» (debe estar publicada en la política)

> The use of raw or derived user data received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.

## Lista de la guía de Google, punto por punto

| Punto | Estado |
|---|---|
| Menor privilegio | Listo: `calendar.events` + `drive.file` (+ `openid email`) |
| Solo funciones en producción | Listo: ambas funciones están implementadas y probadas. Falta desplegar con `GOOGLE_CLIENT_ID/SECRET` en el servidor |
| Justificación | Textos de arriba |
| Video en YouTube (público o no listado) | **Falta grabar** (ver `guion-video.md`) |
| Alcances de la consola = alcances de la app | Revisar en la consola (ver arriba) |
| Escritura visible en la cuenta de Google | Incluido en el guion: mostrar el evento y el PDF en Google |
| Credenciales de prueba | Falta: una cuenta de Asset de prueba sin verificación por teléfono ni pago, más una cuenta Google de prueba |
| Política de privacidad (acceso, uso, transferencia, protección, retención/borrado) | Borrador listo: `politica-privacidad.html`; **falta publicarla** en un dominio propio |
| Limited Use / sin IA / sin publicidad | Incluido en la política |
| CASA | No aplica (sin alcances restringidos) |
| Casos prohibidos (CDN, correos masivos) | No aplica |

## Antes de enviar (lo que hace el usuario en la consola)

1. **Pantalla de consentimiento:** nombre «PortalFirma Asset», logo, correo de soporte, dominio autorizado `portalfirma.cl`, enlace a la página de inicio y a la política de privacidad (ambos en `portalfirma.cl`, dominio verificado en Search Console con la misma cuenta dueña del proyecto).
2. **Redirecciones OAuth:** `https://api-asset.portalfirma.cl/v1/conexiones/callback/google` y `/google_corredora`.
3. **Estado de publicación:** «In production» al enviar (en modo prueba no se verifica).
4. Responder el correo de Google o actualizar la solicitud con el video, las justificaciones y las credenciales de prueba.
