// Prueba de la REVISIÓN NOTARIAL (src/documentos/revision-notarial.ts), contra la API corriendo (yarn dev), asset_dev, R2 de
// desarrollo y Adobe de verdad (ADOBE_CLIENT_ID/SECRET en api/.env; el documento es ficticio). Recorre el flujo completo: el
// corredor sube un Word, la notaría lo ve por el link, baja el Word, sube su versión en PDF y aprueba; el corredor marca la final,
// baja el PDF final con su huella, cambia el link y anula. Crea una corredora de prueba y al final la borra (y sus archivos de R2).
// Uso: node test/revision-notarial-e2e.js [url]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const argon2 = require('argon2');
const { PrismaClient } = require('@prisma/client');
const { S3Client, DeleteObjectCommand } = require('@aws-sdk/client-s3');

const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].replace(/^"|"$/g, '')]));
process.env.DATABASE_URL = env.DATABASE_URL;
const B = (process.argv[2] || 'http://localhost:3000') + '/v1';
const ok = (c, m) => { if (!c) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };
const req = async (metodo, ruta, cuerpo, token) => {
  const r = await fetch(B + ruta, { method: metodo, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  let j = null; try { j = await r.json(); } catch { /* sin cuerpo */ }
  return { s: r.status, j };
};
const ingresar = async (email, clave) => (await req('POST', '/auth/ingresar', { email, clave })).j.tokenAcceso;
const bajar = async (url) => Buffer.from(await (await fetch(url)).arrayBuffer());
const WORD = fs.readFileSync(path.join(__dirname, '..', '..', 'desktop', 'test', 'fixtures', 'contrato.docx'));

(async () => {
  const db = new PrismaClient();
  const SUF = Date.now().toString(36);
  let co;
  try {
    const hash = await argon2.hash('Prueba-1234');
    co = await db.corredora.create({ data: { nombre: `E2E Notaría ${SUF}` } });
    const nu = (n) => db.usuario.create({ data: { corredoraId: co.id, email: `e2e-notaria${n}-${SUF}@prueba.cl`, nombre: 'Corredor ' + n.toUpperCase(), hashClave: hash } });
    const c1 = await nu('a'); const c2 = await nu('b');
    const tA = await ingresar(c1.email, 'Prueba-1234'); const tB = await ingresar(c2.email, 'Prueba-1234');
    ok(!!tA && !!tB, 'dos corredores de prueba entran');
    const prop = await db.propiedad.create({ data: { corredoraId: co.id, codigo: 'PF-9501', titulo: 'Depto Providencia', tipo: 'departamento', venta: true, direccion: 'Av. Providencia 1000', comuna: 'Providencia' } });
    const neg = await db.negocio.create({ data: { id: `nr${SUF}`, corredoraId: co.id, tipo: 'venta', etapa: 'promesa', propiedadId: prop.id, corredorId: c1.id, datos: {} } });

    // --- el corredor la crea con un Word
    let r = await req('POST', '/revisiones-notariales', { negocioId: neg.id, documento: 'promesa', titulo: 'Promesa de compraventa PF-9501', notaria: { nombre: 'Notaría Prueba', correo: 'notaria@prueba.cl' }, archivo: Buffer.from('hola, esto no es un documento de verdad, solo texto suelto para probar que lo rechaza'.repeat(3)).toString('base64'), nombre: 'nota.txt' }, tA);
    ok(r.s === 400 && /Word \(\.docx\) o en PDF/.test(r.j.message), 'un archivo que no es Word ni PDF se rechaza');
    r = await req('POST', '/revisiones-notariales', { negocioId: neg.id, documento: 'promesa', titulo: 'Promesa de compraventa PF-9501', notaria: { nombre: 'Notaría Prueba', correo: 'notaria@prueba.cl' }, archivo: WORD.toString('base64'), nombre: 'Promesa PF-9501.docx' }, tA);
    ok(r.s === 200 && /^http:\/\/localhost:3030\/[\w-]{43}$/.test(r.j.link), 'crea la revisión y devuelve el link de asset-notary');
    const rev = r.j.revision; const token = r.j.link.split('/').pop();
    ok(rev.versiones.length === 1 && rev.versiones[0].tieneWord && rev.versiones[0].autor === 'corredor' && rev.propiedadId === prop.id, 'versión 1 del corredor con Word y PDF, ligada a la propiedad del negocio');
    const fila = await db.revisionNotarial.findUnique({ where: { id: rev.id } });
    ok(fila.tokenHash === crypto.createHash('sha256').update(token).digest('hex') && !JSON.stringify(fila).includes(token), 'en la base solo queda el hash del token');

    r = await req('GET', `/revisiones-notariales/${rev.id}`, null, tB);
    ok(r.s === 403, 'otro corredor no ve la revisión de un negocio ajeno');
    r = await req('GET', `/revisiones-notariales?negocioId=${neg.id}`, null, tA);
    ok(r.s === 200 && r.j.revisiones.length === 1 && r.j.revisiones[0].link === `http://localhost:3030/${token}`, 'el corredor la ve en la lista del negocio y puede volver a copiar el mismo link');
    r = await req('GET', `/revisiones-notariales/${rev.id}/versiones/1/pdf`, null, tA);
    const pdf1 = await bajar(r.j.url);
    ok(r.s === 200 && pdf1.subarray(0, 5).toString() === '%PDF-' && crypto.createHash('sha256').update(pdf1).digest('hex') === rev.versiones[0].sha256, 'el PDF de la versión 1 (convertido por Adobe) baja y coincide con su huella');

    // --- la notaría, solo con el link
    r = await req('GET', `/notary/${token}`);
    ok(r.s === 200 && r.j.titulo === 'Promesa de compraventa PF-9501' && r.j.corredora === co.nombre && r.j.corredor.nombre === 'Corredor A' && r.j.versiones.length === 1, 'la notaría ve el documento, la corredora y el corredor');
    ok(!('sha256' in r.j.versiones[0]) && !JSON.stringify(r.j).includes(co.id), 'a la notaría no le llegan ids internos ni huellas');
    ok(!!(await db.revisionNotarial.findUnique({ where: { id: rev.id } })).vistoNotariaEn, 'queda marcado que la notaría lo abrió');
    r = await req('GET', `/notary/${token}/versiones/1/docx`);
    const w1 = await bajar(r.j.url);
    ok(r.s === 200 && w1[0] === 0x50 && w1[1] === 0x4b && /\(v1\)\.docx$/.test(r.j.nombre), 'la notaría baja el Word de la versión 1');
    r = await req('POST', `/notary/${token}/version`, { archivo: pdf1.toString('base64'), nombre: 'Promesa corregida.pdf', comentario: 'Corregimos la cláusula cuarta.', autor: 'Juan Notario' });
    ok(r.s === 200 && r.j.versiones.length === 2 && r.j.versiones[1].autor === 'notaria' && r.j.versiones[1].autorNombre === 'Juan Notario' && r.j.versiones[1].tieneWord, 'la notaría sube su versión en PDF y se le saca el Word');
    const aviso = await db.aviso.findFirst({ where: { corredoraId: co.id, usuarioId: c1.id } });
    ok(aviso && /subió la versión 2/.test(aviso.texto) && /cláusula cuarta/.test(aviso.texto), 'al corredor le llega el aviso (sin WhatsApp vinculado, en la app)');
    r = await req('POST', `/notary/${token}/aprobar`, { comentario: 'Conforme.' });
    ok(r.s === 200 && r.j.aprobadaNotaria === 2, 'la notaría aprueba sin cambios la última versión');

    // --- el corredor marca la final y la baja para firmar
    r = await req('GET', `/revisiones-notariales/${rev.id}/final/pdf`, null, tA);
    ok(r.s === 409, 'sin versión final no hay PDF para firmar');
    r = await req('POST', `/revisiones-notariales/${rev.id}/final`, {}, tA);
    ok(r.s === 200 && r.j.estado === 'final' && r.j.versionFinal === 2, 'el corredor marca la última versión como final');
    r = await req('POST', `/notary/${token}/version`, { archivo: pdf1.toString('base64'), nombre: 'otra.pdf' });
    ok(r.s === 409, 'cerrada, la notaría ya no puede subir versiones');
    r = await req('GET', `/revisiones-notariales/${rev.id}/final/pdf`, null, tA);
    ok(r.s === 200 && r.j.n === 2 && crypto.createHash('sha256').update(Buffer.from(r.j.pdf, 'base64')).digest('hex') === r.j.sha256, 'el PDF final baja con su huella para enviarlo a firmar');
    r = await req('POST', `/revisiones-notariales/${rev.id}/reabrir`, {}, tA);
    ok(r.s === 200 && r.j.estado === 'abierta' && r.j.versionFinal === null, 'se puede reabrir');

    // --- link nuevo y anular
    r = await req('POST', `/revisiones-notariales/${rev.id}/nuevo-link`, {}, tA);
    const token2 = r.j.link.split('/').pop();
    ok(r.s === 200 && token2 !== token, 'un link nuevo');
    ok((await req('GET', `/notary/${token}`)).s === 404 && (await req('GET', `/notary/${token2}`)).s === 200, 'el link anterior deja de servir y el nuevo sí');
    r = await req('POST', `/revisiones-notariales/${rev.id}/anular`, {}, tA);
    r = await req('GET', `/notary/${token2}`);
    ok(r.s === 410 && /anulada/.test(r.j.message), 'anulada, el link dice que fue anulada');
    await db.revisionNotarial.update({ where: { id: rev.id }, data: { estado: 'abierta', expiraEn: new Date(Date.now() - 1000) } });
    r = await req('GET', `/notary/${token2}`);
    ok(r.s === 410 && /venció/.test(r.j.message), 'vencido, el link dice que venció');
    ok((await req('GET', `/notary/no-es-un-token`)).s === 404, 'un token mal formado: 404');
    ok((await req('GET', `/revisiones-notariales/${rev.id}`)).s === 401, 'las rutas del corredor piden sesión');
    const act = await db.actividad.findMany({ where: { corredoraId: co.id, entidadTipo: 'negocio', entidadId: neg.id } });
    ok(act.length >= 5 && act.some((a) => /Notaría Prueba subió la versión 2/.test(a.texto)), 'todo queda en el historial del negocio');
    console.log('OK revisión notarial');
  } finally {
    if (co) {
      const w = { where: { corredoraId: co.id } };
      const claves = (await db.revisionVersion.findMany({ where: { revision: { corredoraId: co.id } } }).catch(() => [])).flatMap((v) => [v.pdfClave, v.docxClave]).filter(Boolean);
      const s3 = new S3Client({ region: 'auto', endpoint: env.R2_ENDPOINT, credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY } });
      for (const k of claves) await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: k })).catch((e) => console.log('R2: ' + e.message));
      const usuarios = (await db.usuario.findMany({ ...w, select: { id: true } })).map((u) => u.id);
      for (const m of ['revisionNotarial', 'aviso', 'actividad', 'negocio', 'propiedad']) await db[m].deleteMany(w).catch((e) => console.log('limpieza ' + m + ': ' + e.message));
      await db.sesion.deleteMany({ where: { usuarioId: { in: usuarios } } }).catch(() => null);
      await db.usuario.deleteMany(w).catch(() => null);
      await db.corredora.delete({ where: { id: co.id } }).catch((e) => console.log('limpieza corredora: ' + e.message));
    }
    await db.$disconnect();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
