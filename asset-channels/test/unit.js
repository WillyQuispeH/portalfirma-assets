// Pruebas sin red ni base: firmas de Meta, webhook → eventos, cifrado, reintentos y textos. Requiere compilar antes (dist/).
const { createHmac, randomBytes } = require('crypto');
const { firmaMetaValida, leerSignedRequest, firmarEvento, eventoValido, usuarioDe } = require('../dist/comun/firmas');
const { normalizarWebhook } = require('../dist/meta/normalizar');
const { cifrarCon, descifrarCon } = require('../dist/comun/cifrado');
const { esperaReintento } = require('../dist/eventos/salida');
const { resumenConexion } = require('../dist/meta/meta.controller');
const { paginaWhatsapp } = require('../dist/meta/whatsapp-pagina');
const ok = (v, m) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };

// ---------------------------------------------------------------- firma del webhook
const secreto = 'secreto-de-la-app';
const cuerpo = Buffer.from('{"object":"page","entry":[]}');
const firma = 'sha256=' + createHmac('sha256', secreto).update(cuerpo).digest('hex');
ok(firmaMetaValida(cuerpo, firma, secreto), 'acepta la firma correcta del webhook');
ok(!firmaMetaValida(Buffer.from(cuerpo.toString() + ' '), firma, secreto), 'rechaza un cuerpo cambiado');
ok(!firmaMetaValida(cuerpo, firma, 'otro'), 'rechaza otro secreto');
ok(!firmaMetaValida(cuerpo, undefined, secreto) && !firmaMetaValida(cuerpo, 'sha1=abc', secreto), 'rechaza sin cabecera o con sha1');
ok(!firmaMetaValida(cuerpo, firma, ''), 'sin secreto configurado no acepta nada');

// ---------------------------------------------------------------- signed_request (borrar datos)
const datosSr = Buffer.from(JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: '1234567', issued_at: 1 })).toString('base64url');
const sr = createHmac('sha256', secreto).update(datosSr).digest('base64url') + '.' + datosSr;
const leido = leerSignedRequest(sr, secreto);
ok(leido && usuarioDe(leido) === '1234567', 'lee el signed_request y el id de la persona');
ok(leerSignedRequest(sr, 'otro') === null, 'rechaza un signed_request con otra firma');
ok(leerSignedRequest('basura', secreto) === null && leerSignedRequest(undefined, secreto) === null, 'rechaza lo que no es signed_request');
const sinAlg = Buffer.from(JSON.stringify({ user_id: '1' })).toString('base64url');
ok(leerSignedRequest(createHmac('sha256', secreto).update(sinAlg).digest('base64url') + '.' + sinAlg, secreto) === null, 'exige algoritmo HMAC-SHA256');
ok(usuarioDe(null) === '' && usuarioDe({ user_id: { x: 1 } }) === '', 'sin user_id válido no hay persona');

// ---------------------------------------------------------------- firma de eventos para la API
const ev = JSON.stringify({ id: 'e1', tipo: 'mensaje.recibido' });
const cab = firmarEvento(ev, 'clave-eventos-0123456789-0123456789');
ok(eventoValido(ev, cab, 'clave-eventos-0123456789-0123456789'), 'la API acepta un evento firmado');
ok(!eventoValido(ev + 'x', cab, 'clave-eventos-0123456789-0123456789'), 'la API rechaza un evento cambiado');
const viejo = firmarEvento(ev, 'k', Math.floor(Date.now() / 1000) - 3600);
ok(!eventoValido(ev, viejo, 'k'), 'la API rechaza una firma de hace una hora (repetición)');

// ---------------------------------------------------------------- cifrado
const llave = randomBytes(32);
const c = cifrarCon(llave, 'EAAG-token');
ok(c.startsWith('v1.') && !c.includes('EAAG') && descifrarCon(llave, c) === 'EAAG-token', 'cifra y descifra el token');
let fallo = false; try { descifrarCon(randomBytes(32), c); } catch { fallo = true; }
ok(fallo, 'con otra llave no se puede descifrar');

