// Orden de un WhatsApp que llega por Meta propio (asset-channels): código de vinculación → ejecutivo → asistentes → lead.
// Piezas falsas, sin red ni base. Se corre con:
//   TS_NODE_TRANSPILE_ONLY=1 node -r ts-node/register test/entrante-canales-unit.ts
import { LectorService } from '../src/whatsapp/lector';
import { ProcesarCanalesService } from '../src/canales/procesar';

const ok = (v: unknown, m: string) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };
const COR = '11111111-1111-4111-8111-111111111111';

type Reg = string[];
function armar(o: { codigo?: boolean; vinc?: unknown; cli?: unknown; lead?: unknown; pvManeja?: boolean } = {}) {
  const reg: Reg = [];
  const convs = new Map<string, any>();
  const db: any = {
    $executeRaw: async () => 1,
    waConversacion: {
      findUnique: async ({ where }: any) => convs.get(where.corredoraId_convId.convId) ?? null,
      upsert: async ({ where, create, update }: any) => { const k = where.corredoraId_convId.convId; convs.set(k, { ...(convs.get(k) ?? create), ...update }); },
    },
    waVinculo: { count: async () => (o.codigo ? 1 : 0), findFirst: async () => null },
    waAjustes: { update: async () => { reg.push('rapido'); } },
  };
  const cliente = { id: 'cliente-canales' };
  const wa: any = { cliente: async () => cliente };
  const ejecutivo: any = {
    porTelefono: async () => o.vinc ?? null,
    porCodigo: async (_c: string, texto: string) => (o.codigo && /ASSET 1234/.test(texto) ? { id: 'vinculo-1' } : null),
    vincularCelular: async (w: any, v: any, cv: any) => { reg.push(`vincular:${v.id}:${cv.contactId}:${w === cliente}`); },
    recibir: async (_w: any, _v: any, _cv: any, ms: any[]) => { reg.push(`ejecutivo:${ms.map((m) => m.texto).join('|')}`); },
    avisarResponsables: async () => undefined,
  };
  const clientes: any = {
    quien: async () => o.cli ?? null,
    leadNuevo: async () => { reg.push('leadNuevo'); return o.lead ?? null; },
    manejar: async () => { reg.push('tomas'); },
    soloAnotar: async () => { reg.push('anotar'); },
  };
  const postventa: any = {
    cargar: async () => null, enCurso: () => false, manejar: async () => { reg.push('postventa'); return !!o.pvManeja; },
  };
  const interceptor = { interceptar: async (_w: any, _c: string, _cv: any, ms: any[]) => ms };
  const puente: any = {
    saliente: async (_w: any, _v: any, _cv: any, ms: any[]) => { reg.push('puente.saliente'); return ms; },
    entrante: async (_w: any, _c: string, _cv: any, _cli: any, ms: any[], anotar: () => Promise<unknown>) => { reg.push('puente.entrante'); await anotar(); },
  };
  const asistentes: any = { cargar: async () => ({ atencion: { activo: true }, leads: { activo: true } }) };
  const config: any = { get: () => 4 };
  const lector = new LectorService(db, wa, ejecutivo, clientes, postventa, {} as any, {} as any, interceptor as any, interceptor as any, interceptor as any, interceptor as any, puente, asistentes, config);
  return { lector, reg, convs };
}

const cv = (tel: string) => ({ id: `wa:${tel}`, contactId: '+' + tel, telefono: '+' + tel, nombre: 'Ana', email: '', usuario: '', tipo: 'TYPE_WHATSAPP', marca: null, asignado: null });
const msg = (id: string, texto: string) => ({ id, direccion: 'entrante' as const, texto, adjuntos: [], fecha: new Date().toISOString(), usuarioId: null, origen: 'channels', tipo: 'TYPE_WHATSAPP', asunto: '', altId: id, de: '56987654321', para: '56944975958' });

