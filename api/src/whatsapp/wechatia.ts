// wechatia (plataforma tipo GoHighLevel / LeadConnector) desde el servidor: WhatsApp de la empresa con la clave de la
// corredora. Es lo mismo que hace la app en desktop/src/reservas.js (contacto por celular, ventana de 24 h, envío,
// revisión de entrega y plantillas aprobadas por Meta), pero con la clave guardada cifrada en la tabla conexiones
// (proveedor «wechatia», tipo «clave», de la corredora). La conecta el administrador desde la app (PUT /v1/whatsapp/conexion).
//  · GET    /whatsapp/conexion   estado (sin la clave);
//  · PUT    /whatsapp/conexion   { token, locationId }: se prueba contra wechatia antes de guardarla. El administrador
//                                 siempre; otro usuario solo si la corredora aún no tiene (la sube su app la primera vez);
//  · DELETE /whatsapp/conexion   (administrador) la quita.
//  · GET    /whatsapp/canales    qué canales de la subcuenta (WhatsApp, Instagram, Facebook, correo…) están en uso y los
//                                 enlaces al panel de wechatia para conectarlos (la API de wechatia no conecta canales: se
//                                 hace en su panel, con el inicio de sesión de Meta). Un canal está «en uso» si en las
//                                 últimas conversaciones hay alguna por ese canal.
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return --
   las respuestas de wechatia son JSON sin tipo (Json) y se leen campo a campo, con respaldo si falta alguno */
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Patch,
  Put,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { ZodPipe } from '../comun/zod.pipe';
import { UsuarioActual, type UsuarioToken } from '../auth/usuario-actual';
import { CifradoService } from '../conexiones/cifrado';
import type { Env } from '../config/env';

const V2 = 'https://services.leadconnectorhq.com';
/** el panel web de wechatia (donde la corredora conecta sus canales). Las rutas son las del panel de GoHighLevel. */
const PANEL = 'https://app.wechatia.com';

/** canales de la subcuenta: id en Asset ← tipos de conversación de wechatia, y la página del panel donde se conecta */
export const CANALES = [
  { id: 'whatsapp', nombre: 'WhatsApp', tipos: ['TYPE_WHATSAPP'], pagina: 'settings/whatsapp' },
  { id: 'instagram', nombre: 'Instagram', tipos: ['TYPE_INSTAGRAM'], pagina: 'settings/integrations' },
  { id: 'facebook', nombre: 'Facebook Messenger', tipos: ['TYPE_FACEBOOK'], pagina: 'settings/integrations' },
  { id: 'correo', nombre: 'Correo', tipos: ['TYPE_EMAIL'], pagina: 'settings/email-services' },
  { id: 'chat', nombre: 'Chat del sitio web', tipos: ['TYPE_LIVE_CHAT', 'TYPE_WEBCHAT'], pagina: 'chat-widget' },
] as const;

const PROVEEDOR = 'wechatia';
const DUENO = 'corredora';

/** el mensaje que se citó al responder, según los nombres que usa wechatia / WhatsApp (se prueban varios) */
const citado = (m: Json): string | null => {
  const v =
    m.replyToMessageId ??
    m.replyToId ??
    m.quotedMessageId ??
    m.meta?.replyToMessageId ??
    m.meta?.quotedMessageId ??
    m.meta?.replyTo?.id ??
    m.meta?.whatsapp?.parentMessageAltId ??
    m.meta?.context?.id ??
    m.context?.id ??
    m.context?.message_id ??
    null;
  return v ? String(v) : null;
};

export class WechatiaError extends Error {
  constructor(
    mensaje: string,
    readonly codigo?: 'CLAVE' | 'SIN_CLAVE' | 'FUERA_24H' | 'NO_ENTREGADO',
  ) {
    super(mensaje);
  }
}

export interface CredWechatia {
  token: string;
  locationId: string;
  /** solo fuera de producción: otra dirección para la API de wechatia (las pruebas levantan una falsa) */
  base?: string;
  /** el número de WhatsApp de la empresa de este ambiente (WA_NUMERO): solo se leen sus mensajes y se envía desde él */
  numero?: string;
  /** WA_ETIQUETA_SUFIJO: las plantillas disparan el flujo de este ambiente (etiqueta + sufijo) */
  sufijoEtiqueta?: string;
}

