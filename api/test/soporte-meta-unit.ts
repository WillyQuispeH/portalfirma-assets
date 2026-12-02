// Soporte › Meta: crear corredoras, estado del WhatsApp conectado y envío de plantillas a revisión. Piezas falsas, sin red ni base:
//   TS_NODE_TRANSPILE_ONLY=1 node -r ts-node/register test/soporte-meta-unit.ts
import { SoporteMetaService } from '../src/soporte/soporte-meta';
import { PLANTILLAS, plantillaParaMeta } from '../src/canales/plantillas-catalogo';

const ok = (v: unknown, m: string) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };
const falla = async (f: () => Promise<unknown>, m: string, re: RegExp) => {
  try { await f(); } catch (e) { ok(re.test((e as Error).message), `${m} («${(e as Error).message}»)`); return; }
  throw new Error('FALLÓ (no lanzó): ' + m);
};
const COR = '11111111-1111-4111-8111-111111111111';
const API = 'https://api-asset.ejemplo.cl';

// ---- el catálogo es coherente: una variable por {{n}} y un ejemplo por variable
for (const p of PLANTILLAS) {
  const n = new Set([...p.cuerpo.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
  ok(n.size === p.variables.length && p.ejemplos.length === p.variables.length && [...n].every((i) => i >= 1 && i <= p.variables.length), `catálogo ${p.nombre}: ${p.variables.length} variables, ${p.ejemplos.length} ejemplos`);
  ok(!/^\{\{|\}\}[.!?\s]*$/.test(p.cuerpo.trim()), `catálogo ${p.nombre}: no empieza ni termina con una variable (Meta lo rechaza)`);
}
const lead = plantillaParaMeta(PLANTILLAS.find((p) => p.nombre === 'nuevo_lead_asignado')!, API + '/');
const boton: any = (lead.componentes[1] as any).buttons[0];
ok(boton.type === 'URL' && boton.url === `${API}/whatsapp/lead/{{1}}` && boton.example[0].startsWith(`${API}/whatsapp/lead/`), 'nuevo_lead_asignado: el botón apunta a <API>/whatsapp/lead/{{1}} con ejemplo');
ok((plantillaParaMeta(PLANTILLAS[1], API).componentes[0] as any).example.body_text[0].length === PLANTILLAS[1].variables.length, 'el cuerpo lleva sus ejemplos');

// ---- piezas falsas
const creadas: any[] = [];
const usuarios = new Map<string, any>();
const tx: any = {
  corredora: { create: async ({ data }: any) => { creadas.push(data); return { id: COR, nombre: data.nombre, rut: data.rut, mensajeria: data.mensajeria }; } },
  usuario: { create: async ({ data }: any) => { usuarios.set(data.email, data); return data; } },
};
const db: any = {
  usuario: { findUnique: async ({ where }: any) => usuarios.get(where.email) ?? null },
  corredora: { findUnique: async () => ({ nombre: 'Sur', mensajeria: 'CANALES' }) },
  $transaction: async (f: any) => f(tx),
};
let conexiones: any = [];
let plantillasMeta: any = [];
const pedidos: { m: string; r: string; c: any }[] = [];
let olvidado = '';
const channels: any = {
  configurado: true,
  olvidarEstado: (id: string) => { olvidado = id; },
  olvidarPlantillas: () => undefined,
  interno: async (m: string, r: string, c?: any) => {
    pedidos.push({ m, r, c });
    if (r.startsWith('conexiones?')) return { status: 200, json: conexiones };
    if (r.startsWith('whatsapp/plantillas?')) return { status: 200, json: plantillasMeta };
    if (r.startsWith('whatsapp/plantillas/') && m === 'DELETE') return { status: 200, json: { ok: true } };
    if (r === 'whatsapp/plantillas' && m === 'POST') return c.nombre === 'asset_primer_contacto' ? { status: 422, json: { message: 'Meta no aceptó el envío: texto repetido' } } : { status: 201, json: { estado: 'PENDING' } };
    if (r === 'conexiones/iniciar') return { status: 201, json: { url: 'https://www.facebook.com/login?x=1', expiraEn: '2026-11-28T00:00:00Z' } };
    if (r === 'whatsapp/principal') return { status: 200, json: { ok: true } };
    return { status: 404, json: null };
  },
};
const s = new SoporteMetaService(db, channels, { get: () => API } as any);

(async () => {
  // ---- crear corredora
  const r = await s.crear('soporte@x.cl', { nombre: 'Inmobiliaria Sur', rut: '76.543.210-3', mensajeria: 'CANALES', admin: { nombre: 'Luis', email: 'luis@sur.cl' } } as any);
  ok(r.rut === '76.543.210-3' && creadas[0].mensajeria === 'CANALES', 'crear: guarda el RUT con formato y la mensajería elegida');
  const r2 = await s.crear('soporte@x.cl', { nombre: 'Inmobiliaria Sur', mensajeria: 'CANALES', admin: { nombre: 'Ana', email: 'ANA@Sur.CL' } } as any);
  ok(r2.admin.email === 'ana@sur.cl' && r2.admin.claveTemporal.length === 12 && r2.mensajeria === 'CANALES', 'crear: correo en minúsculas y clave temporal de 12 caracteres');
  ok(usuarios.get('ana@sur.cl').rol === 'ADMIN' && usuarios.get('ana@sur.cl').debeCambiarClave === true && !!usuarios.get('ana@sur.cl').hashClave && usuarios.get('ana@sur.cl').hashClave !== r2.admin.claveTemporal, 'crear: el administrador debe cambiar la clave y se guarda cifrada');
  await falla(() => s.crear('s', { nombre: 'Otra', mensajeria: 'CANALES', admin: { nombre: 'Ana', email: 'ana@sur.cl' } } as any), 'crear: un correo ya usado se rechaza', /Ya existe un usuario/);
  await falla(() => s.crear('s', { nombre: 'Otra', rut: '12345678-0', mensajeria: 'CANALES', admin: { nombre: 'B', email: 'b@x.cl' } } as any), 'crear: un RUT inválido se rechaza', /RUT/);

  // ---- estado sin conexión: todo «sin enviar»
  let e = await s.estado(COR);
  ok(!e.conectado && !e.waba && e.plantillas.length === PLANTILLAS.length && e.plantillas.every((p) => p.estado === 'SIN_ENVIAR'), 'estado sin WhatsApp conectado: plantillas sin enviar');
  await falla(() => s.enviarPlantillas('s', COR), 'no se envían plantillas sin WhatsApp conectado', /conectar el WhatsApp/);

  // ---- con WhatsApp conectado y una plantilla ya en Meta
  conexiones = [{ tipo: 'WHATSAPP', estado: 'ACTIVA', activos: [{ tipo: 'WABA', externoId: 'W1', nombre: 'Sur' }, { tipo: 'NUMERO', externoId: 'N1', nombre: 'Sur', datos: { numero: '+56 9 4497 5958', principal: true, calidad: 'GREEN' } }, { tipo: 'NUMERO', externoId: 'N2', nombre: 'Otro', datos: { numero: '+56 2 2222 3333', principal: false } }] }];
  plantillasMeta = [{ nombre: 'asset_confirmar_visita', estado: 'APPROVED' }, { nombre: 'asset_solicitar_documentos', estado: 'REJECTED', motivoRechazo: 'INVALID_FORMAT' }, { nombre: 'promo_propia', estado: 'APPROVED' }];
  e = await s.estado(COR);
  ok(e.conectado && e.waba?.id === 'W1' && e.numeros.length === 2 && e.numeros.find((n) => n.principal)?.id === 'N1', 'estado: cuenta, números y cuál es el principal');
  ok(e.plantillas.find((p) => p.nombre === 'asset_confirmar_visita')?.estado === 'APPROVED' && e.plantillas.find((p) => p.nombre === 'asset_solicitar_documentos')?.motivo === 'INVALID_FORMAT' && e.otras.length === 1 && e.otras[0].nombre === 'promo_propia', 'estado: aprobada, rechazada con motivo y las que no son de Asset aparte');

  // ---- enviar a revisión: solo las que faltan
  pedidos.length = 0;
  const env = await s.enviarPlantillas('s', COR);
  const enviadas = pedidos.filter((p) => p.r === 'whatsapp/plantillas' && p.m === 'POST').map((p) => p.c.nombre);
  ok(!enviadas.includes('asset_confirmar_visita') && !enviadas.includes('asset_solicitar_documentos') && enviadas.length === PLANTILLAS.length - 2, 'solo envía las que faltan (no repite aprobadas ni rechazadas)');
  ok(pedidos.filter((p) => p.m === 'POST' && p.r === 'whatsapp/plantillas').every((p) => p.c.corredoraId === COR && p.c.idioma === 'es' && Array.isArray(p.c.componentes)), 'cada envío lleva la corredora, el idioma y los componentes');
  ok(env.resultados.find((x) => x.nombre === 'asset_primer_contacto')?.error?.includes('texto repetido') && env.resultados.find((x) => x.nombre === 'asset_documento_revision')?.ok === true && env.resultados.find((x) => x.nombre === 'asset_confirmar_visita')?.error?.includes('APPROVED'), 'informa por plantilla: enviada, rechazada por Meta con su motivo, o ya existente');

  // ---- enlace y número principal
  const l = await s.enlace('s', COR);
  ok(l.url.startsWith('https://') && pedidos.at(-1)?.c.tipo === 'WHATSAPP' && pedidos.at(-1)?.c.corredoraId === COR && pedidos.at(-1)?.c.usuarioId === undefined, 'enlace de conexión de WhatsApp de esa corredora (sin atar a un usuario de soporte)');
  await s.elegirNumero('s', COR, 'N2');
  ok(pedidos.at(-1)?.r === 'whatsapp/principal' && pedidos.at(-1)?.c.numeroId === 'N2' && olvidado === COR, 'elegir número: avisa a channels y refresca el estado en caché');
  // ---- gestión: versiones, reenviar, borrar y plantillas propias
  plantillasMeta = [
    { nombre: 'asset_confirmar_visita', estado: 'REJECTED', motivoRechazo: 'INVALID_FORMAT', componentes: [{ type: 'BODY', text: 'Hola {{1}}' }] },
    { nombre: 'asset_confirmar_visita_v2', estado: 'APPROVED', componentes: [{ type: 'BODY', text: 'Hola {{1}} v2' }, { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Sí' }] }] },
    { nombre: 'asset_documento_revision', estado: 'REJECTED', motivoRechazo: 'TAG_CONTENT_MISMATCH', componentes: [] },
    { nombre: 'asset_solicitar_documentos', estado: 'PENDING', componentes: [] },
    { nombre: 'promo_verano', estado: 'APPROVED', categoria: 'MARKETING', componentes: [{ type: 'BODY', text: 'Oferta {{1}} de verano' }] },
  ];
  const t = await s.plantillas(COR);
  ok(t.plantillas.find((p) => p.nombre === 'asset_confirmar_visita')?.estado === 'APPROVED' && t.plantillas.find((p) => p.nombre === 'asset_confirmar_visita')?.nombreMeta === 'asset_confirmar_visita_v2', 'el estado de una de Asset es el de su versión aprobada más nueva (v2)');
  ok(t.versiones['asset_confirmar_visita'].length === 2 && t.versiones['asset_confirmar_visita'][0].nombre === 'asset_confirmar_visita_v2' && t.versiones['asset_confirmar_visita'][0].cuerpo === 'Hola {{1}} v2' && t.versiones['asset_confirmar_visita'][0].botones[0] === 'Sí', 'versiones con su texto y botones, la más nueva primero');
  ok(t.propias.length === 1 && t.propias[0].nombre === 'promo_verano' && t.propias[0].cuerpo.includes('Oferta'), 'las propias de la corredora aparecen aparte, con su texto');
  ok(!t.otras.some((o) => o.nombre.startsWith('asset_')) && t.otras[0]?.nombre === 'promo_verano', 'las versiones de Asset no cuentan como «otras»');

  pedidos.length = 0;
  await falla(() => s.reenviar('s', COR, 'asset_confirmar_visita'), 'no se reenvía una que ya tiene versión aprobada', /aprobada|revisión/);
  const rr = await s.reenviar('s', COR, 'asset_documento_revision');
  const creada = pedidos.find((p) => p.m === 'POST' && p.r === 'whatsapp/plantillas');
  ok(rr.nombre === 'asset_documento_revision_v2' && creada?.c.nombre === 'asset_documento_revision_v2' && creada?.c.componentes[0].text.includes('Te envío'), 'reenviar una rechazada: nombre con versión nueva (_v2) y el texto del catálogo');
  await falla(() => s.reenviar('s', COR, 'asset_solicitar_documentos'), 'no se reenvía una que está en revisión', /revisión/);
  await falla(() => s.reenviar('s', COR, 'promo_verano'), 'no se reenvía una que no es de Asset', /no es una plantilla de Asset/);

  pedidos.length = 0;
  await s.borrar('s', COR, 'promo_verano');
  ok(pedidos[0].m === 'DELETE' && pedidos[0].r === `whatsapp/plantillas/promo_verano?corredoraId=${COR}`, 'borrar pide a channels borrar esa plantilla de esa corredora');

  pedidos.length = 0;
  const pr = await s.crearPropia('s', { corredoraId: COR, nombre: 'promo_otono', categoria: 'MARKETING', cuerpo: 'Hola {{1}}, aprovecha {{2}} esta semana en nuestras propiedades.', ejemplos: ['Ana', '10% de descuento'], botones: ['Quiero info'] });
  const cp = pedidos.find((p) => p.r === 'whatsapp/plantillas' && p.m === 'POST')!;
  ok(pr.estado === 'PENDING' && cp.c.categoria === 'MARKETING' && cp.c.idioma === 'es' && cp.c.componentes[0].example.body_text[0].length === 2 && cp.c.componentes[1].buttons[0].type === 'QUICK_REPLY', 'crear propia: cuerpo con ejemplos y botón de respuesta rápida');
  const mal = (o: any, re: RegExp, m: string) => falla(() => s.crearPropia('s', { corredoraId: COR, nombre: 'promo_x', categoria: 'UTILITY', cuerpo: 'Hola {{1}}, tu cita es mañana en la oficina.', ejemplos: ['Ana'], botones: [], ...o }), m, re);
  await mal({ nombre: 'Promo Nueva' }, /minúsculas/, 'propia: nombre inválido');
  await mal({ nombre: 'asset_confirmar_visita_v9' }, /de Asset/, 'propia: no puede usar un nombre de Asset');
  await mal({ ejemplos: [] }, /ejemplo/, 'propia: falta el ejemplo de una variable');
  await mal({ cuerpo: '{{1}} te saluda desde la oficina de la corredora' }, /empezar/, 'propia: no empieza con variable');
  await mal({ cuerpo: 'Hola {{1}}, tu cita es mañana con {{3}}.', ejemplos: ['a', 'b'] }, /seguidas/, 'propia: variables saltadas');
  await mal({ botones: ['a', 'b', 'c', 'd'] }, /3 botones/, 'propia: máximo 3 botones');
  console.log('\nsoporte-meta-unit: todo bien');
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