(async () => {
  // 1. el código de vinculación: liga el celular y nada más (no llega a Leads ni a asistentes)
  let t = armar({ codigo: true });
  await t.lector.entrante(COR, cv('56987654321'), msg('m1', 'ASSET 1234'));
  ok(t.reg.join(',') === 'vincular:vinculo-1:+56987654321:true,rapido', 'el código «ASSET 1234» vincula el celular (con el cliente de Meta) y termina ahí');

  // 2. el celular de un ejecutivo: sale por el puente y entra a la cola de su Agente
  t = armar({ vinc: { id: 'v' } });
  await t.lector.entrante(COR, cv('56987654321'), msg('m2', 'Para Juan: hola'));
  ok(t.reg.join(',') === 'puente.saliente,ejecutivo:Para Juan: hola,rapido', 'el celular de un ejecutivo va al puente y al Agente');

  // 3. una persona del CRM: la atiende Tomás
  t = armar({ cli: { quien: 'tomas', nombre: 'Pedro' } });
  await t.lector.entrante(COR, cv('56987654321'), msg('m3', 'hola'));
  ok(t.reg.includes('tomas') && !t.reg.includes('leadNuevo'), 'una persona del CRM la atiende Tomás');

  // 4. un lead de Sofía: se anota y se reenvía al corredor
  t = armar({ cli: { quien: 'sofia', nombre: 'Lead' } });
  await t.lector.entrante(COR, cv('56987654321'), msg('m4', 'me interesa'));
  ok(t.reg.includes('puente.entrante') && t.reg.includes('anotar'), 'un lead conocido se anota y se reenvía a su corredor');

  // 5. un número desconocido: se crea su lead nuevo y se anota
  t = armar({ lead: { quien: 'sofia', nombre: 'Nuevo', corredorId: null } });
  await t.lector.entrante(COR, cv('56987654321'), msg('m5', 'hola, busco depto'));
  ok(t.reg.join(',') === 'leadNuevo,rapido,puente.entrante,anotar', 'un número que nadie conoce: se crea su lead nuevo y se reenvía a su corredor');

  // 6. el mismo mensaje dos veces: se ignora
  t = armar({ cli: { quien: 'tomas', nombre: 'Pedro' } });
  await t.lector.entrante(COR, cv('56987654321'), msg('m6', 'hola'));
  const antes = t.reg.length;
  await t.lector.entrante(COR, cv('56987654321'), msg('m6', 'hola'));
  ok(t.reg.length === antes, 'el mismo mensaje repetido no se reparte otra vez');

  // 7. desde procesar(): un evento de WhatsApp va al reparto del lector; un eco y Messenger siguen a Leads; una corredora en wechatia se ignora
  const llamadas: string[] = [];
  const bdEv = (mens: string) => ({
    eventoCanal: { update: async ({ data }: any) => { llamadas.push('evento:' + (data.error ?? 'ok')); } },
    corredora: { findUnique: async () => ({ mensajeria: mens }) },
  });
  const lectorFalso: any = { entrante: async (c: string, cvx: any, m: any) => { llamadas.push(`entrante:${c}:${cvx.contactId}:${m.altId}:${m.adjuntos.length}`); } };
  const http: any = { media: async () => ({ datos: Buffer.from('x'), tipo: 'audio/ogg' }) };
  const r2: any = { subir: async (clave: string) => { llamadas.push('r2:' + clave); }, urlDescarga: async (clave: string) => `https://r2/${clave}?firma=1` };
  const leadsFalsos: any = { crear: async () => { llamadas.push('lead.crear'); return { convIds: [] }; }, anotar: async () => undefined, datos: () => ({}), cambiar: async () => null };
  const dbLeads: any = { lead: { findFirst: async () => null } };
  const p = new ProcesarCanalesService(dbLeads, leadsFalsos, lectorFalso, http, r2);
  const ev = (tipo: string, datos: any) => ({ id: 'e1', corredoraId: COR, tipo, datos, creadoEn: new Date(), recibidoEn: new Date(), procesadoEn: null, error: null, intentos: 0 }) as any;

  await p.procesar(ev('mensaje.recibido', { canal: 'whatsapp', id: 'wamid.A', de: '56987654321', nombre: 'Ana', texto: 'hola', fecha: new Date().toISOString() }), bdEv('CANALES') as any);
  ok(llamadas.includes(`entrante:${COR}:+56987654321:wamid.A:0`) && llamadas.at(-1) === 'evento:ok', 'un WhatsApp de una corredora en Meta propio va al reparto del lector');

  llamadas.length = 0;
  await p.procesar(ev('mensaje.recibido', { canal: 'whatsapp', id: 'wamid.B', de: '56987654321', texto: '', adjunto: { tipo: 'audio', mediaId: '555', mime: 'audio/ogg; codecs=opus' }, fecha: new Date().toISOString() }), bdEv('CANALES') as any);
  ok(llamadas.some((x) => x.startsWith(`r2:c/${COR}/wa/555.ogg`)) && llamadas.some((x) => x.endsWith(':wamid.B:1')), 'una nota de voz se baja de Meta, queda en R2 con extensión .ogg y llega como enlace');

  llamadas.length = 0;
  await p.procesar(ev('mensaje.recibido', { canal: 'whatsapp', id: 'wamid.C', de: '56987654321', texto: 'hola' }), bdEv('WECHATIA') as any);
  ok(llamadas.length === 1 && llamadas[0].startsWith('evento:Ignorado'), 'una corredora que sigue en wechatia: el evento se ignora (no toca el lector)');

  llamadas.length = 0;
  await p.procesar(ev('mensaje.eco', { canal: 'whatsapp', id: 'wamid.D', para: '56987654321', texto: 'respondí yo' }), bdEv('CANALES') as any);
  ok(!llamadas.some((x) => x.startsWith('entrante')), 'lo que responde la corredora desde su celular (eco) no se reparte a asistentes');
  console.log('\nentrante-canales-unit: todo bien');
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
