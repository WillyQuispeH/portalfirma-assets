// Prueba de punta a punta de las integraciones POR USUARIO que maneja soporte en asset-admin (src/soporte/soporte-usuario-integraciones.ts)
// y de su efecto en Portalfirma (src/conexiones/portalfirma-api.ts), contra la API corriendo (yarn dev) y asset_dev, con un Portalfirma
// FALSO. El administrador de .env (SEMBRAR_ADMIN_*) debe estar en PLATAFORMA_REVISORES. Crea una corredora de prueba y al final la borra.
// Uso: node test/soporte-usuario-integraciones-e2e.js [url]
// Revisa: solo soporte; usuario de Portalfirma (UUID) por usuario → va como userId en sendToSign; credenciales propias (se prueban
// antes de guardar, quedan cifradas y se usan al enviar; al quitarlas vuelve a las de la corredora); WhatsApp vinculado por soporte
// (sin repetir un celular de otro) y desvinculado; quitar una conexión del usuario (Google).
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const argon2 = require('argon2');
const { PrismaClient } = require('@prisma/client');

const env = Object.fromEntries(
  fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].trim().replace(/^"(.*)"$/, '$1')]),
);
const B = (process.argv[2] || 'http://localhost:3000') + '/v1';
const ok = (c, m) => { if (!c) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };
const req = async (metodo, ruta, cuerpo, token) => {
  const r = await fetch(B + ruta, { method: metodo, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
};
const ingresar = async (email, clave) => (await req('POST', '/auth/ingresar', { email, clave })).j?.tokenAcceso;
const SUF = Date.now().toString(36);
function cifrar(texto) {
  const llave = Buffer.from(env.CONEXIONES_CLAVE, 'base64'); const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', llave, iv); const d = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), d.toString('base64url')].join('.');
}

// ---------------------------------------------------------------- Portalfirma falso: la cuenta de la corredora y la de un usuario
const CUSTOMER = '11111111-2222-3333-4444-555555555555';
const CUENTAS = { ['id-emp-' + SUF]: { email: 'int@x.cl', password: 'clave-pf', token: 'tok-emp' }, ['id-usr-' + SUF]: { email: 'ana@x.cl', password: 'clave-ana', token: 'tok-ana' } };
const envios = []; const OP = 600000000 + Math.floor(Math.random() * 90000000);
function portalfirmaFalso() {
  const s = http.createServer(async (rq, rs) => {
    const json = (st, o) => { rs.writeHead(st, { 'content-type': 'application/json' }).end(JSON.stringify(o)); };
    let b = ''; for await (const c of rq) b += c;
    const cta = CUENTAS[rq.headers.id];
    if (!cta) return json(401, { success: false, data: null, error: 'Acceso denegado' });
    if (rq.method === 'POST' && rq.url === '/api/auth/generateToken') {
      const c = JSON.parse(b || '{}');
      return c.customer_id === CUSTOMER && c.email === cta.email && c.password === cta.password ? json(200, { success: true, data: { token: cta.token }, error: null }) : json(401, { success: false, data: null, error: 'Unauthorized' });
    }
    if (rq.headers.authorization !== 'Bearer ' + cta.token) return json(401, { success: false, data: null, error: 'Unauthorized' });
    if (rq.method === 'POST' && rq.url === '/api/document/sendToSign') { envios.push({ id: rq.headers.id, ...JSON.parse(b) }); return json(201, { success: true, data: { processId: 'a1000000-0000-4000-8000-000000000001' }, error: null }); }
    if (rq.method === 'GET' && rq.url === '/api/document/getByProcessId/a1000000-0000-4000-8000-000000000001') return json(200, { success: true, data: { processId: 'a1000000-0000-4000-8000-000000000001', operation: OP + envios.length, status: 'process', signatories: [] }, error: null });
    return json(404, { success: false, data: null, error: 'Not Found' });
  });
  return new Promise((r) => s.listen(0, '127.0.0.1', () => r(s)));
}
const PDF = Buffer.from('%PDF-1.4\n' + 'x'.repeat(200)).toString('base64');
const firmantes = [{ rut: '11.111.111-1', nombre: 'Ana María Visitante Rojas', email: 'ana@x.cl', alias: 'visitante', tipoFirma: 'simple' }];

(async () => {
  const db = new PrismaClient();
  const srv = await portalfirmaFalso(); const apiUrl = `http://127.0.0.1:${srv.address().port}/api`;
  let co = null;
  try {
    const hash = await argon2.hash('clave-e2e-123', { type: argon2.argon2id });
    co = await db.corredora.create({ data: { nombre: `E2E UsrInt ${SUF}` } });
    const nu = (n, rol) => db.usuario.create({ data: { corredoraId: co.id, email: `e2e-ui${n}-${SUF}@prueba.cl`, nombre: 'E2E UI ' + n, hashClave: hash, ...(rol ? { rol } : {}) } });
    const adm = await nu('a', 'ADMIN'); const ana = await nu('ana'); const beto = await nu('beto');
    const tA = await ingresar(adm.email, 'clave-e2e-123'); const tAna = await ingresar(ana.email, 'clave-e2e-123');
    const rev = await ingresar(env.SEMBRAR_ADMIN_EMAIL, env.SEMBRAR_ADMIN_CLAVE);
    ok(tA && tAna && rev, 'ingresan el administrador de la corredora, una corredora y soporte');
    // la corredora conectada con su cuenta de Portalfirma
    await db.conexion.create({ data: { corredoraId: co.id, usuarioId: null, dueno: 'corredora', proveedor: 'portalfirma_api', tipo: 'clave', estado: 'activa', accesoCif: cifrar(JSON.stringify({ id: 'id-emp-' + SUF, password: 'clave-pf' })), datos: { customerId: CUSTOMER, email: 'int@x.cl', apiUrl } } });

    // ---- solo soporte
    const ver = (t, u = ana.id) => req('GET', `/soporte/usuario-integraciones?usuarioId=${u}`, null, t);
    ok((await ver(tA)).s === 403, 'el administrador de la corredora no entra a soporte');
    let r = await ver(rev);
    ok(r.s === 200 && r.j.usuario.id === ana.id && r.j.portalfirma.corredoraConectada && !r.j.portalfirma.userId && !r.j.portalfirma.propias && !r.j.whatsapp && !r.j.conexiones.length, 'soporte ve sus integraciones: la corredora conectada a Portalfirma y nada propio');

    // ---- usuario de Portalfirma
    ok((await req('PUT', '/soporte/usuario-integraciones/portalfirma', { usuarioId: ana.id, userId: 'no-uuid' }, rev)).s === 400, 'el usuario de Portalfirma debe ser un UUID');
    const PFU = '9b2f6c1e-1d2a-4b3c-8d4e-5f6a7b8c9d0e';
    r = await req('PUT', '/soporte/usuario-integraciones/portalfirma', { usuarioId: ana.id, userId: PFU }, rev);
    ok(r.s === 200 && r.j.portalfirma.userId === PFU, 'soporte le asigna su usuario de Portalfirma');
    r = await req('POST', '/firmas-envio/pdf', { pdf: PDF, nombre: 'Orden.pdf', firmantes, tramite: 'none' }, tAna);
    ok(r.s === 201 && envios.at(-1).userId === PFU && envios.at(-1).id === 'id-emp-' + SUF, 'al enviar va su usuario de Portalfirma (con las credenciales de la corredora)');

    // ---- credenciales propias
    const cred = { usuarioId: ana.id, id: 'id-usr-' + SUF, customerId: CUSTOMER, email: 'ana@x.cl', password: 'mala', apiUrl };
    r = await req('PUT', '/soporte/usuario-integraciones/portalfirma/credenciales', cred, rev);
    ok(r.s === 400 && /no aceptó/.test(r.j.message), 'credenciales propias malas: Portalfirma no las acepta y no se guardan');
    r = await req('PUT', '/soporte/usuario-integraciones/portalfirma/credenciales', { ...cred, password: 'clave-ana' }, rev);
    ok(r.s === 200 && r.j.portalfirma.propias?.email === 'ana@x.cl' && r.j.portalfirma.userId === PFU && !JSON.stringify(r.j).includes('clave-ana'), 'con las buenas quedan guardadas (sin mostrar la contraseña) y conserva su usuario');
    const fila = await db.conexion.findFirst({ where: { corredoraId: co.id, proveedor: 'portalfirma_api', dueno: ana.id } });
    ok(fila.accesoCif && !fila.accesoCif.includes('clave-ana') && fila.usuarioId === ana.id, 'en la base quedan cifradas, a nombre del usuario');
    r = await req('POST', '/firmas-envio/pdf', { pdf: PDF, nombre: 'Orden.pdf', firmantes, tramite: 'none' }, tAna);
    ok(r.s === 201 && envios.at(-1).id === 'id-usr-' + SUF && envios.at(-1).userId === PFU, 'al enviar usa SUS credenciales');
    const tBeto = await ingresar(beto.email, 'clave-e2e-123');
    r = await req('POST', '/firmas-envio/pdf', { pdf: PDF, nombre: 'Orden.pdf', firmantes, tramite: 'none' }, tBeto);
    ok(r.s === 201 && envios.at(-1).id === 'id-emp-' + SUF && !('userId' in envios.at(-1)), 'otro corredor sin nada propio usa las de la corredora y no manda userId');
    r = await req('DELETE', `/soporte/usuario-integraciones/portalfirma/credenciales?usuarioId=${ana.id}`, null, rev);
    ok(r.s === 200 && !r.j.portalfirma.propias && r.j.portalfirma.userId === PFU, 'al quitar las credenciales propias conserva su usuario de Portalfirma');
    r = await req('POST', '/firmas-envio/pdf', { pdf: PDF, nombre: 'Orden.pdf', firmantes, tramite: 'none' }, tAna);
    ok(r.s === 201 && envios.at(-1).id === 'id-emp-' + SUF, 'y vuelve a enviar con las de la corredora');

    // ---- WhatsApp
    r = await req('PUT', '/soporte/usuario-integraciones/whatsapp', { usuarioId: ana.id, telefono: '+56 9 8111 2233' }, rev);
    ok(r.s === 200 && r.j.whatsapp.activo && r.j.whatsapp.telefono === '+56 9 8111 2233', 'soporte vincula su celular (sin el código ASSET)');
    const v = await db.waVinculo.findUnique({ where: { usuarioId: ana.id } });
    ok(v.activo && v.telefonoNorm === '981112233', 'queda activo y con el número normalizado (lo reconoce el lector)');
    r = await req('PUT', '/soporte/usuario-integraciones/whatsapp', { usuarioId: beto.id, telefono: '981112233' }, rev);
    ok(r.s === 400 && /ya está vinculado/.test(r.j.message), 'el mismo celular no se vincula a otro usuario');
    r = await req('DELETE', `/soporte/usuario-integraciones/whatsapp?usuarioId=${ana.id}`, null, rev);
    ok(r.s === 200 && !r.j.whatsapp.activo && !r.j.whatsapp.telefono, 'y lo desvincula');

    // ---- conexiones del usuario (Google)
    await db.conexion.create({ data: { corredoraId: co.id, usuarioId: ana.id, dueno: ana.id, proveedor: 'google', tipo: 'oauth', estado: 'activa', cuentaNombre: 'ana@gmail.com', accesoCif: cifrar('tok') } });
    r = await ver(rev);
    ok(r.j.conexiones.length === 1 && r.j.conexiones[0].proveedor === 'google' && r.j.conexiones[0].cuenta === 'ana@gmail.com', 've su Google conectado');
    ok((await req('DELETE', `/soporte/usuario-integraciones/conexion?usuarioId=${ana.id}&proveedor=portalfirma_api`, null, rev)).s === 400, 'Portalfirma no se quita por ahí');
    r = await req('DELETE', `/soporte/usuario-integraciones/conexion?usuarioId=${ana.id}&proveedor=google`, null, rev);
    ok(r.s === 200 && !r.j.conexiones.length, 'y lo quita (él vuelve a conectarlo)');
    console.log('OK soporte usuario integraciones');
  } finally {
    srv.closeAllConnections(); srv.close();
    if (co) {
      const w = { where: { corredoraId: co.id } };
      for (const m of ['firma', 'conexion', 'waVinculo', 'registro', 'actividad', 'aviso']) await db[m].deleteMany(w).catch(() => null);
      await db.sesion.deleteMany({ where: { usuario: { corredoraId: co.id } } }).catch(() => null);
      await db.usuario.deleteMany(w).catch(() => null); await db.corredora.delete({ where: { id: co.id } }).catch((e) => console.warn('no se borró la corredora de prueba:', e.message));
    }
    await db.$disconnect();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
