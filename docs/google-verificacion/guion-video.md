# Guion del video de demostración (YouTube, «no listado»)

Dura 3–5 minutos, en inglés (voz o subtítulos), con la **pantalla de consentimiento real** y los alcances visibles.

## Preparación
- Cuenta Google de prueba sin eventos ni Drive de uso real.
- Cuenta de Asset de prueba (sin teléfono ni pago) y una de administrador para el Drive de la empresa.
- Asset apuntando a la API pública con `GOOGLE_CLIENT_ID/SECRET` del proyecto `portalfirma-studio`.
- Si la app ya está «In production»: grabar en un entorno de pruebas, no sobre tráfico real.
- Grabar el navegador con la barra de dirección visible (se ve el dominio y el `client_id`).

## Escenas
1. **Presentación (15 s).** «PortalFirma Asset is a CRM for real-estate brokers.» Mostrar Configuración › Integraciones.
2. **Conectar «Tu cuenta de Google».** Clic en Conectar. En la pantalla de Google mostrar el **nombre de la app, la cuenta y la lista de permisos desplegada**: ver y editar eventos del calendario, ver/administrar los archivos que Asset cree en Drive, correo. Si Google los oculta, pulsar «Show all services». Aceptar.
3. **`calendar.events` — crear.** En Asset agendar una visita a una propiedad. Cambiar a Google Calendar (en otra pestaña, misma cuenta) y mostrar el evento recién creado con título, lugar y descripción.
4. **`calendar.events` — actualizar.** Cambiar la hora en Asset; recargar Google Calendar y mostrar el cambio.
5. **`calendar.events` — borrar.** Cancelar la visita en Asset; mostrar que desaparece de Google Calendar.
6. **`drive.file` — subir.** Enviar un documento a firmar (p. ej. una orden de visita). En Google Drive mostrar la carpeta `Portalfirma Asset / Propiedades / … / archivo.pdf` y abrir el PDF.
7. **`drive.file` — Drive de la empresa.** Con el administrador: Integraciones › «Drive de la empresa» › Conectar (se ve que pide solo `drive.file`), y mostrar la copia en ese Drive.
8. **Alcance mínimo.** Decir: «Asset only touches files and events it created itself; it never reads the rest of the user's Drive or calendar.»
9. **Desconectar.** Pulsar Desconectar en Asset; mostrar que la integración queda «No conectada». Mostrar también https://myaccount.google.com/permissions donde el usuario puede quitar el acceso.
10. **Política de privacidad.** Abrir la URL pública de la política y mostrar el párrafo de Limited Use.

## Subida
YouTube › visibilidad «No listado». Pegar el enlace en la solicitud.