// ---------------------------------------------------------------- reintentos
ok(esperaReintento(1) === 10_000 && esperaReintento(2) === 20_000 && esperaReintento(3) === 40_000, 'reintentos a los 10 s, 20 s, 40 s…');
ok(esperaReintento(30) === 3_600_000, 'la espera no pasa de 1 hora');

// ---------------------------------------------------------------- webhook → eventos
const wa = normalizarWebhook({
  object: 'whatsapp_business_account',
  entry: [{
    id: 'WABA1',
    changes: [
      { field: 'messages', value: {
        messaging_product: 'whatsapp',
        metadata: { display_phone_number: '56944975958', phone_number_id: 'NUM1' },
        contacts: [{ wa_id: '56911111111', profile: { name: 'Ana' } }],
        messages: [
          { from: '56911111111', id: 'wamid.A', timestamp: '1764000000', type: 'text', text: { body: 'Hola, ¿sigue disponible?' } },
          { from: '56911111111', id: 'wamid.B', timestamp: '1764000001', type: 'image', image: { id: 'MEDIA1', mime_type: 'image/jpeg', caption: 'esta' } },
          { from: '56911111111', id: 'wamid.C', timestamp: '1764000002', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'si', title: 'Sí, confirmo' } }, context: { id: 'wamid.X' } },
        ],
      } },
      { field: 'messages', value: {
        metadata: { phone_number_id: 'NUM1' },
        statuses: [{ id: 'wamid.Z', status: 'failed', recipient_id: '569222', timestamp: '1764000003', errors: [{ code: 131047, title: 'Re-engagement message' }] }],
      } },
      { field: 'message_template_status_update', value: { event: 'APPROVED', message_template_name: 'asset_primer_contacto' } },
    ],
  }],
});
ok(wa.length === 5, 'WhatsApp: 3 mensajes + 1 estado + 1 aviso de cuenta');
ok(wa[0].activo === 'NUMERO' && wa[0].externoId === 'NUM1' && wa[0].tipo === 'mensaje.recibido', 'los mensajes se reparten por número (phone_number_id)');
ok(wa[0].datos.texto === 'Hola, ¿sigue disponible?' && wa[0].datos.nombre === 'Ana' && wa[0].datos.de === '56911111111', 'mensaje de texto con nombre y número de quien escribe');
ok(wa[0].datos.fecha === new Date(1764000000 * 1000).toISOString(), 'la fecha viene del timestamp de Meta');
ok(wa[1].datos.adjunto.mediaId === 'MEDIA1' && wa[1].datos.texto === 'esta', 'imagen: id del archivo y su texto');
ok(wa[2].datos.texto === 'Sí, confirmo' && wa[2].datos.respondeA === 'wamid.X', 'botón: el texto elegido y a qué mensaje responde');
ok(wa[3].tipo === 'mensaje.estado' && wa[3].datos.estado === 'failed' && wa[3].datos.errores[0].codigo === 131047, 'estado de entrega con su error');
ok(wa[4].activo === 'WABA' && wa[4].externoId === 'WABA1' && wa[4].datos.campo === 'message_template_status_update', 'plantillas y calidad se reparten por WABA');

const eco = normalizarWebhook({ object: 'whatsapp_business_account', entry: [{ id: 'W', changes: [{ field: 'messages', value: {
  metadata: { phone_number_id: 'NUM1' }, message_echoes: [{ id: 'wamid.E', to: '569333', type: 'text', text: { body: 'te escribo desde el celular' }, timestamp: '1764000004' }] } }] }] });
ok(eco.length === 1 && eco[0].tipo === 'mensaje.eco' && eco[0].datos.texto === 'te escribo desde el celular', 'coexistencia: lo enviado desde el celular llega como eco');

