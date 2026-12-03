// Consumo de IA para soporte (/v1/soporte/ia): la transcripción de audios (uso «transcripcion:<origen>», AssemblyAI u OpenAI)
// va aparte, en segundos y costo estimado, y NO se suma a los tokens de la IA de texto. Contra la API corriendo (yarn dev) y
// asset_dev. El administrador de .env (SEMBRAR_ADMIN_*) debe estar en PLATAFORMA_REVISORES. Crea una corredora de prueba y la borra.
//   node test/soporte-ia-transcripcion-e2e.js [http://localhost:3000]
const fs = require('fs');
const path = require('path');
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
const SUF = Date.now().toString(36);
const cerca = (a, b) => Math.abs(a - b) < 0.0002;

(async () => {
  const db = new PrismaClient();
  let co = null;
  try {
    co = await db.corredora.create({ data: { nombre: `E2E IA audio ${SUF}` } });
    await db.iaConsumo.createMany({
      data: [
        { corredoraId: co.id, uso: 'sugerencias', modelo: 'claude-haiku-5-5', clave: 'sk-ant-…aaaa', entrada: 1000, salida: 200 },
        { corredoraId: co.id, uso: 'transcripcion:whatsapp-cliente', modelo: 'assemblyai-stt-3-7 (segundos)', clave: '9647041…88d7', entrada: 120 },
        { corredoraId: co.id, uso: 'transcripcion:whatsapp-cliente', modelo: 'assemblyai-stt-3-7 (segundos)', clave: '9647041…88d7', entrada: 60 },
        { corredoraId: co.id, uso: 'transcripcion:app', modelo: 'gpt-4o-transcribe', clave: 'sk-proj…bbbb', entrada: 500, salida: 100 },
      ],
    });
    const tok = (await req('POST', '/auth/ingresar', { email: env.SEMBRAR_ADMIN_EMAIL, clave: env.SEMBRAR_ADMIN_CLAVE })).j?.tokenAcceso;
    ok(!!tok, 'ingresa el revisor de la plataforma');

    const g = (await req('GET', '/soporte/ia/consumo?dias=1', null, tok)).j;
    const c = g.corredoras.find((x) => x.corredoraId === co.id);
    ok(c && c.llamadas === 1 && c.tokens === 1200, 'general: los tokens de la corredora son solo de la IA de texto (1 llamada, 1.200 tokens)');
    const tc = g.transcripcion.corredoras.find((x) => x.corredoraId === co.id);
    const costo = 180 * 0.26 / 3600 + 500 * 6e-6 + 100 * 10e-6;
    ok(tc && tc.llamadas === 3 && tc.segundos === 180 && tc.tokens === 600, 'general: transcripción aparte (3 peticiones, 180 s, 600 tokens de OpenAI)');
    ok(cerca(tc.costoUsd, costo), `general: costo estimado ${tc.costoUsd} ≈ ${costo.toFixed(4)}`);
    ok(g.transcripcion.ultimas.some((x) => x.corredora === co.nombre && x.modelo === 'assemblyai-stt-3-7' && x.segundos === 120 && x.uso === 'whatsapp-cliente'), 'general: la petición a AssemblyAI aparece en la lista, sin «(segundos)» ni «transcripcion:»');

    const d = (await req('GET', `/soporte/ia/consumo/${co.id}?dias=1`, null, tok)).j;
    ok(!d.usos.some((u) => u.uso.startsWith('transcripcion:')) && !d.modelos.some((m) => /assemblyai|transcribe/.test(m.modelo)), 'corredora: usos y modelos de texto no traen la transcripción');
    ok(d.transcripcion.total.llamadas === 3 && d.transcripcion.total.segundos === 180, 'corredora: totales de transcripción');
    const asm = d.transcripcion.modelos.find((m) => m.modelo === 'assemblyai-stt-3-7');
    ok(asm && asm.llamadas === 2 && asm.segundos === 180 && cerca(asm.costoUsd, 180 * 0.26 / 3600) && asm.clave === '9647041…88d7', 'corredora: AssemblyAI por modelo y clave (2 peticiones, 3 min)');
    const usos = Object.fromEntries(d.transcripcion.usos.map((u) => [u.uso, u.llamadas]));
    ok(usos['whatsapp-cliente'] === 2 && usos.app === 1, 'corredora: por origen (whatsapp-cliente 2, app 1)');
    ok(d.transcripcion.ultimas.length === 3 && d.transcripcion.corredoras.length === 0, 'corredora: las 3 peticiones, sin tabla por corredora');
    console.log('soporte-ia-transcripcion: OK');
  } finally {
    if (co) await db.corredora.delete({ where: { id: co.id } }).catch((e) => console.warn('no se borró la corredora de prueba:', e.message));
    await db.$disconnect();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
