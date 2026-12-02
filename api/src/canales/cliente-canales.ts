// Envío de mensajes por asset-channels (Meta propio) para las corredoras en «CANALES». Tiene la misma forma que el cliente de
// wechatia (WechatiaService.cliente() lo entrega en su lugar), así los asistentes, avisos, recordatorios y el Agente envían
// sin saber por dónde sale. Nunca llama a wechatia: `api()` está bloqueado.
//
//  · «contactId» en este mundo no es un id de wechatia: para WhatsApp es el celular («+56912345678») y para Messenger /
//    Instagram es la clave de la conversación `meta:<canal>:<cuenta>:<persona>` (la misma de Leads).
//  · Texto libre solo dentro de las 24 h desde el último mensaje de la persona (se sabe por los eventos que entrega channels);
//    fuera de ese plazo se lanza FUERA_24H, igual que con wechatia, y quien llama pasa a una plantilla.
//  · Plantillas: la «etiqueta» de Asset es el nombre de la plantilla de la corredora en Meta (minúsculas y «_»); los campos van como
//    variables {{1}}, {{2}}… en el orden en que Asset los entrega. La plantilla se crea en la cuenta de WhatsApp de la corredora.
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- respuestas JSON de channels */
import type { PrismaService } from '../prisma/prisma.service';
import { componentesEnvio, mejorVersion, plantillaDe } from './plantillas-catalogo';
import { Wechatia, WechatiaError, type Conversacion, type MensajeWa } from '../whatsapp/wechatia';

type J = Record<string, any>;
/** llamada interna a channels: devuelve el estado HTTP y el JSON tal cual (aquí se traducen sus errores) */
export type Interno = (metodo: string, ruta: string, cuerpo?: unknown) => Promise<{ status: number; json: J | null }>;

/** el celular en dígitos con 56 («56912345678»); '' si no sirve */
export const digitosCelular = (t: string | null | undefined) => {
  let d = String(t ?? '').replace(/\D/g, '');
  if (d.length === 8) d = '569' + d;
  else if (d.length === 9) d = '56' + d;
  return d.length >= 10 ? d : '';
};

/** nombre de la plantilla en Meta a partir de la etiqueta de Asset */
export const nombrePlantilla = (etiqueta: string) =>
  etiqueta
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 512);