/** los últimos 9 dígitos (+56 9 4497 5958 → 944975958) */
const nueve = (t: unknown) =>
  String(t ?? '')
    .replace(/\D/g, '')
    .slice(-9);

interface Opciones {
  body?: unknown;
  version?: string;
  permiso?: string;
  raw?: boolean;
}
type Json = Record<string, any>;

export interface Conversacion {
  id: string;
  contactId: string | null;
  telefono: string | null;
  nombre: string;
  email: string;
  usuario: string;
  /** tipo del último mensaje (TYPE_WHATSAPP, TYPE_INSTAGRAM, TYPE_EMAIL…) */
  tipo: string;
  marca: string | null;
  /** «propietario» del contacto en wechatia */
  asignado: string | null;
}
export interface MensajeWa {
  id: string;
  direccion: 'entrante' | 'saliente';
  texto: string;
  adjuntos: string[];
  fecha: string;
  usuarioId: string | null;
  origen: string;
  tipo: string;
  asunto: string;
  /** id del mensaje que se citó al responder (si wechatia lo informa): el de wechatia o el wamid de WhatsApp (`altId` de aquel mensaje) */
  respondeA?: string | null;
  /** el id del mensaje en WhatsApp (wamid…): así lo citan al responder */
  altId?: string | null;
  /** números de WhatsApp de quien envía y quien recibe (los demás canales no los traen) */
  de?: string;
  para?: string;
}

/** «+56 9 4497 5958» desde cualquier forma de escribirlo (9 dígitos, con 56, con espacios); null si no es un celular chileno */
export const formatearNumero = (t: string | null | undefined): string | null => {
  const d = (t ?? '').replace(/\D/g, '');
  const n = d.length === 9 ? '56' + d : d;
  return /^569\d{8}$/.test(n) ? `+56 9 ${n.slice(3, 7)} ${n.slice(7)}` : null;
};
const numeroEsquema = z
  .string()
  .trim()
  .max(30)
  .refine(
    (t) => t === '' || !!formatearNumero(t),
    'Escribe el celular de WhatsApp de la empresa, por ejemplo +56 9 1234 5678.',
  );

const conexionEsquema = z.object({
  token: z.string().trim().min(20, 'Esa clave es muy corta. Copia la clave completa de la integración.').max(4000),
  locationId: z.string().trim().min(4).max(100),
  base: z.url().optional(),
  /** el número de WhatsApp de ESTA corredora en su subcuenta (solo se leen sus mensajes y se envía desde él) */
  numero: numeroEsquema.optional(),
});
const numeroConexionEsquema = z.object({ numero: numeroEsquema });

