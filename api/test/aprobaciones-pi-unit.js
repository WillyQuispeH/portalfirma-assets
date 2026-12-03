// Aprobación del administrador en Portal Inmobiliario (src/conexiones/aprobaciones-pi.ts): qué llamadas de KONVER son acciones
// en Portal Inmobiliario, que la de un corredor quede pendiente (y avise a los administradores), que el administrador la
// resuelva (y avise al corredor) y que solo él pueda. Sin red ni base (base falsa). Requiere compilar antes (yarn build).
const { AprobacionesPiService, accionPI } = require('../dist/conexiones/aprobaciones-pi');
const ok = (v, m) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };

const registros = new Map(); const avisos = [];
const clave = (w) => `${w.corredoraId}|${w.coleccion}|${w.id}`;
const db = {
  propiedad: { findFirst: async ({ where }) => (where.id === 'p1' && where.corredoraId === 'c1' ? { id: 'p1', codigo: 'PF-7001', titulo: 'Depto' } : null) },
  usuario: {
    findUnique: async ({ where }) => ({ nombre: where.id === 'cor' ? 'Ana Corredora' : 'Admin' }),
    findMany: async () => [{ id: 'adm' }, { id: 'adm2' }],
  },
  registro: {
    upsert: async ({ where, create, update }) => { const k = clave(where.corredoraId_coleccion_id); registros.set(k, { ...(registros.get(k) || create), ...(registros.has(k) ? { datos: update.datos } : {}) }); },
    findUnique: async ({ where }) => registros.get(clave(where.corredoraId_coleccion_id)) ?? null,
    update: async ({ where, data }) => { const k = clave(where.corredoraId_coleccion_id); registros.set(k, { ...registros.get(k), ...data }); },
    findMany: async () => [...registros.values()].filter((r) => !r.eliminadoEn),
  },
};
const whatsapps = [];
const s = new AprobacionesPiService(db, { crear: async (a) => avisos.push(...(Array.isArray(a) ? a : [a])) }, { avisar: async (x) => { whatsapps.push(x); return 'texto'; } });
const cor = { sub: 'cor', corredoraId: 'c1', rol: 'CORREDOR' };
const adm = { sub: 'adm', corredoraId: 'c1', rol: 'ADMIN' };

(async () => {
  ok(accionPI('POST', '/v1/propiedades', { destinos: ['portal_inmobiliario'] }) === 'publicar' && accionPI('POST', '/v1/propiedades', { destinos: ['toctoc'] }) === null, 'publicar en Portal Inmobiliario sí; en TOCTOC no');
  ok(accionPI('PATCH', '/v1/portal-inmobiliario/propiedades/MLC1', {}) === 'actualizar' && accionPI('POST', '/v1/portal-inmobiliario/propiedades/MLC1/pausar') === 'pausar' && accionPI('POST', '/v1/portal-inmobiliario/propiedades/MLC1/finalizar') === 'finalizar', 'actualizar, pausar y finalizar un aviso');
  ok(accionPI('POST', '/v1/propiedades/validar', { destinos: ['portal_inmobiliario'] }) === null && accionPI('GET', '/v1/portal-inmobiliario/propiedades?estado=active') === null && accionPI('POST', '/v1/portal-inmobiliario/preguntas/1/responder') === null, 'validar, listar y responder preguntas no piden aprobación');

  const sin = await s.solicitar(cor, 'publicar', undefined).then(() => null, (e) => e.message);
  ok(/actualiza Asset/.test(sin), 'sin la propiedad (app antigua) no se publica: pide actualizar Asset');
  const r = await s.solicitar(cor, 'publicar', { propiedadId: 'p1', op: 'venta' });
  ok(r.status === 202 && r.cuerpo.pendiente && r.cuerpo.por === 'Ana Corredora', 'la acción del corredor queda pendiente (202)');
  ok(avisos.length === 2 && avisos.every((a) => a.tipo === 'pi_aprobacion' && /Ana Corredora pide publicar PF-7001/.test(a.texto)) && avisos.map((a) => a.usuarioId).join() === 'adm,adm2', 'se avisa a cada administrador');
  ok(whatsapps.length === 2 && whatsapps.every((w) => w.solicitud === 'Ana Corredora pide publicar PF-7001 (venta)'), 'y un WhatsApp a cada administrador');
  await s.solicitar(cor, 'publicar', { propiedadId: 'p1', op: 'venta' });
  ok((await s.listar(adm)).items.length === 1, 'pedirlo de nuevo no duplica la solicitud');
  ok((await s.listar(cor)).items.length === 1 && (await s.listar({ ...cor, sub: 'otro' })).items.length === 0, 'el corredor ve las suyas; otro corredor, no');

  const no = await s.resolver(cor, { propiedadId: 'p1', op: 'venta', accion: 'publicar', aprobada: true }).then(() => null, (e) => e.message);
  ok(/administrador/.test(no), 'solo el administrador resuelve');
  avisos.length = 0;
  await s.resolver(adm, { propiedadId: 'p1', op: 'venta', accion: 'publicar', aprobada: false });
  ok((await s.listar(adm)).items.length === 0, 'resuelta, ya no está pendiente');
  ok(avisos.length === 1 && avisos[0].usuarioId === 'cor' && /rechazó publicar PF-7001/.test(avisos[0].texto), 'al corredor le llega el rechazo');
  // publicación automática: el servidor marca la propiedad
  let marcada = null;
  db.propiedad.update = async ({ data }) => { marcada = data.portales; };
  await s.pedir('c1', 'cor', 'publicar', { propiedadId: 'p1', op: 'arriendo' }, true);
  ok(marcada?.pi?.arriendo?.pendientes?.publicar?.por === 'Ana Corredora', 'la publicación automática de un corredor marca la propiedad como pendiente');
  const { textoAvisoAprobacion, camposAvisoAprobacion } = require('../dist/whatsapp/aviso-aprobacion');
  ok(textoAvisoAprobacion('Pedro', 'Ana pide publicar PF-1 (venta)').startsWith('Hola Pedro, Ana pide publicar PF-1 (venta) en Portal Inmobiliario.') && textoAvisoAprobacion('', 'x').startsWith('Hola, x'), 'texto del WhatsApp');
  const c = camposAvisoAprobacion('Pedro Soto', 'Ana  pide\npublicar');
  ok(c.nombre === 'Pedro' && c.solicitud === 'Ana pide publicar', 'campos de la plantilla en una línea');
  console.log('OK');
})().catch((e) => { console.error(e.message); process.exit(1); });
