// «Notaría» en la ficha del negocio (negocios/RevisionNotarial.tsx, modal-159) contra la API real de Asset (SIN PF_MOCK), con Adobe y R2 de
// desarrollo y un documento ficticio: el corredor sube el Word y crea el link; la notaría (por el link, como asset-notary) sube su versión; el
// corredor la ve, la marca final y «Enviar a firmar» abre la pantalla de envío con el PDF final ligado al negocio. Al final deshace todo.
// Requiere la API corriendo (start-dev.ps1). Uso: node test/revision-notarial-api-e2e.js [url-de-la-api]
const { _electron: electron } = require('playwright'); const path = require('path'); const fs = require('fs'); const os = require('os');
const ok = (c, m) => { if (!c) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };
const API_DIR = path.join(__dirname, '..', '..', 'api');
const env = Object.fromEntries(fs.readFileSync(path.join(API_DIR, '.env'), 'utf8').split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].trim().replace(/^"(.*)"$/, '$1')]));
const API = (process.argv[2] || 'http://localhost:3000') + '/v1';
process.env.DATABASE_URL ||= env.DATABASE_URL;
const { PrismaClient } = require(path.join(API_DIR, 'node_modules', '@prisma/client'));
const { S3Client, DeleteObjectCommand } = require(path.join(API_DIR, 'node_modules', '@aws-sdk/client-s3'));
const SUF = Date.now().toString(36);
const WORD = path.join(__dirname, 'fixtures', 'contrato.docx');
const req = async (metodo, ruta, cuerpo, token) => {
  const r = await fetch(API + ruta, { method: metodo, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  let j = null; try { j = await r.json(); } catch {} return { s: r.status, j };
};

(async () => {
  const db = new PrismaClient(); const inicio = new Date();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-rn-'));
  let admin = null, app = null, prop = null, cli = null, negId = null;
  try {
    admin = await db.usuario.findUnique({ where: { email: String(env.SEMBRAR_ADMIN_EMAIL).toLowerCase() } });
    const tok = (await req('POST', '/auth/ingresar', { email: env.SEMBRAR_ADMIN_EMAIL, clave: env.SEMBRAR_ADMIN_CLAVE })).j.tokenAcceso;
    prop = (await req('POST', '/propiedades', { titulo: `E2E Notaría ${SUF}`, tipo: 'departamento', venta: true, direccion: 'Av. Prueba 123', comuna: 'Providencia' }, tok)).j;
    cli = (await req('POST', '/personas', { nombre: `E2E Comprador ${SUF}`, email: `comp-${SUF}@prueba.cl`, roles: ['comprador'] }, tok)).j;

    app = await electron.launch({ args: ['.', '--no-sandbox', `--user-data-dir=${path.join(tmp, 'ud')}`], cwd: path.join(__dirname, '..'),
      env: { ...process.env, PF_MOCK: '', PF_MOCK_LOGGED: '', PF_MOCK_ASSET_LOGIN: '', PF_ASSET_API: API, PF_INMO_DIR: path.join(tmp, 'inmo'), PF_AI_MANAGED: 'none', PF_NO_TOURS: '1' } });
    const w = await app.firstWindow(); const errs = []; w.on('pageerror', (e) => errs.push(e.message));
    const shot = (n) => w.screenshot({ path: path.join(__dirname, n) }).catch(() => {});
    const call = (fn, ...a) => w.evaluate(([f, x]) => window.pf[f](...x).then((r) => { if (!r.ok) throw new Error(r.error); return r.data; }), [fn, a]);
    await w.setViewportSize({ width: 1400, height: 900 });
    await w.waitForSelector('#assetAcceso #acEmail', { timeout: 20000 });
    await w.fill('#acEmail', env.SEMBRAR_ADMIN_EMAIL); await w.fill('#acClave', env.SEMBRAR_ADMIN_CLAVE); await w.click('#acEntrar');
    await w.waitForSelector('#assetAcceso', { state: 'detached', timeout: 30000 });
    const n = await call('negGuardar', { tipo: 'venta', propId: prop.id, clienteId: cli.id, valor: { valor: 5000, moneda: 'UF' } }); negId = n.id;
    await w.evaluate((id) => window.Negocios.abrirNegocio(id), n.id);
    await w.waitForSelector('#ngPlNot', { timeout: 15000 });
    await w.waitForFunction(() => /Sin revisiones/.test(document.querySelector('#ngPlNot')?.textContent || ''), null, { timeout: 10000 }).catch(() => null);
    ok(/Sin revisiones/.test(await w.textContent('#ngPlNot')), 'la ficha del negocio muestra «Notaría» en la barra: ' + await w.textContent('#ngPlNot'));

    await w.click('#ngPlNot'); await w.waitForSelector('#rnNueva');
    ok(await w.isDisabled('#rnCrear'), 'sin documento no se puede crear el link');
    await w.setInputFiles('#rnNueva input[type=file]', WORD);
    await w.fill('#rnNotaria', 'Notaría Prueba'); await w.fill('#rnTel', '+56 9 1111 2222');
    await shot('rn1-nueva.png');
    await w.click('#rnCrear'); await w.waitForSelector('#rnDetalle', { timeout: 90000 });
    const link = await w.inputValue('#rnLink');
    ok(/^http:\/\/localhost:3030\/[\w-]{43}$/.test(link), 'crea la revisión y muestra el link para la notaría');
    const rev = await db.revisionNotarial.findFirst({ where: { negocioId: n.id }, include: { versiones: true } });
    ok(rev && rev.versiones.length === 1 && rev.versiones[0].docxClave && rev.titulo === `Promesa de compraventa ${prop.codigo}`, 'en la base: versión 1 con Word y PDF y el título del documento con el código de la propiedad');
    await shot('rn2-link.png');

    // la notaría sube su versión por el link (lo mismo que hace asset-notary)
    const token = link.split('/').pop();
    const pdf1 = await (await fetch((await req('GET', `/notary/${token}/versiones/1/pdf`)).j.url)).arrayBuffer();
    const r = await req('POST', `/notary/${token}/version`, { archivo: Buffer.from(pdf1).toString('base64'), nombre: 'Promesa revisada.pdf', comentario: 'Ajustamos la cláusula quinta.', autor: 'Ana Notaria' });
    ok(r.s === 200 && r.j.versiones.length === 2, 'la notaría sube la versión 2 por el link');
    await w.click('#rnMas'); await w.click('#rnRecargar');
    await w.waitForSelector('text=Ajustamos la cláusula quinta.', { timeout: 15000 });
    ok(/Nueva versión de la notaría/.test(await w.textContent('#rnDetalle')), 'el corredor ve la versión de la notaría con su comentario');
    await w.click('#rnMarcarFinal'); await w.waitForSelector('#rnFirmar', { timeout: 15000 });
    ok((await db.revisionNotarial.findUnique({ where: { id: rev.id } })).versionFinal === 2, 'marca la versión 2 como final');
    await shot('rn3-final.png');

    await w.evaluate(() => { window.__capturado = null; window.__envio.analizar = async (a) => { window.__capturado = { a, ctx: window.__negCtx }; }; });
    await w.click('#rnFirmar');
    const cap = await (async () => { for (let i = 0; i < 60; i++) { const c = await w.evaluate(() => window.__capturado); if (c) return c; await new Promise((x) => setTimeout(x, 500)); } return null; })();
    ok(cap && /\.pdf$/.test(cap.a.path) && fs.readFileSync(cap.a.path).subarray(0, 5).toString() === '%PDF-' && cap.ctx?.id === n.id, '«Enviar a firmar» lleva el PDF final a la pantalla de envío, ligado al negocio');
    ok(!(await w.$('#rnDetalle')), 'y cierra la ventana de la notaría');
    await w.evaluate((id) => window.Negocios.abrirNegocio(id), n.id); await w.waitForSelector('#ngPlNot');
    await w.waitForFunction(() => /versión 2 final/.test(document.querySelector('#ngPlNot')?.textContent || ''), null, { timeout: 10000 });
    ok(true, 'la barra resume «versión 2 final»');
    ok(!errs.length, 'sin errores de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
    console.log('OK revisión notarial en el escritorio');
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally {
    await app?.close().catch(() => {});
    try {
      if (negId) {
        const vs = await db.revisionVersion.findMany({ where: { revision: { negocioId: negId } } });
        const s3 = new S3Client({ region: 'auto', endpoint: env.R2_ENDPOINT, credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY } });
        for (const k of vs.flatMap((v) => [v.pdfClave, v.docxClave]).filter(Boolean)) await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: k })).catch(() => null);
        await db.revisionNotarial.deleteMany({ where: { negocioId: negId } });
        await db.aviso.deleteMany({ where: { usuarioId: admin?.id, creadoEn: { gte: inicio } } }).catch(() => null);
        await db.negocio.deleteMany({ where: { id: negId } });
      }
      const ids = [prop?.id, cli?.id, negId].filter(Boolean);
      await db.actividad.deleteMany({ where: { OR: [{ entidadId: { in: ids } }, { ref2: { in: ids } }] } });
      if (prop) { await db.propiedadPersona.deleteMany({ where: { propiedadId: prop.id } }); await db.propiedad.deleteMany({ where: { id: prop.id } }); }
      if (cli) await db.persona.deleteMany({ where: { id: cli.id } });
      if (admin) await db.sesion.deleteMany({ where: { usuarioId: admin.id, creadoEn: { gte: inicio } } });
    } catch (e) { console.error('No se pudo deshacer todo:', e.message); process.exitCode = 1; }
    await db.$disconnect(); fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