/** Cliente de wechatia para una corredora (una instancia por envío o ronda). */
export class Wechatia {
  private campos: Record<string, string> | null = null;
  constructor(
    private readonly c: CredWechatia,
    private readonly espera = (ms: number) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private get base() {
    return this.c.base || V2;
  }

  async api(method: string, path: string, o: Opciones = {}): Promise<Json> {
    let r: Response;
    try {
      r = await fetch(this.base + path, {
        method,
        headers: {
          Authorization: `Bearer ${this.c.token}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Version: o.version ?? '2021-04-15',
        },
        body: o.body ? JSON.stringify(o.body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new WechatiaError('No se pudo conectar con wechatia.');
    }
    const j = (await r.json().catch(() => ({}))) as Json;
    if (r.status === 401 || r.status === 403)
      throw new WechatiaError(
        o.permiso ||
          'wechatia rechazó la clave para conversaciones. Agrega a la integración privada los permisos de conversaciones y mensajes (ver y enviar).',
        'CLAVE',
      );
    if (!r.ok) {
      if (o.raw) return { _status: r.status, ...j };
      throw new WechatiaError(
        `wechatia: ${Array.isArray(j.message) ? j.message.join(' ') : j.message || j.msg || 'HTTP ' + r.status}`,
      );
    }
    return j;
  }

  /**
   * ¿El mensaje es del número de este ambiente? Solo filtra los WhatsApp que traen sus números (de/para); los de otros
   * canales (Instagram, correo…) y los que no los traen pasan siempre.
   */
  esDeEsteNumero(m: { tipo?: string; de?: string; para?: string; direccion?: string }) {
    const n = nueve(this.c.numero);
    if (!n || !/WHATSAPP/i.test(m.tipo || '') || (!m.de && !m.para)) return true;
    return (m.direccion === 'entrante' ? nueve(m.para) : nueve(m.de)) === n;
  }
  /** el número desde el que sale un WhatsApp (si el ambiente tiene uno) */
  private get desde() {
    return this.c.numero ? { fromNumber: this.c.numero } : {};
  }

  /** prueba la clave leyendo una conversación */
  probar = () => this.api('GET', `/conversations/search?locationId=${encodeURIComponent(this.c.locationId)}&limit=1`);

  /** las conversaciones más recientes (todas las de los canales: WhatsApp, Instagram, Facebook, correo…) */
  async conversaciones(limite = 50): Promise<Conversacion[]> {
    const j = await this.api(
      'GET',
      `/conversations/search?locationId=${encodeURIComponent(this.c.locationId)}&sortBy=last_message_date&sort=desc&limit=${limite}`,
      {
        permiso:
          'La clave de wechatia no tiene permiso para ver conversaciones. Agrega «Ver conversaciones» y «Ver mensajes de conversaciones» a la integración privada.',
      },
    );
    return ((j.conversations as Json[]) || []).map((c) => ({
      id: String(c.id),
      contactId: c.contactId ? String(c.contactId) : null,
      telefono: c.phone ? String(c.phone) : null,
      nombre: String(c.fullName || c.contactName || ''),
      email: c.email ? String(c.email) : '',
      usuario: String(c.instagramUsername || c.username || ''),
      tipo: String(c.lastMessageType || c.type || ''),
      marca: (c.lastMessageDate ?? c.dateUpdated ?? null) ? String(c.lastMessageDate ?? c.dateUpdated) : null,
      asignado: c.assignedTo ? String(c.assignedTo) : null,
    }));
  }

  /** los mensajes de una conversación, del más antiguo al más nuevo */
  async mensajes(convId: string, limite = 30): Promise<MensajeWa[]> {
    const j = await this.api('GET', `/conversations/${encodeURIComponent(convId)}/messages?limit=${limite}`);
    const l: Json[] = (j.messages?.messages || j.messages || []).filter((m: Json) => m && m.id);
    return l
      .map((m) => ({
        id: String(m.id),
        direccion: m.direction === 'inbound' ? ('entrante' as const) : ('saliente' as const),
        texto: String(m.body || ''),
        adjuntos: ((m.attachments as unknown[]) || [])
          .map((a) => (typeof a === 'string' ? a : (a as Json)?.url))
          .filter((x): x is string => typeof x === 'string' && !!x),
        fecha: String(m.dateAdded || new Date().toISOString()),
        usuarioId: m.userId ? String(m.userId) : null,
        origen: String(m.source || m.meta?.source || ''),
        tipo: String(m.messageType || m.type || ''),
        asunto: String(m.meta?.email?.subject || m.subject || ''),
        respondeA: citado(m),
        altId: m.altId ? String(m.altId) : null,
        de: m.from ? String(m.from) : '',
        para: m.to ? String(m.to) : '',
      }))
      .filter((m) => this.esDeEsteNumero(m))
      .sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime());
  }

  /** un texto a un contacto que ya conversa (dentro de las 24 h): lo usan los asistentes al responder */
  async enviarAContacto(
    contactId: string,
    texto: string,
    canal: 'whatsapp' | 'instagram' | 'facebook' = 'whatsapp',
    adjuntos: string[] = [],
  ) {
    const type = canal === 'instagram' ? 'IG' : canal === 'facebook' ? 'FB' : 'WhatsApp';
    const env = await this.api('POST', '/conversations/messages', {
      body: {
        type,
        contactId,
        message: texto,
        ...(adjuntos.length ? { attachments: adjuntos } : {}),
        ...(type === 'WhatsApp' ? this.desde : {}),
      },
      permiso:
        'La clave de wechatia no tiene permiso para enviar mensajes. Agrega «Editar mensajes de conversaciones» a la integración privada.',
    });
    return { messageId: (env.messageId || env.id || null) as string | null };
  }

  async contacto(telefono: string, nombre: string) {
    let d = String(telefono || '').replace(/\D/g, '');
    if (d.length === 8) d = '569' + d;
    else if (d.length === 9) d = '56' + d;
    if (d.length < 10) throw new WechatiaError('El celular no es válido.');
    const e164 = '+' + d;
    const PERM =
      'La clave de wechatia no tiene permiso para ver o crear contactos. Agrega «Ver contactos» y «Editar contactos» a la integración privada.';
    const loc = this.c.locationId;
    const dup = await this.api(
      'GET',
      `/contacts/search/duplicate?locationId=${encodeURIComponent(loc)}&number=${encodeURIComponent(e164)}`,
      { version: '2021-07-28', permiso: PERM },
    );
    let contactId: string | null = dup.contact?.id || null;
    if (!contactId) {
      const [first, ...rest] = String(nombre || '')
        .trim()
        .split(/\s+/);
      const c = await this.api('POST', '/contacts/', {
        version: '2021-07-28',
        permiso: PERM,
        raw: true,
        body: {
          locationId: loc,
          phone: e164,
          ...(first ? { firstName: first, lastName: rest.join(' ') || undefined, name: String(nombre).trim() } : {}),
          source: 'PortalFirma Asset',
        },
      });
      contactId = c.contact?.id || c.meta?.contactId || c.contactId || null;
      if (!contactId)
        throw new WechatiaError(`wechatia no pudo crear el contacto: ${c.message || 'error ' + (c._status || '')}`);
    }
    return contactId;
  }

  /** ¿la persona escribió en las últimas 24 h? null = no se pudo saber */
  async ventana24(contactId: string): Promise<boolean | null> {
    try {
      const j = await this.api(
        'GET',
        `/conversations/search?locationId=${encodeURIComponent(this.c.locationId)}&contactId=${encodeURIComponent(contactId)}`,
      );
      const c = ((j.conversations as Json[]) || []).find((x) => x.contactId === contactId);
      if (!c) return false;
      const ms: Json[] = (await this.api('GET', `/conversations/${c.id}/messages?limit=30`)).messages?.messages || [];
      const lim = Date.now() - 24 * 36e5 + 5 * 6e4; // 5 min de margen
      return ms.some(
        (m) =>
          m.direction === 'inbound' &&
          new Date(m.dateAdded).getTime() > lim &&
          this.esDeEsteNumero({
            tipo: String(m.messageType || m.type || ''),
            de: m.from,
            para: m.to,
            direccion: 'entrante',
          }),
      );
    } catch {
      return null;
    }
  }

  async estadoMensaje(messageId: string): Promise<{ estado: string; detalle: string } | null> {
    try {
      const m = (await this.api('GET', `/conversations/messages/${encodeURIComponent(messageId)}`)).message || {};
      return {
        estado: String(m.status || '').toLowerCase(),
        detalle: String(m.meta?.error || m.error || m.errorMessage || m.meta?.errorMessage || ''),
      };
    } catch {
      return null;
    }
  }

  /**
   * Envía un texto libre. `entrante24` dice si Asset tiene registrado que la persona escribió en 24 h (cuando wechatia
   * no lo puede confirmar). Lanza FUERA_24H si WhatsApp no lo dejaría pasar.
   */
  async enviar(o: {
    telefono: string;
    nombre: string;
    texto: string;
    entrante24?: () => Promise<boolean>;
    /** cuántas veces revisar si se entregó (cada 4 s) */
    revisiones?: number;
    /** urls https de fotos o archivos que van con el mensaje */
    adjuntos?: string[];
  }) {
    const contactId = await this.contacto(o.telefono, o.nombre);
    let v24 = await this.ventana24(contactId);
    if (v24 === null) v24 = o.entrante24 ? await o.entrante24().catch(() => false) : false;
    if (!v24)
      throw new WechatiaError(
        'Esa persona no le ha escrito al número de la empresa en las últimas 24 h: WhatsApp solo deja enviar una plantilla aprobada por Meta.',
        'FUERA_24H',
      );
    const env = await this.api('POST', '/conversations/messages', {
      body: {
        type: 'WhatsApp',
        contactId,
        message: o.texto,
        ...(o.adjuntos?.length ? { attachments: o.adjuntos } : {}),
        ...this.desde,
      },
      permiso:
        'La clave de wechatia no tiene permiso para enviar mensajes. Agrega «Editar mensajes de conversaciones» a la integración privada.',
    });
    const messageId: string | null = env.messageId || env.id || null;
    let estado = 'enviado';
    let detalle = '';
    if (messageId) {
      // Meta puede rechazarlo unos segundos después: se revisa hasta que quede entregado o fallido
      for (let i = 0; i < (o.revisiones ?? 4); i++) {
        await this.espera(4000);
        const m = await this.estadoMensaje(messageId);
        if (!m) continue;
        if (['failed', 'undelivered', 'error'].includes(m.estado)) {
          estado = 'fallido';
          detalle = m.detalle;
          break;
        }
        if (m.estado) estado = m.estado;
        if (['delivered', 'read'].includes(m.estado)) break;
      }
    }
    if (estado === 'fallido') {
      const fuera = /24|window|session|template|plantilla|re-engagement|131047|470/i.test(detalle) || !detalle;
      throw new WechatiaError(
        fuera
          ? 'WhatsApp no lo entregó: la persona no ha escrito en las últimas 24 h y solo se puede con una plantilla aprobada.'
          : `WhatsApp no entregó el mensaje: ${detalle}`,
        fuera ? 'FUERA_24H' : 'NO_ENTREGADO',
      );
    }
    return { contactId, messageId, estado };
  }

  /**
   * Plantilla aprobada por Meta: se llenan los campos «asset_*» del contacto y se le pone la etiqueta; un flujo de
   * wechatia («etiqueta añadida» → enviar plantilla → quitar etiqueta) la envía.
   */
  async enviarPlantilla(o: {
    telefono: string;
    nombre: string;
    etiqueta: string;
    campos: Record<string, string | null | undefined>;
  }) {
    const etiqueta = o.etiqueta + (this.c.sufijoEtiqueta || '');
    const contactId = await this.contacto(o.telefono, o.nombre);
    if (!this.campos) {
      try {
        const j = await this.api(
          'GET',
          `/locations/${encodeURIComponent(this.c.locationId)}/customFields?model=contact`,
          { version: '2021-07-28' },
        );
        this.campos = Object.fromEntries(
          ((j.customFields as Json[]) || []).map((f) => [String(f.fieldKey || '').replace(/^contact\./, ''), f.id]),
        );
      } catch {
        this.campos = {}; // sin permiso para leer campos: se usa la clave del campo
      }
    }
    const ids = this.campos;
    const customFields = Object.entries(o.campos)
      .filter(([, v]) => v != null && String(v).trim())
      .map(([k, v]) =>
        ids['asset_' + k]
          ? { id: ids['asset_' + k], field_value: String(v).trim() }
          : { key: 'asset_' + k, field_value: String(v).trim() },
      );
    const PERM =
      'La clave de wechatia no tiene permiso para editar contactos. Agrega «Editar contactos» a la integración privada.';
    await this.api('PUT', `/contacts/${contactId}`, { version: '2021-07-28', permiso: PERM, body: { customFields } });
    // si la etiqueta quedó puesta de un envío anterior, se quita primero para que el flujo vuelva a dispararse
    await this.api('DELETE', `/contacts/${contactId}/tags`, {
      version: '2021-07-28',
      body: { tags: [etiqueta] },
    }).catch(() => null);
    await this.api('POST', `/contacts/${contactId}/tags`, {
      version: '2021-07-28',
      permiso: PERM,
      body: { tags: [etiqueta] },
    });
    return { contactId };
  }
}

@Injectable()
export class WechatiaService {
  private readonly produccion: boolean;
  constructor(
    private readonly db: PrismaService,
    private readonly cifrado: CifradoService,
    config: ConfigService<Env, true>,
  ) {
    this.produccion = config.get('NODE_ENV', { infer: true }) === 'production';
    this.numero = config.get('WA_NUMERO', { infer: true }) || '';
    this.locationNumero = config.get('WA_LOCATION_ID', { infer: true }) || '';
    this.sufijo = config.get('WA_ETIQUETA_SUFIJO', { infer: true }) || '';
  }
  /** WA_NUMERO: el número de la subcuenta de Portal Firma en este ambiente (comparte subcuenta con el de desarrollo) */
  private readonly numero: string;
  /** WA_LOCATION_ID: la subcuenta a la que pertenece WA_NUMERO; a ninguna otra corredora se le aplica */
  private readonly locationNumero: string;
  private readonly sufijo: string;

  /**
   * El número de WhatsApp de la corredora: el que guardó su administrador en la conexión; si no guardó uno, WA_NUMERO solo
   * si su subcuenta es la de WA_LOCATION_ID. Sin número no se filtra nada y wechatia envía desde el número por defecto
   * de la subcuenta (lo normal cuando la subcuenta tiene un solo número).
   */
  private numeroDeConexion(d: { locationId?: string; numero?: string }): string {
    if (d.numero) return d.numero;
    if (this.numero && this.locationNumero && d.locationId === this.locationNumero) return this.numero;
    return '';
  }

  /**
   * Corredoras en «Meta propio» (asset-channels): ese servicio registra aquí cómo se envía y cómo se sabe si hay un WhatsApp
   * conectado, así wechatia no depende de él. Para las demás corredoras (las que están en wechatia) nada de esto se usa.
   */
  clienteCanales?: (corredoraId: string) => Promise<Wechatia | null>;
  estadoCanales?: (corredoraId: string) => Promise<{ conectado: boolean; numero: string | null }>;

  /** ¿los mensajes de la corredora van por Meta propio (asset-channels) en vez de wechatia? */
  async esCanales(corredoraId: string): Promise<boolean> {
    const c = await this.db.corredora.findUnique({ where: { id: corredoraId }, select: { mensajeria: true } });
    return c?.mensajeria === 'CANALES';
  }

  /** ¿hay un WhatsApp de la empresa conectado (en wechatia o en Meta propio, según la corredora)? */
  async conectado(corredoraId: string): Promise<boolean> {
    if (await this.esCanales(corredoraId)) return !!(await this.estadoCanales?.(corredoraId).catch(() => null))?.conectado;
    return !!(await this.credenciales(corredoraId));
  }

  /** el número de la empresa para mostrar («+56 9 4497 5958»), o null si la corredora no lo ha indicado */
  async numeroEmpresa(corredoraId: string): Promise<string | null> {
    if (await this.esCanales(corredoraId))
      return formatearNumero((await this.estadoCanales?.(corredoraId).catch(() => null))?.numero);
    const c = await this.db.conexion.findUnique({ where: this.donde(corredoraId) });
    if (!c) return null;
    return formatearNumero(this.numeroDeConexion((c.datos ?? {}) as { locationId?: string; numero?: string }));
  }

  private donde = (corredoraId: string) => ({
    corredoraId_proveedor_dueno: { corredoraId, proveedor: PROVEEDOR, dueno: DUENO },
  });

  /** la clave de la corredora, o null si no la tiene conectada */
  async credenciales(corredoraId: string): Promise<CredWechatia | null> {
    const c = await this.db.conexion.findUnique({ where: this.donde(corredoraId) });
    if (!c || c.estado !== 'activa' || !c.accesoCif) return null;
    const d = (c.datos ?? {}) as { locationId?: string; base?: string; numero?: string };
    if (!d.locationId) return null;
    const numero = this.numeroDeConexion(d);
    return {
      token: this.cifrado.descifrar(c.accesoCif),
      locationId: d.locationId,
      ...(d.base && !this.produccion ? { base: d.base } : {}),
      ...(numero ? { numero } : {}),
      ...(this.sufijo ? { sufijoEtiqueta: this.sufijo } : {}),
    };
  }

  async cliente(corredoraId: string): Promise<Wechatia | null> {
    // Meta propio: el mismo cliente, pero envía por asset-channels (nunca toca la cuenta de wechatia)
    if (await this.esCanales(corredoraId)) return this.clienteCanales ? await this.clienteCanales(corredoraId) : null;
    const c = await this.credenciales(corredoraId);
    return c ? new Wechatia(c) : null;
  }

  /** la clave dejó de servir: queda marcada para que la app pida conectarla de nuevo */
  async marcarRechazada(corredoraId: string, error: string) {
    await this.db.conexion.updateMany({
      where: { corredoraId, proveedor: PROVEEDOR, dueno: DUENO },
      data: { estado: 'error', ultimoError: error.slice(0, 500) },
    });
  }

  async estado(u: UsuarioToken) {
    if (await this.esCanales(u.corredoraId)) {
      const e = await this.estadoCanales?.(u.corredoraId).catch(() => null);
      return {
        conectado: !!e?.conectado,
        estado: e?.conectado ? 'activa' : null,
        locationId: null,
        numero: formatearNumero(e?.numero),
        conectadoEn: null,
        error: null,
        puedeConectar: u.rol === 'ADMIN',
      };
    }
    const c = await this.db.conexion.findUnique({ where: this.donde(u.corredoraId) });
    const d = (c?.datos ?? {}) as { locationId?: string; numero?: string };
    return {
      conectado: !!c && c.estado === 'activa',
      estado: c?.estado ?? null,
      locationId: d.locationId ?? null,
      numero: c ? formatearNumero(this.numeroDeConexion(d)) : null,
      conectadoEn: c?.conectadoEn ?? null,
      error: c?.ultimoError ?? null,
      puedeConectar: u.rol === 'ADMIN' || !c,
    };
  }

  async conectar(u: UsuarioToken, b: z.infer<typeof conexionEsquema>) {
    const ya = await this.db.conexion.findUnique({ where: this.donde(u.corredoraId) });
    if (ya && u.rol !== 'ADMIN')
      throw new ForbiddenException('El WhatsApp de la empresa ya está conectado; cambiarlo es del administrador.');
    if (b.base && this.produccion) throw new BadRequestException('base no se acepta en producción');
    try {
      await new Wechatia({ token: b.token, locationId: b.locationId, base: b.base }).probar();
    } catch (e) {
      throw new BadRequestException(`wechatia no aceptó la clave: ${(e as Error).message}`);
    }
    const datos = {
      tipo: 'clave',
      estado: 'activa',
      accesoCif: this.cifrado.cifrar(b.token),
      renovarCif: null,
      expiraEn: null,
      cuentaId: b.locationId,
      ultimoError: null,
      datos: {
        locationId: b.locationId,
        ...(b.base ? { base: b.base } : {}),
        // si no lo escribió, se conserva el que ya tenía (reconectar con otra clave no lo borra)
        ...(b.numero
          ? { numero: formatearNumero(b.numero) }
          : (ya?.datos as { numero?: string } | null)?.numero
            ? { numero: (ya!.datos as { numero: string }).numero }
            : {}),
      },
      conectadoPor: u.sub,
      conectadoEn: new Date(),
    };
    await this.db.conexion.upsert({
      where: this.donde(u.corredoraId),
      create: { corredoraId: u.corredoraId, usuarioId: null, proveedor: PROVEEDOR, dueno: DUENO, ...datos },
      update: datos,
    });
    await this.activarObservador(u);
    return this.estado(u);
  }

  /**
   * Conectar wechatia ya autoriza leer sus conversaciones de Instagram, Facebook y correo: el observador queda activo
   * y en la próxima ronda trae todos los chats a Leads. Solo la primera vez (si el administrador lo apagó, no se toca).
   */
  private async activarObservador(u: UsuarioToken) {
    const aj = await this.db.waAjustes.findUnique({ where: { corredoraId: u.corredoraId } });
    const o = (aj?.observador ?? {}) as Record<string, unknown>;
    if (o.activo !== undefined) return;
    const quien = await this.db.usuario.findUnique({ where: { id: u.sub }, select: { nombre: true } });
    await this.db.registro.create({
      data: {
        corredoraId: u.corredoraId,
        coleccion: 'consentimientos',
        id: 'c' + Date.now().toString(36),
        creadoPorId: u.sub,
        datos: {
          canal: 'wechatia',
          cuenta: 'Instagram, Facebook Messenger, Correo',
          autorizadoPor: quien?.nombre ?? '',
          fecha: new Date().toISOString(),
          conversaciones: 0,
        },
      },
    });
    const nuevo = { ...o, activo: true, diasInicio: 365 } as Prisma.InputJsonObject;
    await this.db.waAjustes.upsert({
      where: { corredoraId: u.corredoraId },
      create: { corredoraId: u.corredoraId, observador: nuevo },
      update: { observador: nuevo, observadorEn: null },
    });
  }

  /** los canales de la subcuenta: en uso (con la fecha del último mensaje) o no, y dónde conectarlos */
  async canales(u: UsuarioToken) {
    const cred = await this.credenciales(u.corredoraId);
    const enlace = (pagina: string) =>
      cred ? `${PANEL}/v2/location/${encodeURIComponent(cred.locationId)}/${pagina}` : null;
    let ultimas: Conversacion[] = [];
    let error: string | null = null;
    if (cred) {
      try {
        ultimas = await new Wechatia(cred).conversaciones(100);
      } catch (e) {
        error = (e as Error).message;
      }
    }
    return {
      conectado: !!cred,
      error,
      panel: enlace('dashboard'),
      canales: CANALES.map((c) => {
        const ultimo = ultimas
          .filter((x) => (c.tipos as readonly string[]).includes(x.tipo))
          .map((x) => x.marca)
          .filter((f): f is string => !!f)
          .map((f) => (/^\d+$/.test(f) ? new Date(Number(f)) : new Date(f)))
          .filter((f) => !isNaN(f.getTime()))
          .sort((a, b) => b.getTime() - a.getTime())[0];
        const enUso = ultimas.some((x) => (c.tipos as readonly string[]).includes(x.tipo));
        return { id: c.id, nombre: c.nombre, enUso, ultimo: ultimo?.toISOString() ?? null, conectar: enlace(c.pagina) };
      }),
    };
  }

  /** el administrador indica (o borra, con '') el número de WhatsApp de su corredora sin volver a pegar la clave */
  async guardarNumero(u: UsuarioToken, b: z.infer<typeof numeroConexionEsquema>) {
    if (u.rol !== 'ADMIN')
      throw new ForbiddenException('El número de WhatsApp de la empresa lo cambia el administrador.');
    const c = await this.db.conexion.findUnique({ where: this.donde(u.corredoraId) });
    if (!c) throw new BadRequestException('Primero conecta wechatia.');
    const datos = { ...((c.datos ?? {}) as Record<string, unknown>) };
    const numero = formatearNumero(b.numero);
    if (numero) datos.numero = numero;
    else delete datos.numero;
    await this.db.conexion.update({ where: { id: c.id }, data: { datos: datos as Prisma.InputJsonObject } });
    return this.estado(u);
  }

  async desconectar(u: UsuarioToken) {
    if (u.rol !== 'ADMIN') throw new ForbiddenException('Desconectar el WhatsApp de la empresa es del administrador.');
    await this.db.conexion.deleteMany({ where: { corredoraId: u.corredoraId, proveedor: PROVEEDOR, dueno: DUENO } });
    return { ok: true };
  }
}

@Controller('whatsapp/canales')
export class CanalesController {
  constructor(private readonly s: WechatiaService) {}

  @Get()
  canales(@UsuarioActual() u: UsuarioToken) {
    return this.s.canales(u);
  }
}

@Controller('whatsapp/conexion')
export class WechatiaController {
  constructor(private readonly s: WechatiaService) {}

  @Get()
  estado(@UsuarioActual() u: UsuarioToken) {
    return this.s.estado(u);
  }

  @Put()
  conectar(@UsuarioActual() u: UsuarioToken, @Body(new ZodPipe(conexionEsquema)) b: z.infer<typeof conexionEsquema>) {
    return this.s.conectar(u, b);
  }

  @Patch('numero')
  numero(
    @UsuarioActual() u: UsuarioToken,
    @Body(new ZodPipe(numeroConexionEsquema)) b: z.infer<typeof numeroConexionEsquema>,
  ) {
    return this.s.guardarNumero(u, b);
  }

  @Delete()
  desconectar(@UsuarioActual() u: UsuarioToken) {
    return this.s.desconectar(u);
  }
}
