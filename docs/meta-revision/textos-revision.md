# Revisión de la app «PortalFirma Asset» (2257639948968043) — textos y videos

Grabados el 2026-12-03 con Asset de escritorio (asset_dev, corredora de prueba «testWillyCorredora») y cuentas con rol en la app.
Videos en `docs/meta-revision/videos/` (MP4 1920×1032 con subtítulos en inglés; el `.srt` al lado). No subir los MP4 a git.

| Video | Qué muestra | Permisos |
|---|---|---|
| `01-conectar-facebook-instagram.mp4` | Integraciones › Conectar Facebook e Instagram → diálogo de Meta (página, negocio, Instagram) → conectado | pages_show_list, business_management, pages_manage_metadata, instagram_basic, public_profile |
| `02-messenger.mp4` | Cliente escribe por Messenger → llega a Leads → el corredor responde → la respuesta llega a Messenger | pages_messaging, pages_read_engagement, pages_manage_metadata |
| `03-instagram.mp4` | Cliente escribe por Instagram Direct → Leads → respuesta → llega a Instagram | instagram_manage_messages, instagram_basic |
| `04-lead-ads.mp4` | Herramienta de prueba de Lead Ads crea un lead en el formulario de la página → Integraciones › «Traer leads» (lee los leads de los formularios con el token de la página) → el lead en Leads con sus respuestas | pages_manage_ads, leads_retrieval, pages_read_engagement |
| `05-conectar-whatsapp.mp4` | Integraciones › Conectar WhatsApp → diálogo de Meta (negocio, SOLO la cuenta PortalFirmaTest) → conectado | whatsapp_business_management, business_management |
| `06-whatsapp-mensajes.mp4` | Cliente escribe por WhatsApp al número de la corredora → Leads (y asistente) → el corredor responde → llega al WhatsApp | whatsapp_business_messaging |

## Textos para «Describe cómo tu app usa este permiso» (pegar tal cual)

**Intro común (sirve para «Instrucciones para revisores»)**
PortalFirma Asset is a desktop CRM for real estate agencies in Chile. Each agency (a separate customer of ours) connects its own Facebook Page, Instagram professional account and WhatsApp Business account from Settings › Integrations. Messages and lead forms that people send to the agency arrive in Asset › Leads, where the agency's brokers answer them. Asset never sends unsolicited messages: it only replies to people who contacted the agency first. Data of one agency is never shared with another agency. The videos were recorded with app-role test accounts.

**pages_show_list** — After Facebook Login for Business, Asset lists the Pages the admin manages so the admin can confirm which Page belongs to the agency. The selected Page is shown in Settings › Integrations as connected (video 01).

**business_management** — Asset reads the business portfolio selected in Facebook Login for Business to find the Page, Instagram account and WhatsApp Business account that the agency owns, so the right assets are linked to the agency in Asset (videos 01 and 05).

**pages_manage_metadata** — When the Page is connected, Asset subscribes it to the app's webhooks (messages, messaging_postbacks, message_echoes, leadgen) so that new Messenger messages and lead form submissions reach Asset in real time. When the agency disconnects, Asset removes the subscription (videos 01 and 02).

**pages_messaging** — Brokers read the Messenger conversations of the agency's Page in Asset › Leads and reply from Asset. Replies are sent with the Send API only inside the 24-hour window, to people who wrote to the Page first (video 02).

**pages_read_engagement** — Asset reads the Page's conversation participants to show the customer's public name in the lead, and reads the Page's lead form and ad names to label leads that come from lead ads (videos 02 and 04).

**instagram_basic** — Asset reads the Instagram professional account linked to the agency's Page (username, id) to show it as connected and to identify which agency an Instagram message belongs to (videos 01 and 03).

**instagram_manage_messages** — Instagram Direct messages sent to the agency's Instagram account arrive in Asset › Leads; brokers read them and reply from Asset, only to people who wrote first, within 24 hours (video 03).

**leads_retrieval** — When a person submits the agency's Facebook lead form, Asset receives the leadgen webhook (or the admin clicks "Traer leads" in Settings › Integrations) and uses the Page token to read the lead's answers (name, phone, email) and create a lead for that agency in Asset › Leads, where a broker follows up. The data is only used by that agency (video 04).

**pages_manage_ads** — Required by Meta to read the leads of the Page's lead ad forms with the Page token. Asset lists the Page's lead forms (GET /{page-id}/leadgen_forms) and reads their leads (GET /{form-id}/leads) so every submission becomes a lead of the agency in Asset › Leads. Asset only reads leads and form/ad names; it does not create or edit ads (video 04).

**whatsapp_business_management** — The agency connects its own WhatsApp Business account (WABA). Asset reads the account and its phone numbers, lets the agency choose the main number, subscribes the WABA to the app's webhooks and manages the agency's message templates (create, list status, delete) used for appointment confirmations and document reminders (video 05).

**whatsapp_business_messaging** — Customers write to the agency's WhatsApp number; the message arrives in Asset › Leads, Asset's assistant acknowledges it and the broker replies from Asset with the Cloud API. Template messages are only sent to customers who already have a relationship with the agency (visit confirmations, documents to sign) (video 06).

**public_profile** — Used to show the name of the Facebook user who connected the agency's assets in Settings › Integrations (no video required).

**Marketing API Access Tier** — Asset uses the Marketing API only to read leads of the agency's lead ad forms (leadgen / leads_retrieval). It does not create or manage ads.

## Instrucciones para revisores (usuario creado en producción el 2026-12-03: corredora «Revisión Meta»)

PortalFirma Asset is a desktop CRM (Windows/macOS) for real estate agencies in Chile. Each agency is a separate customer and connects its own Facebook Page, Instagram professional account and WhatsApp Business account in Settings › Integrations › "Messaging and social networks".

Test access: download the installer from https://github.com/WillyQuispeH/portalfirma-asset-release/releases/latest and log in with
- email: revision-meta@portalfirma.cl
- password: (va solo en el formulario de Meta; no se guarda en git)
This test agency already has the Facebook Page "PortalFirma", Instagram @portalfirma and a WhatsApp test number connected.

How to test:
1. Messenger / Instagram: from a Facebook/Instagram account with a role in the app, send a message to the Page "PortalFirma" or to @portalfirma. It appears in Asset › Leads; open it, write a reply and press Send. The reply arrives in Messenger/Instagram.
2. WhatsApp: send a WhatsApp message to the agency number; it appears in Asset › Leads and the broker replies from there.
3. Lead Ads: create a test lead with the Lead Ads Testing Tool for the Page "PortalFirma"; in Settings › Integrations click "Traer leads" (or wait for the leadgen webhook) and open Asset › Leads.
Every step is also shown in the screen recordings attached to each permission.