/** tipo de archivo de WhatsApp según la dirección */
export const tipoMedia = (url: string): 'image' | 'video' | 'audio' | 'document' => {
  if (/\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(url)) return 'image';
  if (/\.(mp4|mov|3gp)(\?|#|$)/i.test(url)) return 'video';
  if (/\.(mp3|ogg|m4a|aac|amr|wav)(\?|#|$)/i.test(url)) return 'audio';
  return 'document';
};

const FUERA_24H =
  'WhatsApp no lo entregó: la persona no ha escrito en las últimas 24 h y solo se puede con una plantilla aprobada.';

export class ClienteCanales extends Wechatia {
  constructor(
    private readonly corredoraCid: string,
    private readonly bd: PrismaService,
    private readonly llamar: Interno,
    /** las plantillas de la cuenta de la corredora (para enviar la versión aprobada de una de Asset) */
    private readonly plantillasDe: (corredoraId: string) => Promise<{ nombre: string; estado: string }[] | null> = () => Promise.resolve(null),
    private readonly dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  ) {
    super({ token: 'canales', locationId: 'canales' }, dormir);
  }

  /** nunca se habla con wechatia desde aquí */
  override api(): Promise<never> {
    return Promise.reject(new WechatiaError('Esta corredora usa Meta propio: no hay cuenta de wechatia.', 'SIN_CLAVE'));
  }

  override esDeEsteNumero() {
    return true;
  }

  // lo que se lee de las conversaciones llega por los eventos de channels (no se consulta aquí)
  override conversaciones(): Promise<Conversacion[]> {
    return Promise.resolve([]);
  }
  override mensajes(): Promise<MensajeWa[]> {
    return Promise.resolve([]);
  }

  /** traduce lo que responde channels (422 con texto claro de Meta, 404 sin cuenta conectada…) */
  private async pedir(ruta: string, cuerpo: Record<string, unknown>): Promise<J> {
    const { status, json } = await this.llamar('POST', ruta, { corredoraId: this.corredoraCid, ...cuerpo });
    if (status >= 200 && status < 300) return json ?? {};
    const msg = String(json?.message ?? `Integraciones con Meta respondió ${status}.`);
    if (status === 404) throw new WechatiaError(msg, 'SIN_CLAVE');
    if (status === 422) {
      const codigo = Number(json?.codigo ?? 0);
      const fuera = [131047, 2018278].includes(codigo) || /24 horas|24 h/i.test(msg);
      throw new WechatiaError(fuera ? FUERA_24H : msg, fuera ? 'FUERA_24H' : 'NO_ENTREGADO');
    }
    throw new WechatiaError(msg);
  }

  override contacto(telefono: string, _nombre: string): Promise<string> {
    const d = digitosCelular(telefono);
    if (!d) return Promise.reject(new WechatiaError('El celular no es válido.'));
    return Promise.resolve('+' + d);
  }

  /** ¿la persona escribió al número de la empresa en las últimas 24 h? (por los eventos que entrega channels) */
  override async ventana24(contactId: string): Promise<boolean | null> {
    const d = digitosCelular(contactId);
    if (!d) return false;
    const desde = new Date(Date.now() - 24 * 36e5 + 5 * 6e4); // 5 min de margen
    const n = await this.bd.eventoCanal.count({
      where: {
        corredoraId: this.corredoraCid,
        tipo: 'mensaje.recibido',
        creadoEn: { gt: desde },
        AND: [{ datos: { path: ['canal'], equals: 'whatsapp' } }, { datos: { path: ['de'], equals: d } }],
      },
    });
    return n > 0;
  }

  /** el último estado que Meta informó de un mensaje enviado (enviado, entregado, leído, fallido) */
  override async estadoMensaje(messageId: string) {
    const e = await this.bd.eventoCanal.findFirst({
      where: {
        corredoraId: this.corredoraCid,
        tipo: 'mensaje.estado',
        datos: { path: ['id'], equals: messageId },
      },
      orderBy: { creadoEn: 'desc' },
    });
    if (!e) return null;
    const d = (e.datos ?? {}) as J;
    const err = Array.isArray(d.errores) ? (d.errores[0] as J | undefined) : undefined;
    return { estado: String(d.estado ?? '').toLowerCase(), detalle: String(err?.mensaje ?? '') };
  }

  /** WhatsApp: texto y/o archivos; Messenger / Instagram (contactId `meta:…`): texto o archivo */
  override async enviarAContacto(
    contactId: string,
    texto: string,
    canal: 'whatsapp' | 'instagram' | 'facebook' = 'whatsapp',
    adjuntos: string[] = [],
  ) {
    const urls = adjuntos.filter(Boolean);
    if (contactId.startsWith('meta:')) {
      const [, c, cuentaId, ...resto] = contactId.split(':');
      const para = resto.join(':');
      if (!cuentaId || !para) throw new WechatiaError('No se sabe a quién responder en Meta.');
      const base = { canal: c === 'instagram' ? 'instagram' : 'messenger', cuentaId, para };
      let id: string | null = null;
      for (const url of urls) {
        const r = await this.pedir('meta/enviar', { ...base, media: { tipo: tipoMedia(url), url } });
        id ||= (r.id as string | null) ?? null;
      }
      if (texto.trim()) {
        const r = await this.pedir('meta/enviar', { ...base, texto: texto.slice(0, 2000) });
        id ||= (r.id as string | null) ?? null;
      }
      return { messageId: id };
    }
    if (canal !== 'whatsapp')
      throw new WechatiaError('Para responder en Instagram o Facebook hace falta la conversación de Meta.');
    const para = digitosCelular(contactId);
    if (!para) throw new WechatiaError('El celular no es válido.');
    let id: string | null = null;
    let texto0 = texto.trim() ? texto : '';
    for (const [i, url] of urls.entries()) {
      const tipo = tipoMedia(url);
      // el texto va de pie de la primera foto o documento; el audio no lleva pie
      const pie = i === 0 && tipo !== 'audio' && texto0 ? texto0.slice(0, 1024) : undefined;
      if (pie) texto0 = '';
      const r = await this.pedir('whatsapp/enviar', { para, media: { tipo, url, ...(pie ? { texto: pie } : {}) } });
      id ||= (r.id as string | null) ?? null;
    }
    if (texto0) {
      const r = await this.pedir('whatsapp/enviar', { para, texto: texto0.slice(0, 4096) });
      id ||= (r.id as string | null) ?? null;
    }
    return { messageId: id };
  }

  override async enviar(o: {
    telefono: string;
    nombre: string;
    texto: string;
    entrante24?: () => Promise<boolean>;
    revisiones?: number;
    adjuntos?: string[];
  }) {
    const contactId = await this.contacto(o.telefono, o.nombre);
    let v24 = await this.ventana24(contactId);
    if (!v24 && o.entrante24) v24 = await o.entrante24().catch(() => false);
    if (!v24)
      throw new WechatiaError(
        'Esa persona no le ha escrito al número de la empresa en las últimas 24 h: WhatsApp solo deja enviar una plantilla aprobada por Meta.',
        'FUERA_24H',
      );
    const { messageId } = await this.enviarAContacto(contactId, o.texto, 'whatsapp', o.adjuntos ?? []);
    let estado = 'enviado';
    if (messageId) {
      // Meta puede rechazarlo unos segundos después: se revisa hasta que quede entregado o fallido
      for (let i = 0; i < (o.revisiones ?? 4); i++) {
        await this.dormir(4000);
        const m = await this.estadoMensaje(messageId);
        if (!m) continue;
        if (['failed', 'undelivered', 'error'].includes(m.estado)) {
          const fuera = /24|window|session|template|plantilla|re-engagement|131047|470/i.test(m.detalle) || !m.detalle;
          throw new WechatiaError(
            fuera ? FUERA_24H : `WhatsApp no entregó el mensaje: ${m.detalle}`,
            fuera ? 'FUERA_24H' : 'NO_ENTREGADO',
          );
        }
        if (m.estado) estado = m.estado;
        if (['delivered', 'read'].includes(m.estado)) break;
      }
    }
    return { contactId, messageId, estado };
  }

  override async enviarPlantilla(o: {
    telefono: string;
    nombre: string;
    etiqueta: string;
    campos: Record<string, string | null | undefined>;
  }) {
    const contactId = await this.contacto(o.telefono, o.nombre);
    const nombre = nombrePlantilla(o.etiqueta);
    if (!nombre) throw new WechatiaError('La plantilla no tiene nombre.');
    // una plantilla de Asset (ver plantillas-catalogo.ts): las variables van por nombre y el botón con enlace lleva su parte variable;
    // otra (p. ej. una que armó la corredora): las variables {{1}}, {{2}}… en el orden en que Asset entrega los campos
    const def = plantillaDe(nombre);
    // una de Asset: si se reenvió con versión nueva (asset_x_v2), se manda la aprobada más reciente
    const vigente = def ? (mejorVersion(nombre, (await this.plantillasDe(this.corredoraCid).catch(() => null)) ?? [])?.nombre ?? nombre) : nombre;
    const componentes = def
      ? componentesEnvio(def, o.campos)
      : Object.values(o.campos).length
        ? [{ type: 'body', parameters: Object.values(o.campos).map((v) => ({ type: 'text', text: String(v ?? '').trim() || '-' })) }]
        : [];
    await this.pedir('whatsapp/enviar', {
      para: digitosCelular(contactId),
      plantilla: { nombre: vigente, idioma: def?.idioma ?? 'es', ...(componentes.length ? { componentes } : {}) },
    });
    return { contactId };
  }
}
