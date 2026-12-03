// Publicación automática (src/conexiones/publicacion-auto.ts) + aprobación del administrador: si la propiedad la editó un
// corredor, en Portal Inmobiliario no se publica, se pide aprobación; si la editó un administrador (o vino de Convecta), se
// publica directo. TOCTOC no pasa por aprobación. Sin red ni base. Requiere compilar antes (yarn build).
const { PublicacionAutoService } = require('../dist/conexiones/publicacion-auto');
const ok = (v, m) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };

const pedidos = []; const llamadas = [];
const db = { propiedad: { findFirst: async () => ({ portales: {} }), update: async () => null } };
const s = new PublicacionAutoService(db, {}, {}, { registrar: async () => null }, { pedir: async (...a) => { pedidos.push(a); return { por: 'Ana' }; } });
s.armar = async () => ({ errores: [], cuerpo: { referencia: 'PF-1-V' } });
s.kv = async (_c, metodo, ruta) => {
  llamadas.push(`${metodo} ${ruta}`);
  if (ruta === '/v1/propiedades/validar') return { status: 200, cuerpo: { destinos: { portal_inmobiliario: { valido: true }, toctoc: { valido: true } } } };
  return { status: 201, cuerpo: { destinos: { portal_inmobiliario: { publicado: true, id: 'MLC1' }, toctoc: { publicado: true } } } };
};
const informe = () => ({ portales: { pi: { publicados: 0, fallidos: 0 }, toctoc: { publicados: 0, fallidos: 0 } }, publicados: [], pendientes: [] });

(async () => {
  const p = { id: 'p1', codigo: 'PF-1', portales: {} };
  let inf = informe();
  await s.publicarKonver('c1', p, 'venta', 'portal_inmobiliario', {}, null, inf, 'cor');
  ok(!llamadas.includes('POST /v1/propiedades'), 'editada por un corredor: no se publica en Portal Inmobiliario');
  ok(pedidos.length === 1 && pedidos[0][1] === 'cor' && pedidos[0][2] === 'publicar' && pedidos[0][4] === true, 'se pide aprobación (y el servidor marca la propiedad)');
  ok(inf.pendientes[0]?.faltan[0] === 'espera la aprobación del administrador', 'queda en el informe como pendiente');

  llamadas.length = 0; inf = informe();
  await s.publicarKonver('c1', { ...p, portales: { pi: { venta: { pendientes: { publicar: {} } } } } }, 'venta', 'portal_inmobiliario', {}, null, inf, 'cor');
  ok(!llamadas.length && pedidos.length === 1, 'si ya está pendiente no se vuelve a pedir');

  llamadas.length = 0; inf = informe();
  await s.publicarKonver('c1', { ...p }, 'venta', 'toctoc', {}, null, inf, 'cor');
  ok(llamadas.includes('POST /v1/propiedades') && inf.portales.toctoc.publicados === 1, 'TOCTOC se publica directo');

  llamadas.length = 0; inf = informe();
  await s.publicarKonver('c1', { ...p }, 'venta', 'portal_inmobiliario', {}, null, inf, undefined);
  ok(llamadas.includes('POST /v1/propiedades') && inf.portales.pi.publicados === 1 && pedidos.length === 1, 'editada por el administrador: se publica directo');

  // la cola: la última edición manda
  const vueltas = [];
  s.vuelta = async (_c, ids, _m, _p, corredores) => { vueltas.push([ids, new Map(corredores)]); };
  s.estado = async () => ({ activo: true });
  s.enCurso.set('c2', Promise.resolve());   // simula una vuelta en curso: lo que llega se junta
  s.encolar('c2', { ids: ['a'], motivo: 'x', corredores: { a: 'cor' } });
  s.encolar('c2', { ids: ['b'], motivo: 'x', corredores: { b: 'cor' } });
  s.encolar('c2', { ids: ['a'], motivo: 'x' });
  s.enCurso.delete('c2');
  await s.correr('c2');
  const [, cs] = vueltas[0];
  ok(!cs.has('a') && cs.get('b') === 'cor', 'si un administrador la edita después, ya no espera aprobación');
  console.log('OK');
})().catch((e) => { console.error(e.message); process.exit(1); });