const fb = normalizarWebhook({
  object: 'page',
  entry: [{
    id: 'PAG1', time: 1764000000000,
    messaging: [
      { sender: { id: 'PSID1' }, recipient: { id: 'PAG1' }, timestamp: 1764000000123, message: { mid: 'm1', text: 'Hola' } },
      { sender: { id: 'PAG1' }, recipient: { id: 'PSID1' }, timestamp: 1764000000200, message: { mid: 'm2', text: 'Respuesta', is_echo: true } },
      { sender: { id: 'PSID1' }, recipient: { id: 'PAG1' }, timestamp: 1764000000300, read: { watermark: 1 } },
    ],
    changes: [{ field: 'leadgen', value: { leadgen_id: 444, page_id: 'PAG1', form_id: 555, ad_id: 666, created_time: 1764000000 } }],
  }],
});
ok(fb.length === 3, 'Facebook: mensaje + eco + lead (las lecturas se ignoran)');
ok(fb[0].activo === 'PAGINA' && fb[0].datos.canal === 'messenger' && fb[0].datos.de === 'PSID1' && fb[0].datos.texto === 'Hola', 'Messenger por página');
ok(fb[1].tipo === 'mensaje.eco' && fb[1].datos.para === 'PSID1', 'lo que responde la página llega como eco');
ok(fb[2].tipo === 'lead.recibido' && fb[2].datos.leadId === '444' && fb[2].datos.formularioId === '555', 'Lead Ads: id del lead y del formulario');

const ig = normalizarWebhook({ object: 'instagram', entry: [{ id: 'IG1', messaging: [
  { sender: { id: 'IGSID' }, recipient: { id: 'IG1' }, timestamp: 1764000000000, message: { mid: 'i1', text: 'precio?', attachments: [{ type: 'image', payload: { url: 'https://x/y.jpg' } }] } },
] }] });
ok(ig.length === 1 && ig[0].activo === 'INSTAGRAM' && ig[0].externoId === 'IG1' && ig[0].datos.canal === 'instagram', 'Instagram por cuenta');
ok(ig[0].datos.adjuntos[0].url === 'https://x/y.jpg', 'Instagram: adjuntos con su enlace');

ok(normalizarWebhook({ object: 'otro', entry: [{}] }).length === 0 && normalizarWebhook(null).length === 0, 'lo desconocido no genera eventos ni falla');

// ---------------------------------------------------------------- textos
const r = resumenConexion({
  guardados: [{ tipo: 'PAGINA' }, { tipo: 'PAGINA' }, { tipo: 'INSTAGRAM' }],
  enOtra: [{ tipo: 'PAGINA', nombre: 'The Living', externoId: 'P9' }],
});
ok(r === 'Quedó conectado: 2 páginas, 1 cuenta de Instagram. No se conectó página The Living: ya está en otra corredora.', 'resumen de lo conectado y lo que es de otra corredora');
ok(resumenConexion({ guardados: [], enOtra: [] }) === 'No se encontraron cuentas para conectar.', 'resumen sin cuentas');

// ---------------------------------------------------------------- página de WhatsApp
const html = paginaWhatsapp({ appId: '123', version: 'v24.0', configId: 'CFG', state: 'st</script><x>', nonce: 'NONCE' });
ok(html.includes('nonce="NONCE"') && html.includes('connect.facebook.net'), 'la página carga el SDK de Meta con nonce');
ok(!html.includes('</script><x>') && html.includes('\\u003c/script>'), 'el state no puede romper el script');
ok(html.includes('whatsapp_business_app_onboarding') && html.includes('Ya lo uso en el celular'), 'ofrece conectar el número que ya está en el celular (coexistencia)');

console.log('\nunit: todo bien');


const { numeroWhatsapp } = require('../dist/mensajes/mensajes');
ok(numeroWhatsapp('9 2222 3333') === '56922223333' && numeroWhatsapp('+56 9 2222 3333') === '56922223333', 'el destino de WhatsApp lleva 56 adelante');
console.log('unit (envíos): todo bien');
