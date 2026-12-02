// Prueba completa con base real y un Meta falso: conectar Facebook y WhatsApp, cuentas que no se cruzan entre corredoras,
// webhooks firmados → eventos firmados a la API, Lead Ads, token vencido, desconectar y borrado de datos.
// Requiere Docker (levanta un PostgreSQL desechable en el puerto 55432) y compilar antes (yarn build).
//   yarn test:e2e
const { execSync, spawn } = require('child_process');
const { createHmac, randomBytes } = require('crypto');
const http = require('http');
const path = require('path');
const { eventoValido } = require('../dist/comun/firmas');

const ok = (v, m) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const raiz = path.join(__dirname, '..');
const CONTENEDOR = 'asset-channels-e2e-pg';
const PUERTO_PG = 55432;
const PUERTO_APP = 3911;
const PUERTO_META = 3912;
const PUERTO_API = 3913;
const SECRETO_APP = 'secreto-app-falsa';
const CLAVE = 'clave-interna-de-prueba-0123456789abcdef';
const SECRETO_EV = 'secreto-eventos-de-prueba-0123456789abcd';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const DB = `postgresql://postgres:prueba@127.0.0.1:${PUERTO_PG}/asset_channels_test?schema=channels`;

// ---------------------------------------------------------------- Meta falso
const llamadas = [];
let leadVencido = false;
const meta = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const ruta = u.pathname.replace(/^\/v\d+\.\d+\//, '');
  let cuerpo = '';
  req.on('data', (c) => (cuerpo += c));
  req.on('end', () => {
    llamadas.push({ metodo: req.method, ruta, q: Object.fromEntries(u.searchParams), cuerpo, auth: req.headers.authorization });
    const json = (v, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
    const q = u.searchParams;
    if (ruta === 'oauth/access_token') {
      if (q.get('grant_type') === 'fb_exchange_token') return json({ access_token: 'USR-LARGO', expires_in: 5184000 });
      if (q.get('code') === 'FB-OK') return json({ access_token: 'USR-CORTO' });
      if (q.get('code') === 'WA-OK') return json({ access_token: 'SYS-WA' });
      return json({ error: { message: 'código inválido', code: 100 } }, 400);
    }
    if (ruta === 'debug_token') {
      const t = q.get('input_token');
      if (t === 'SYS-WA') return json({ data: { user_id: 'SYSU1', expires_at: 0, scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'], granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['WABA1'] }] } });
      return json({ data: { user_id: 'FBU1', expires_at: Math.floor(Date.now() / 1000) + 5184000, scopes: ['pages_show_list', 'pages_messaging'] } });
    }
    if (ruta === 'me') return json({ id: 'FBU1', name: 'Willy Abad' });
    if (ruta === 'me/accounts') return json({ data: [{ id: 'PAG1', name: 'Corredora Demo', access_token: 'PAG1-TOKEN', tasks: ['MESSAGING'], instagram_business_account: { id: 'IG1', username: 'demo_props' } }] });
    if (/^(PAG1|WABA1)\/subscribed_apps$/.test(ruta)) return json({ success: true });
    if (ruta === 'WABA1') return json({ id: 'WABA1', name: 'Demo WhatsApp', currency: 'USD' });
    if (ruta === 'WABA1/phone_numbers') return json({ data: [{ id: 'NUM1', display_phone_number: '+56 9 4497 5958', verified_name: 'Corredora Demo', quality_rating: 'GREEN', platform_type: 'NOT_APPLICABLE' }] });
    if (ruta === 'NUM1/register') return json({ success: true });
    if (ruta === 'LEAD1') return leadVencido
      ? json({ error: { message: 'Error validating access token', code: 190 } }, 400)
      : json({ field_data: [{ name: 'full_name', values: ['Ana Pérez'] }, { name: 'phone_number', values: ['+56911111111'] }], ad_name: 'Depto Ñuñoa', campaign_name: 'Arriendos' });
    if (ruta === 'NUM1/messages') {
      const b = JSON.parse(cuerpo || '{}');
      if (b.to === '56900000000') return json({ error: { message: 'Re-engagement message', code: 131047 } }, 400);
      return json({ messaging_product: 'whatsapp', contacts: [{ input: b.to, wa_id: b.to }], messages: [{ id: 'wamid.SALIDA' + llamadas.length }] });
    }
    if (ruta === 'WABA1/message_templates' && req.method === 'GET') return json({ data: [{ id: 'T1', name: 'asset_primer_contacto', status: 'APPROVED', language: 'es', category: 'UTILITY', components: [{ type: 'BODY', text: 'Hola {{1}}' }], rejected_reason: 'NONE' }] });
    if (ruta === 'WABA1/message_templates' && req.method === 'POST') return json({ id: 'T2', status: 'PENDING', category: 'UTILITY' });
    if (ruta === 'WABA1/message_templates' && req.method === 'DELETE') return json({ success: true });
    if (ruta === '1234567890') return json({ url: `http://127.0.0.1:${PUERTO_META}/archivo/1234567890`, mime_type: 'image/jpeg', file_size: 4 });
    if (u.pathname === '/archivo/1234567890') {
      if (req.headers.authorization !== 'Bearer SYS-WA') return json({ error: { message: 'sin token' } }, 401);
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      return res.end(Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    }
    if (ruta === 'PAG1/messages') {
      const b = JSON.parse(cuerpo || '{}');
      return json({ recipient_id: b.recipient.id, message_id: 'mid.SALIDA' + llamadas.length });
    }
    json({ error: { message: `ruta desconocida ${ruta}`, code: 803 } }, 404);
  });
});

// ---------------------------------------------------------------- API falsa (recibe los eventos)
const eventos = [];
let firmasMalas = 0;
const api = http.createServer((req, res) => {
  let cuerpo = '';
  req.on('data', (c) => (cuerpo += c));
  req.on('end', () => {
    if (!eventoValido(cuerpo, req.headers['x-asset-channels-firma'], SECRETO_EV)) { firmasMalas++; res.writeHead(401); return res.end(); }
    eventos.push(JSON.parse(cuerpo));
    res.writeHead(200); res.end('{}');
  });
});

const app = (ruta, o = {}) =>
  fetch(`http://127.0.0.1:${PUERTO_APP}/v1/${ruta}`, {
    ...o,
    headers: { ...(o.interno === false ? {} : { Authorization: `Bearer ${CLAVE}` }), ...(o.body && !o.headers ? { 'Content-Type': 'application/json' } : {}), ...(o.headers ?? {}) },
  });
const webhook = (obj, firma) => {
  const cuerpo = JSON.stringify(obj);
  return fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': firma ?? 'sha256=' + createHmac('sha256', SECRETO_APP).update(cuerpo).digest('hex') },
    body: cuerpo,
  });
};
const eventoDe = async (fn, ms = 8000) => {
  for (let t = 0; t < ms; t += 200) { const e = eventos.find(fn); if (e) return e; await esperar(200); }
  return null;
};

let hijo;
const limpiar = () => {
  if (hijo) hijo.kill();
  meta.close(); api.close();
  try { execSync(`docker rm -f ${CONTENEDOR}`, { stdio: 'ignore' }); } catch { /* ya no estaba */ }
};

(async () => {
  try { execSync(`docker rm -f ${CONTENEDOR}`, { stdio: 'ignore' }); } catch { /* no estaba */ }
  execSync(`docker run -d --name ${CONTENEDOR} -e POSTGRES_PASSWORD=prueba -e POSTGRES_DB=asset_channels_test -p ${PUERTO_PG}:5432 postgres:16-alpine`, { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { execSync(`docker exec ${CONTENEDOR} pg_isready -U postgres -d asset_channels_test`, { stdio: 'ignore' }); break; } catch { await esperar(500); }
  }
  await esperar(1000);
  execSync('npx prisma migrate deploy', { cwd: raiz, env: { ...process.env, DATABASE_URL: DB }, stdio: 'ignore' });
  console.log('  · base de prueba lista (migración aplicada)');
  await new Promise((r) => meta.listen(PUERTO_META, '127.0.0.1', r));
  await new Promise((r) => api.listen(PUERTO_API, '127.0.0.1', r));

  hijo = spawn(process.execPath, ['dist/main.js'], {
    cwd: raiz,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(PUERTO_APP),
      DATABASE_URL: DB,
      CLAVE_CIFRADO: randomBytes(32).toString('base64'),
      URL_PUBLICA: `http://127.0.0.1:${PUERTO_APP}`,
      CLAVE_INTERNA: CLAVE,
      API_EVENTOS_URL: `http://127.0.0.1:${PUERTO_API}/v1/canales/eventos`,
      EVENTOS_SECRETO: SECRETO_EV,
      EVENTOS_CADA_SEG: '1',
      META_APP_ID: '999',
      META_APP_SECRET: SECRETO_APP,
      META_CONFIG_ID_FACEBOOK: 'CFG-FB',
      META_CONFIG_ID_WHATSAPP: 'CFG-WA',
      META_WEBHOOK_TOKEN: 'verificame',
      META_GRAPH_URL: `http://127.0.0.1:${PUERTO_META}`,
      META_DIALOGO_URL: `http://127.0.0.1:${PUERTO_META}`,
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let i = 0; i < 60; i++) {
    try { if ((await app('salud', { interno: false })).ok) break; } catch { /* aún no */ }
    await esperar(300);
  }
  ok((await app('salud', { interno: false })).ok, 'el servicio arranca y llega a su base');

  // ---------------------------------------------------------------- clave interna
  ok((await app('interno/estado', { interno: false })).status === 401, 'sin clave interna no se entra');
  ok((await app('interno/estado', { headers: { Authorization: 'Bearer otra' } })).status === 401, 'con otra clave tampoco');
  const est = await (await app('interno/estado')).json();
  ok(est.facebook && est.whatsapp, 'con la clave: Facebook y WhatsApp disponibles');

  // ---------------------------------------------------------------- webhook: verificación
  ok((await (await fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/webhook?hub.mode=subscribe&hub.verify_token=verificame&hub.challenge=123`)).text()) === '123', 'Meta verifica el webhook con el token');
  ok((await fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/webhook?hub.mode=subscribe&hub.verify_token=no&hub.challenge=1`)).status === 403, 'con otro token no');

  // ---------------------------------------------------------------- conectar Facebook (corredora A)
  const ini = await (await app('interno/conexiones/iniciar', { method: 'POST', body: JSON.stringify({ corredoraId: A, tipo: 'FACEBOOK' }) })).json();
  const urlFb = new URL(ini.url);
  ok(urlFb.pathname === '/v24.0/dialog/oauth' && urlFb.searchParams.get('config_id') === 'CFG-FB' && urlFb.searchParams.get('client_id') === '999', 'la URL de Facebook lleva la app y la configuración');
  const state = urlFb.searchParams.get('state');
  const htmlFb = await (await fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/callback?code=FB-OK&state=${state}`)).text();
  ok(htmlFb.includes('Facebook conectado') && htmlFb.includes('1 página, 1 cuenta de Instagram'), 'vuelta de Facebook: página e Instagram conectados');
  ok(llamadas.some((l) => l.ruta === 'PAG1/subscribed_apps' && l.metodo === 'POST' && l.auth === 'Bearer PAG1-TOKEN' && /leadgen/.test(l.q.subscribed_fields)), 'la página queda suscrita (mensajes y leads) con su propio token');
  const htmlRepetido = await (await fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/callback?code=FB-OK&state=${state}`)).text();
  ok(htmlRepetido.includes('No se pudo conectar'), 'el mismo state no sirve dos veces');

  const listaA = await (await app(`interno/conexiones?corredoraId=${A}`)).json();
  ok(listaA.length === 1 && listaA[0].tipo === 'FACEBOOK' && listaA[0].metaNombre === 'Willy Abad', 'la corredora A ve su conexión');
  ok(listaA[0].activos.map((a) => a.tipo).join() === 'PAGINA,INSTAGRAM' && listaA[0].activos.every((a) => a.suscrito || a.tipo === 'INSTAGRAM'), 'con su página (suscrita) y su Instagram');
  ok(!JSON.stringify(listaA).includes('TOKEN') && !JSON.stringify(listaA).includes('tokenCif'), 'el listado nunca entrega tokens');
  ok((await (await app(`interno/conexiones?corredoraId=${B}`)).json()).length === 0, 'la corredora B no ve nada de A');
  ok(await eventoDe((e) => e.tipo === 'conexion.actualizada' && e.corredoraId === A), 'la API recibe «conexion.actualizada» firmado');

  // ---------------------------------------------------------------- la misma página en otra corredora
  const iniB = await (await app('interno/conexiones/iniciar', { method: 'POST', body: JSON.stringify({ corredoraId: B, tipo: 'FACEBOOK' }) })).json();
  const htmlB = await (await fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/callback?code=FB-OK&state=${new URL(iniB.url).searchParams.get('state')}`)).text();
  ok(htmlB.includes('ya está en otra corredora') && htmlB.includes('Sin cuentas'), 'B no puede tomar la página ni el Instagram de A');
  ok((await (await app(`interno/conexiones?corredoraId=${A}`)).json())[0].activos.length === 2, 'A conserva sus cuentas');
  ok((await (await app(`interno/conexiones?corredoraId=${B}`)).json()).length === 0, 'a B no le queda una conexión vacía (ni su token)');

  // ---------------------------------------------------------------- webhooks
  ok((await webhook({ object: 'page', entry: [] }, 'sha256=00')).status === 401, 'webhook con firma mala: 401');
  ok((await webhook({ object: 'page', entry: [{ id: 'PAG1', messaging: [{ sender: { id: 'PSID9' }, recipient: { id: 'PAG1' }, timestamp: Date.now(), message: { mid: 'mid.1', text: 'Hola, ¿precio?' } }] }] })).status === 200, 'webhook firmado: 200');
  const msj = await eventoDe((e) => e.tipo === 'mensaje.recibido' && e.datos.id === 'mid.1');
  ok(msj && msj.corredoraId === A && msj.datos.canal === 'messenger' && msj.datos.texto === 'Hola, ¿precio?', 'el mensaje de Messenger llega a la API como de la corredora A');
  await webhook({ object: 'instagram', entry: [{ id: 'IG1', messaging: [{ sender: { id: 'IGS1' }, recipient: { id: 'IG1' }, timestamp: Date.now(), message: { mid: 'ig.1', text: 'info' } }] }] });
  ok((await eventoDe((e) => e.datos.id === 'ig.1'))?.corredoraId === A, 'el DM de Instagram llega como de A');
  await webhook({ object: 'page', entry: [{ id: 'PAGX', messaging: [{ sender: { id: 'P' }, recipient: { id: 'PAGX' }, timestamp: Date.now(), message: { mid: 'mid.x', text: 'nadie' } }] }] });
  await webhook({ object: 'page', entry: [{ id: 'PAG1', changes: [{ field: 'leadgen', value: { leadgen_id: 'LEAD1', page_id: 'PAG1', form_id: 'F1', created_time: 1764000000 } }] }] });
  const lead = await eventoDe((e) => e.tipo === 'lead.recibido');
  ok(lead && lead.corredoraId === A && lead.datos.campos.full_name === 'Ana Pérez' && lead.datos.campana === 'Arriendos', 'Lead Ads: el lead llega con las respuestas del formulario');
  ok(!eventos.some((e) => e.datos?.id === 'mid.x'), 'el aviso de una página que no es de nadie se descarta');
  ok(firmasMalas === 0, 'todos los eventos llegaron a la API con firma válida');

  // ---------------------------------------------------------------- WhatsApp (corredora A)
  const iniWa = await (await app('interno/conexiones/iniciar', { method: 'POST', body: JSON.stringify({ corredoraId: A, tipo: 'WHATSAPP' }) })).json();
  const stateWa = new URL(iniWa.url).searchParams.get('state');
  const pag = await fetch(iniWa.url);
  const htmlWa = await pag.text();
  ok(htmlWa.includes('CFG-WA') && htmlWa.includes('connect.facebook.net'), 'la página de WhatsApp abre el registro de Meta');
  ok(/script-src 'nonce-/.test(pag.headers.get('content-security-policy')) && pag.headers.get('cross-origin-opener-policy') === 'same-origin-allow-popups', 'con su CSP y permiso para la ventana de Meta');
  const fin = await (await fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/whatsapp/finalizar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: stateWa, codigo: 'WA-OK', wabaId: 'WABA1', numeroId: 'NUM1' }) })).json();
  ok(fin.ok && fin.texto.includes('1 número de WhatsApp'), 'WhatsApp conectado');
  ok(llamadas.some((l) => l.ruta === 'WABA1/subscribed_apps' && l.auth === 'Bearer SYS-WA'), 'la WABA queda suscrita');
  const reg = llamadas.find((l) => l.ruta === 'NUM1/register');
  ok(reg && /^\d{6}$/.test(JSON.parse(reg.cuerpo).pin), 'el número se registra con un PIN de 6 dígitos');
  const conWa = (await (await app(`interno/conexiones?corredoraId=${A}`)).json()).find((c) => c.tipo === 'WHATSAPP');
  ok(conWa && conWa.activos.some((a) => a.tipo === 'NUMERO' && a.datos.numero === '+56 9 4497 5958' && a.datos.principal), 'la corredora ve su número');
  ok(!JSON.stringify(conWa).includes('pinCif') && conWa.expiraEn === null, 'sin el PIN en el listado; el token del usuario de sistema no vence');
  ok(!(await (await fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/whatsapp/finalizar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: stateWa, codigo: 'WA-OK' }) })).json()).ok, 'el registro de WhatsApp no se puede repetir con el mismo state');

  await webhook({ object: 'whatsapp_business_account', entry: [{ id: 'WABA1', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'NUM1', display_phone_number: '56944975958' }, contacts: [{ wa_id: '56922', profile: { name: 'Pedro' } }], messages: [{ from: '56922', id: 'wamid.1', timestamp: '1764000000', type: 'text', text: { body: 'Quiero visitar' } }] } }] }] });
  const wa = await eventoDe((e) => e.datos?.id === 'wamid.1');
  ok(wa && wa.corredoraId === A && wa.datos.canal === 'whatsapp' && wa.datos.nombre === 'Pedro', 'el WhatsApp entrante llega a la API como de A');

  // ---------------------------------------------------------------- enviar (etapa 2)
  const post = (ruta, b) => app(ruta, { method: 'POST', body: JSON.stringify(b) });
  const ultima = (ruta) => llamadas.filter((l) => l.ruta === ruta).at(-1);
  const env = await (await post('interno/whatsapp/enviar', { corredoraId: A, para: '9 2222 3333', texto: 'Hola, ¿cuándo puedes visitar?' })).json();
  ok(env.id?.startsWith('wamid.SALIDA') && env.para === '56922223333' && env.numeroId === 'NUM1', 'WhatsApp de texto desde el número principal de A (celular chileno con 56)');
  ok(ultima('NUM1/messages').auth === 'Bearer SYS-WA' && JSON.parse(ultima('NUM1/messages').cuerpo).text.body === 'Hola, ¿cuándo puedes visitar?', 'sale con el token de la corredora y el texto exacto');
  await post('interno/whatsapp/enviar', { corredoraId: A, para: '56922223333', plantilla: { nombre: 'asset_primer_contacto', idioma: 'es', componentes: [{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }] }] } });
  const tpl = JSON.parse(ultima('NUM1/messages').cuerpo);
  ok(tpl.type === 'template' && tpl.template.name === 'asset_primer_contacto' && tpl.template.components[0].parameters[0].text === 'Ana', 'envía una plantilla con sus datos');
  await post('interno/whatsapp/enviar', { corredoraId: A, para: '56922223333', media: { tipo: 'document', url: 'https://r2.ejemplo.cl/orden.pdf', texto: 'Tu orden de visita', nombre: 'orden.pdf' }, respondeA: 'wamid.1' });
  const doc = JSON.parse(ultima('NUM1/messages').cuerpo);
  ok(doc.type === 'document' && doc.document.filename === 'orden.pdf' && doc.document.caption === 'Tu orden de visita' && doc.context.message_id === 'wamid.1', 'envía un PDF como respuesta a un mensaje');
  const fuera = await post('interno/whatsapp/enviar', { corredoraId: A, para: '56900000000', texto: 'hola' });
  const jf = await fuera.json();
  ok(fuera.status === 422 && jf.codigo === 131047 && /24 horas/.test(jf.message), 'fuera de las 24 horas: 422 con un texto claro');
  ok((await post('interno/whatsapp/enviar', { corredoraId: A, para: '56922223333', texto: 'x', plantilla: { nombre: 'a', idioma: 'es' } })).status === 400, 'no se mezclan texto y plantilla');
  ok((await post('interno/whatsapp/enviar', { corredoraId: B, para: '56922223333', texto: 'x' })).status === 404, 'B no puede enviar desde el número de A');
  const pls = await (await app(`interno/whatsapp/plantillas?corredoraId=${A}`)).json();
  ok(pls.length === 1 && pls[0].nombre === 'asset_primer_contacto' && pls[0].estado === 'APPROVED' && pls[0].motivoRechazo === null, 'lista las plantillas de la WABA de A');
  const nueva = await (await post('interno/whatsapp/plantillas', { corredoraId: A, nombre: 'recordatorio_visita', idioma: 'es', categoria: 'UTILITY', componentes: [{ type: 'BODY', text: 'Te recuerdo tu visita {{1}}' }] })).json();
  ok(nueva.id === 'T2' && nueva.estado === 'PENDING', 'crea una plantilla (queda en revisión de Meta)');
  ok((await post('interno/whatsapp/plantillas', { corredoraId: A, nombre: 'Con Mayúsculas', idioma: 'es', categoria: 'UTILITY', componentes: [] })).status === 400, 'el nombre de la plantilla se valida');
  const borrada = await app(`interno/whatsapp/plantillas/recordatorio_visita?corredoraId=${A}`, { method: 'DELETE' });
  ok(borrada.ok && ultima('WABA1/message_templates').metodo === 'DELETE' && ultima('WABA1/message_templates').q.name === 'recordatorio_visita', 'borra una plantilla');
  const med = await app(`interno/whatsapp/media/1234567890?corredoraId=${A}`);
  const bytes = Buffer.from(await med.arrayBuffer());
  ok(med.ok && med.headers.get('content-type') === 'image/jpeg' && bytes.length === 4 && bytes[0] === 0xff, 'descarga la foto que mandó el cliente (con el token de la corredora)');
  ok((await app(`interno/whatsapp/media/1234567890?corredoraId=${B}`)).status === 404, 'B no puede descargar archivos con las cuentas de A');
  const msn = await (await post('interno/meta/enviar', { corredoraId: A, canal: 'messenger', cuentaId: 'PAG1', para: 'PSID9', texto: 'Hola, te ayudo' })).json();
  ok(msn.id && ultima('PAG1/messages').auth === 'Bearer PAG1-TOKEN' && JSON.parse(ultima('PAG1/messages').cuerpo).messaging_type === 'RESPONSE', 'responde por Messenger con el token de la página');
  await post('interno/meta/enviar', { corredoraId: A, canal: 'instagram', cuentaId: 'IG1', para: 'IGS1', media: { tipo: 'image', url: 'https://r2.ejemplo.cl/f.jpg' } });
  const li = JSON.parse(ultima('PAG1/messages').cuerpo);
  ok(li.recipient.id === 'IGS1' && li.message.attachment.type === 'image', 'responde por Instagram (desde su página) con una foto');
  ok((await post('interno/meta/enviar', { corredoraId: A, canal: 'instagram', cuentaId: 'IGX', para: 'x', texto: 'x' })).status === 404, 'no responde desde una cuenta que no es de la corredora');


  // ---------------------------------------------------------------- token vencido
  leadVencido = true;
  await webhook({ object: 'page', entry: [{ id: 'PAG1', changes: [{ field: 'leadgen', value: { leadgen_id: 'LEAD1', page_id: 'PAG1' } }] }] });
  await eventoDe((e) => e.tipo === 'lead.recibido' && e.datos.campos === null);
  const vencida = (await (await app(`interno/conexiones?corredoraId=${A}`)).json()).find((c) => c.tipo === 'FACEBOOK');
  ok(vencida.estado === 'VENCIDA', 'si Meta rechaza el token, la conexión queda vencida (la app pedirá reconectar)');

  // ---------------------------------------------------------------- desconectar
  ok((await app(`interno/conexiones/${conWa.id}?corredoraId=${B}`, { method: 'DELETE' })).status === 404, 'B no puede desconectar lo de A');
  ok((await app(`interno/conexiones/${conWa.id}?corredoraId=${A}`, { method: 'DELETE' })).ok, 'A desconecta su WhatsApp');
  ok(llamadas.some((l) => l.ruta === 'WABA1/subscribed_apps' && l.metodo === 'DELETE'), 'se deja de escuchar la WABA en Meta');
  const antes = eventos.length;
  await webhook({ object: 'whatsapp_business_account', entry: [{ id: 'WABA1', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'NUM1' }, messages: [{ from: '1', id: 'wamid.2', timestamp: '1', type: 'text', text: { body: 'x' } }] } }] }] });
  await esperar(2500);
  ok(!eventos.slice(antes).some((e) => e.datos?.id === 'wamid.2'), 'después de desconectar, sus mensajes ya no llegan');

  // ---------------------------------------------------------------- borrado de datos pedido por Meta
  const datos = Buffer.from(JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: 'FBU1' })).toString('base64url');
  const sr = createHmac('sha256', SECRETO_APP).update(datos).digest('base64url') + '.' + datos;
  const br = await (await fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/borrar-datos`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `signed_request=${sr}` })).json();
  ok(br.confirmation_code && br.url.includes(br.confirmation_code), 'Meta pide borrar datos: responde código y enlace');
  ok((await (await app(`interno/conexiones?corredoraId=${A}`)).json()).length === 0, 'las conexiones de esa persona quedaron borradas');
  ok((await (await fetch(br.url)).text()).includes('Datos borrados'), 'la persona puede ver que se hizo');
  const malo = await (await fetch(`http://127.0.0.1:${PUERTO_APP}/v1/meta/borrar-datos`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'signed_request=abc.def' })).json();
  ok(malo.error && !malo.confirmation_code, 'un signed_request falso no borra nada');

  console.log('\ne2e: todo bien');
  limpiar();
})().catch((e) => {
  console.error(e);
  limpiar();
  process.exit(1);
});
