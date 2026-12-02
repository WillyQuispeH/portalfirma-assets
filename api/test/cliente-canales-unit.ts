// Cliente de envío por Meta propio (asset-channels) con una base y un channels falsos: sin red. Se corre con
//   TS_NODE_TRANSPILE_ONLY=1 node -r ts-node/register test/cliente-canales-unit.ts
import { ClienteCanales, digitosCelular, nombrePlantilla, tipoMedia } from '../src/canales/cliente-canales';
import { WechatiaError } from '../src/whatsapp/wechatia';

const ok = (v: unknown, m: string) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };
const falla = async (f: () => Promise<unknown>, codigo: string | undefined, m: string) => {
  try { await f(); } catch (e) { ok(e instanceof WechatiaError && e.codigo === codigo, m + ` (${(e as Error).message.slice(0, 50)})`); return; }
  throw new Error('FALLÓ (no lanzó): ' + m);
};

ok(digitosCelular('9 8765 4321') === '56987654321' && digitosCelular('+56 9 8765 4321') === '56987654321' && digitosCelular('123') === '', 'celular → dígitos con 56');
ok(nombrePlantilla('asset-confirmar-visita') === 'asset_confirmar_visita' && nombrePlantilla('Nuevo_Lead') === 'nuevo_lead', 'etiqueta → nombre de plantilla de Meta');
ok(tipoMedia('https://x/a.JPG?x=1') === 'image' && tipoMedia('https://x/a.pdf') === 'document' && tipoMedia('https://x/a.ogg') === 'audio', 'tipo de archivo por la dirección');

const COR = '11111111-1111-4111-8111-111111111111';
const llamadas: { m: string; r: string; c: any }[] = [];
let respuesta: { status: number; json: any } = { status: 200, json: { id: 'wamid.1' } };
const eventos: any[] = [];
const bd: any = {
  eventoCanal: {
    count: async ({ where }: any) => eventos.filter((e) => e.tipo === 'mensaje.recibido' && e.datos.de === where.AND[1].datos.equals && e.creadoEn > where.creadoEn.gt).length,
    findFirst: async ({ where }: any) => eventos.filter((e) => e.tipo === 'mensaje.estado' && e.datos.id === where.datos.equals).at(-1) ?? null,
  },
};
let listaCuenta: any = null;
const c = new ClienteCanales(COR, bd, async (m, r, cuerpo) => { llamadas.push({ m, r, c: cuerpo }); return respuesta; }, async () => listaCuenta, async () => undefined);

