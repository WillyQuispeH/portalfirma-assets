// Página del registro insertado (Embedded Signup) de WhatsApp. Se abre en el navegador desde Asset con un state de un
// solo uso. Carga el SDK de Meta, abre el registro y, al terminar, manda el código y la cuenta elegida a
// POST /v1/meta/whatsapp/finalizar. Dos caminos: número nuevo (API de la nube) o el número que ya está en la app
// WhatsApp Business del celular (coexistencia: sigue funcionando en el celular).
import { CSS_TARJETA, escapar } from '../comun/pagina';

export function paginaWhatsapp(o: { appId: string; version: string; configId: string; state: string; nonce: string }) {
  const datos = JSON.stringify({ appId: o.appId, version: o.version, configId: o.configId, state: o.state }).replace(
    /</g,
    '\\u003c',
  );
  const icono =
    '<path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .2-1.2c-.1-.1-.3-.2-.5-.3z"/>';
  const script = `
const D = ${datos};
const $ = (id) => document.getElementById(id);
let sesion = null;
const mostrar = (titulo, texto, ok) => {
  $('titulo').textContent = titulo; $('texto').textContent = texto;
  $('botones').hidden = true; $('cierre').hidden = false;
  $('icono').style.color = ok ? 'var(--ok)' : 'var(--mal)';
  $('icono').style.background = ok ? 'var(--okfondo)' : 'var(--malfondo)';
};
window.addEventListener('message', (ev) => {
  if (!/(^|\\.)facebook\\.com$/.test(new URL(ev.origin).hostname)) return;
  try {
    const m = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
    if (m && m.type === 'WA_EMBEDDED_SIGNUP') sesion = m;
  } catch (e) {}
});
window.fbAsyncInit = () => {
  FB.init({ appId: D.appId, autoLogAppEvents: true, xfbml: false, version: D.version });
  for (const b of document.querySelectorAll('button[data-modo]')) b.disabled = false;
};
async function finalizar(codigo, coexistencia) {
  for (let i = 0; i < 20 && !sesion; i++) await new Promise((r) => setTimeout(r, 150));
  const d = (sesion && sesion.data) || {};
  if (sesion && sesion.event === 'CANCEL') return mostrar('No se conectó', 'Se canceló el registro. Puedes cerrar esta ventana.', false);
  $('texto').textContent = 'Conectando tu WhatsApp…';
  try {
    // ruta absoluta: la página vive en /v1/meta/whatsapp (sin «/» final) y una relativa caería en /v1/meta/finalizar
    const r = await fetch('/v1/meta/whatsapp/finalizar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: D.state, codigo, wabaId: d.waba_id, numeroId: d.phone_number_id, negocioId: d.business_id,
        coexistencia: coexistencia || (sesion && sesion.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'), pagina: location.href }),
    });
    const j = await r.json();
    mostrar(j.titulo || (j.ok ? 'WhatsApp conectado' : 'No se pudo conectar'), j.texto || j.message || '', !!j.ok);
  } catch (e) {
    mostrar('No se pudo conectar', 'Se cortó la conexión. Vuelve a Asset e inténtalo de nuevo.', false);
  }
}
for (const b of document.querySelectorAll('button[data-modo]')) {
  b.addEventListener('click', () => {
    const coexistencia = b.dataset.modo === 'celular';
    sesion = null;
    FB.login((resp) => {
      const codigo = resp && resp.authResponse && resp.authResponse.code;
      if (!codigo) return mostrar('No se conectó', 'No se dio el permiso. Puedes cerrar esta ventana.', false);
      finalizar(codigo, coexistencia);
    }, {
      config_id: D.configId, response_type: 'code', override_default_response_type: true,
      extras: Object.assign({ setup: {}, sessionInfoVersion: '3' }, coexistencia ? { featureType: 'whatsapp_business_app_onboarding' } : {}),
    });
  });
}`;
  return (
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light dark"><title>Conectar WhatsApp · Asset</title>` +
    `<style>${CSS_TARJETA}.i{background:#e7f8ee;color:#25d366}.b2{background:transparent;color:var(--texto);border:1px solid var(--borde);margin-right:8px}.f{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px}.f button{margin-top:24px}</style></head>` +
    `<body><main class="t"><div class="i" id="icono"><svg viewBox="0 0 24 24" aria-hidden="true">${icono}</svg></div>` +
    `<h1 id="titulo">Conectar WhatsApp</h1>` +
    `<p id="texto">Conecta el número de WhatsApp de tu corredora. Si ya lo usas en la app WhatsApp Business del celular, elige «Ya lo uso en el celular».</p>` +
    `<div class="f" id="botones"><button class="b2" data-modo="celular" disabled>Ya lo uso en el celular</button>` +
    `<button data-modo="nuevo" disabled>Conectar</button></div>` +
    `<p class="c" id="cierre" hidden>Ya puedes cerrar esta ventana y volver a Asset.</p>` +
    `<div class="m">PortalFirma Asset</div></main>` +
    `<script nonce="${escapar(o.nonce)}">${script}</script>` +
    `<script nonce="${escapar(o.nonce)}" async defer crossorigin="anonymous" src="https://connect.facebook.net/es_LA/sdk.js"></script>` +
    `</body></html>`
  );
}
