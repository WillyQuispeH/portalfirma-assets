// Prueba de la PÁGINA de asset-notary (yarn dev en asset-notary, puerto 3030) con un navegador de verdad (Playwright del
// escritorio): la notaría abre el link, ve el PDF, baja el Word, sube su versión y aprueba. Usa la API de desarrollo, asset_dev,
// R2 de desarrollo y Adobe (documento ficticio). Crea una corredora de prueba y al final la borra con sus archivos.
// Uso: node test/notary-pagina-e2e.js [carpeta-capturas]
const fs = require('fs');
const path = require('path');
const argon2 = require('argon2');
const { PrismaClient } = require('@prisma/client');
const { S3Client, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { chromium } = require(path.join(__dirname, '..', '..', 'desktop', 'node_modules', 'playwright'));

const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].replace(/^"|"$/g, '')]));
process.env.DATABASE_URL = env.DATABASE_URL;
const API = 'http://localhost:3000/v1';
const CAP = process.argv[2] || null;
const ok = (c, m) => { if (!c) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };
const WORD = fs.readFileSync(path.join(__dirname, '..', '..', 'desktop', 'test', 'fixtures', 'contrato.docx'));

(async () => {
  const db = new PrismaClient();
  const SUF = Date.now().toString(36);
  let co, nav;
  try {
    co = await db.corredora.create({ data: { nombre: `Corredora Demo ${SUF}` } });
    const u = await db.usuario.create({ data: { corredoraId: co.id, email: `e2e-pagina-${SUF}@prueba.cl`, nombre: 'Corredor Demo', hashClave: await argon2.hash('Prueba-1234') } });
    const tok = (await (await fetch(API + '/auth/ingresar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, clave: 'Prueba-1234' }) })).json()).tokenAcceso;
    const r = await (await fetch(API + '/revisiones-notariales', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ documento: 'promesa', titulo: 'Promesa de compraventa PF-9501', notaria: { nombre: 'Notaría Prueba' }, archivo: WORD.toString('base64'), nombre: 'Promesa PF-9501.docx' }) })).json();
    ok(/^http:\/\/localhost:3030\//.test(r.link), 'el corredor crea la revisión');

    nav = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
    const pag = await (await nav.newContext({ acceptDownloads: true, viewport: { width: 1360, height: 900 } })).newPage();
    await pag.goto(r.link);
    await pag.getByRole('heading', { name: 'Promesa de compraventa PF-9501' }).waitFor();
    ok(await pag.getByText(co.nombre).first().isVisible(), 'la página muestra el documento y la corredora');
    const pdf = await pag.request.get(`http://localhost:3030/api-asset/notary/${r.link.split('/').pop()}/versiones/1/ver`);
    ok(pdf.status() === 200 && pdf.headers()['content-type'] === 'application/pdf' && /inline/.test(pdf.headers()['content-disposition']) && !pdf.headers()['content-security-policy'], 'el visor recibe el PDF en línea por el mismo origen');
    ok((await pdf.body()).subarray(0, 5).toString() === '%PDF-', 'es un PDF');
    await pag.waitForSelector('[data-visor-pdf] canvas', { timeout: 30000 });
    const m = await pag.evaluate(() => { const c = document.querySelector('[data-visor-pdf] canvas').getBoundingClientRect(); const v = document.querySelector('[data-visor-pdf]').getBoundingClientRect(); return { iframe: !!document.querySelector('iframe'), scroll: document.scrollingElement.scrollHeight - innerHeight, dentro: c.top >= v.top - 1 && c.bottom <= v.bottom + 1 && c.left >= v.left - 1 && c.right <= v.right + 1 }; });
    ok(!m.iframe && m.dentro, 'el visor (pdf.js, sin iframe) muestra la hoja entera');
    ok(m.scroll <= 0, 'la pantalla no tiene scroll');
    await pag.waitForTimeout(500);
    if (CAP) await pag.screenshot({ path: path.join(CAP, '1-abre.png') });

    const [baja] = await Promise.all([pag.waitForEvent('download'), pag.getByRole('button', { name: 'Word', exact: true }).click()]);
    ok(/\(v1\)\.docx$/.test(baja.suggestedFilename()), 'baja el Word de la versión 1');

    await pag.getByRole('button', { name: 'Subir mi versión' }).click();
    const tmp = path.join(require('os').tmpdir(), `Promesa corregida ${SUF}.docx`);
    fs.writeFileSync(tmp, WORD);
    await pag.locator('input[type=file]').setInputFiles(tmp);
    await pag.getByLabel('Tu nombre').fill('Juan Notario');
    await pag.getByLabel(/Comentario para el corredor/).fill('Corregimos la cláusula cuarta.');
    if (CAP) await pag.screenshot({ path: path.join(CAP, '2-subir.png') });
    await pag.getByRole('button', { name: 'Subir', exact: true }).click();
    await pag.getByText('Tu versión quedó subida').waitFor({ timeout: 90_000 });
    fs.unlinkSync(tmp);
    ok(await pag.getByText('Versión 2', { exact: true }).first().isVisible(), 'sube su versión y la página la muestra');

    await pag.getByRole('button', { name: 'Aprobar', exact: true }).click();
    await pag.getByRole('heading', { name: /Aprobar la versión 2/ }).waitFor();
    await pag.getByRole('button', { name: 'Aprobar', exact: true }).click();
    await pag.getByText('Aprobaste el documento').waitFor();
    ok((await db.revisionNotarial.findFirst({ where: { corredoraId: co.id } })).aprobadaNotaria === 2, 'aprueba la versión 2');
    await pag.waitForTimeout(1500);
    if (CAP) await pag.screenshot({ path: path.join(CAP, '3-aprobada.png') });

    await fetch(`${API}/revisiones-notariales/${r.revision.id}/final`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: '{}' });
    await pag.reload();
    await pag.getByText(/La versión 2 es la final/).waitFor();
    ok((await pag.getByRole('button', { name: 'Subir mi versión' }).count()) === 0, 'cerrada: ya no se puede subir');

    await fetch(`${API}/revisiones-notariales/${r.revision.id}/anular`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: '{}' });
    await pag.reload();
    await pag.getByText('Este link ya no sirve').waitFor();
    ok(true, 'anulada: el link dice que ya no sirve');
    await pag.goto('http://localhost:3030/no-es-un-token');
    await pag.getByText('Link no válido').waitFor();
    ok(true, 'un link inventado: no válido');
    console.log('OK página asset-notary');
  } finally {
    if (nav) await nav.close();
    if (co) {
      const w = { where: { corredoraId: co.id } };
      const claves = (await db.revisionVersion.findMany({ where: { revision: { corredoraId: co.id } } })).flatMap((v) => [v.pdfClave, v.docxClave]).filter(Boolean);
      const s3 = new S3Client({ region: 'auto', endpoint: env.R2_ENDPOINT, credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY } });
      for (const k of claves) await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: k })).catch((e) => console.log('R2: ' + e.message));
      const usuarios = (await db.usuario.findMany({ ...w, select: { id: true } })).map((x) => x.id);
      for (const m of ['revisionNotarial', 'aviso', 'actividad']) await db[m].deleteMany(w).catch((e) => console.log('limpieza ' + m + ': ' + e.message));
      await db.sesion.deleteMany({ where: { usuarioId: { in: usuarios } } }).catch(() => null);
      await db.usuario.deleteMany(w).catch(() => null);
      await db.corredora.delete({ where: { id: co.id } }).catch((e) => console.log('limpieza corredora: ' + e.message));
    }
    await db.$disconnect();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