(async () => {
  ok(await c.contacto('9 8765 4321', 'Ana') === '+56987654321', 'contacto = el celular en E.164 (sin consultar wechatia)');
  await falla(() => c.api(), 'SIN_CLAVE', 'api() de wechatia está bloqueado');

  // texto fuera de las 24 h → FUERA_24H, sin enviar nada
  await falla(() => c.enviar({ telefono: '987654321', nombre: 'Ana', texto: 'hola' }), 'FUERA_24H', 'sin mensaje de la persona en 24 h no envía texto libre');
  ok(llamadas.length === 0, 'no llamó a channels');

  // con un mensaje reciente: envía por whatsapp/enviar
  eventos.push({ tipo: 'mensaje.recibido', creadoEn: new Date(), datos: { canal: 'whatsapp', de: '56987654321' } });
  const r = await c.enviar({ telefono: '987654321', nombre: 'Ana', texto: 'hola', revisiones: 1 });
  ok(llamadas.length === 1 && llamadas[0].r === 'whatsapp/enviar' && llamadas[0].c.para === '56987654321' && llamadas[0].c.texto === 'hola' && llamadas[0].c.corredoraId === COR, 'envía texto a whatsapp/enviar con la corredora');
  ok(r.messageId === 'wamid.1' && r.estado === 'enviado' && r.contactId === '+56987654321', 'devuelve messageId y estado');

  // Meta informa que falló
  eventos.push({ tipo: 'mensaje.estado', creadoEn: new Date(), datos: { id: 'wamid.1', estado: 'failed', errores: [{ codigo: 131026, mensaje: 'no tiene WhatsApp' }] } });
  await falla(() => c.enviar({ telefono: '987654321', nombre: 'Ana', texto: 'hola', revisiones: 1 }), 'NO_ENTREGADO', 'si Meta informa fallo, lanza NO_ENTREGADO');
  ok((await c.estadoMensaje('wamid.1'))?.estado === 'failed', 'estadoMensaje lee el último estado de los eventos');

  // plantilla del catálogo: las variables van por NOMBRE (lo que falta = «-») y el botón con enlace lleva su parte variable
  llamadas.length = 0;
  await c.enviarPlantilla({ telefono: '987654321', nombre: 'Ana', etiqueta: 'asset_confirmar_visita', campos: { nombre: 'Ana', remitente: 'Pedro, de Sur', propiedad: 'Av. Siempre Viva 1', fecha: 'sábado 15', hora: '10:00', sobra: 'x' } });
  let p = llamadas[0].c.plantilla;
  ok(p.nombre === 'asset_confirmar_visita' && p.idioma === 'es' && p.componentes[0].parameters.map((x: any) => x.text).join('|') === 'Ana|Pedro, de Sur|Av. Siempre Viva 1|sábado 15|10:00', 'plantilla de Asset: variables por nombre, en el orden de {{1}}…');
  llamadas.length = 0;
  await c.enviarPlantilla({ telefono: '987654321', nombre: 'Pedro', etiqueta: 'nuevo_lead_asignado', campos: { nombre: 'Pedro', lead_nombre: 'Ana', lead_celular: '+569', lead_correo: '', lead_busca: 'depto', propiedad: 'PF-1', lead_canal: 'Instagram', lead_enlace: 'abc123' } });
  p = llamadas[0].c.plantilla;
  ok(p.componentes[0].parameters.length === 7 && p.componentes[0].parameters[3].text === '-', 'nuevo_lead_asignado: 7 variables en el cuerpo (vacío = «-»)');
  ok(p.componentes[1].type === 'button' && p.componentes[1].sub_type === 'url' && p.componentes[1].parameters[0].text === 'abc123', 'nuevo_lead_asignado: el botón «Mensaje» lleva el enlace del lead');
  // una de Asset reenviada con versión nueva: se manda la aprobada más reciente
  llamadas.length = 0;
  listaCuenta = [{ nombre: 'asset_confirmar_visita', estado: 'REJECTED' }, { nombre: 'asset_confirmar_visita_v2', estado: 'APPROVED' }, { nombre: 'asset_confirmar_visita_v3', estado: 'PENDING' }];
  await c.enviarPlantilla({ telefono: '987654321', nombre: 'Ana', etiqueta: 'asset_confirmar_visita', campos: { nombre: 'Ana' } });
  ok(llamadas[0].c.plantilla.nombre === 'asset_confirmar_visita_v2', 'plantilla de Asset: se envía la versión aprobada (v2), no la rechazada ni la que está en revisión');
  listaCuenta = [{ nombre: 'asset_confirmar_visita', estado: 'REJECTED' }];
  llamadas.length = 0;
  await c.enviarPlantilla({ telefono: '987654321', nombre: 'Ana', etiqueta: 'asset_confirmar_visita', campos: { nombre: 'Ana' } });
  ok(llamadas[0].c.plantilla.nombre === 'asset_confirmar_visita', 'sin ninguna aprobada se intenta con el nombre base (Meta responde que no está aprobada)');
  listaCuenta = null;

  // una plantilla que no es de Asset (la armó la corredora): campos en el orden entregado
  llamadas.length = 0;
  await c.enviarPlantilla({ telefono: '987654321', nombre: 'Ana', etiqueta: 'mi-promo', campos: { a: 'uno', b: '', c: 'tres' } });
  p = llamadas[0].c.plantilla;
  ok(p.nombre === 'mi_promo' && p.componentes[0].parameters.map((x: any) => x.text).join('|') === 'uno|-|tres', 'plantilla propia: campos en el orden entregado');

  // fuera de plazo según Meta (422 con código 131047)
  respuesta = { status: 422, json: { message: 'Pasaron más de 24 horas', codigo: 131047 } };
  await falla(() => c.enviarAContacto('+56987654321', 'hola'), 'FUERA_24H', '422 de Meta por 24 h → FUERA_24H');
  respuesta = { status: 404, json: { message: 'La corredora no tiene número de WhatsApp conectado.' } };
  await falla(() => c.enviarAContacto('+56987654321', 'hola'), 'SIN_CLAVE', '404 sin cuenta conectada → SIN_CLAVE');

  // Messenger / Instagram
  respuesta = { status: 200, json: { id: 'm.1' } }; llamadas.length = 0;
  await c.enviarAContacto('meta:instagram:IG1:IGSID', 'hola', 'instagram');
  ok(llamadas[0].r === 'meta/enviar' && llamadas[0].c.canal === 'instagram' && llamadas[0].c.cuentaId === 'IG1' && llamadas[0].c.para === 'IGSID' && llamadas[0].c.texto === 'hola', 'responde a Instagram por meta/enviar');

  // archivos: el texto va de pie de la foto
  llamadas.length = 0;
  await c.enviarAContacto('+56987654321', 'mira', 'whatsapp', ['https://x/foto.jpg']);
  ok(llamadas.length === 1 && llamadas[0].c.media.tipo === 'image' && llamadas[0].c.media.texto === 'mira', 'foto con el texto de pie');
  console.log('\ncliente-canales-unit: todo bien');
})().catch((e) => { console.error(e.message); process.exit(1); });
