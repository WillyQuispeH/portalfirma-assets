// Lleva a su lugar los eventos que entrega asset-channels (tabla eventos_canales), igual que el observador lo hace con
// lo que lee de wechatia: todo termina en Leads (una ficha por persona, con su conversación) y la app lo ve al instante.
//  · lead.recibido (Lead Ads)   → lead nuevo, o el mismo si ya existe ese teléfono o correo, con las respuestas del formulario;
//  · mensaje.recibido           → el mensaje en la conversación del lead (WhatsApp por teléfono; Messenger e Instagram por
//                                 la persona en esa cuenta); si no hay lead, se crea;
//  · mensaje.eco                → lo que respondió la corredora (desde Meta o desde el celular), solo si ya hay lead;
//  · conexion.actualizada       → aviso silencioso a los administradores para que Integraciones se recargue;
//  · mensaje.estado y whatsapp.cuenta → por ahora solo quedan guardados.
// Nunca responde nada por esos canales (eso vendrá con Sofía/Tomás sobre channels). Cada evento se procesa una vez;
// si falla, queda con su error y se reintenta hasta 5 veces.
/* eslint-disable @typescript-eslint/no-unsafe-assignment -- datos JSON del evento y del lead */
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { EventoCanal, Lead } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AlmacenamientoService } from '../archivos/almacenamiento.service';
import { LeadsWaService, type MensajeLead } from '../whatsapp/leads-wa';
import { LectorService } from '../whatsapp/lector';
import type { Conversacion, MensajeWa } from '../whatsapp/wechatia';
import { ChannelsHttp } from './channels-http';
import { horaChile, telNorm } from '../whatsapp/comun';

type J = Record<string, any>;
const CADA_MS = 3_000;
const LOTE = 50;
const INTENTOS = 5;

const CANAL_TXT: Record<string, string> = {
  whatsapp: 'WhatsApp',
  messenger: 'Facebook Messenger',
  instagram: 'Instagram',
};
/** origen del lead en Asset (chat | whatsapp | instagram | facebook | …) */
const ORIGEN: Record<string, string> = { whatsapp: 'whatsapp', messenger: 'facebook', instagram: 'instagram' };

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/3gpp': '3gp',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/amr': 'amr',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

/** la persona en una cuenta de Meta (Messenger/Instagram no dan teléfono): va en lead.convIds */
export const convMeta = (canal: string, cuentaId: string, persona: string) => `meta:${canal}:${cuentaId}:${persona}`;

/** nombres de campo de Lead Ads → lo que Asset entiende (Meta usa full_name, phone_number, email; a veces en español) */
export function camposLead(campos: Record<string, string> | null | undefined) {
  const c = campos ?? {};
  const buscar = (...re: RegExp[]) => {
    for (const [k, v] of Object.entries(c)) if (v && re.some((r) => r.test(k))) return String(v).trim();
    return '';
  };
  const nombre =
    buscar(/^full_?name$/i, /nombre_?completo/i) ||
    [buscar(/^first_?name$/i, /^nombre$/i), buscar(/^last_?name$/i, /^apellido/i)].filter(Boolean).join(' ');
  return {
    nombre,
    telefono: buscar(/phone/i, /tel[eé]fono/i, /celular/i, /whatsapp/i),
    email: buscar(/e-?mail/i, /correo/i).toLowerCase(),
  };
}

/** el texto del mensaje que deja el formulario en la conversación del lead */
export function textoFormulario(d: J) {
  // las respuestas en el orden del formulario (si vienen); si no, las de «campos»
  const pares: [string, string][] = Array.isArray(d.respuestas)
    ? (d.respuestas as { campo?: string; valor?: string }[]).map((r) => [String(r.campo ?? ''), String(r.valor ?? '')])
    : Object.entries((d.campos ?? {}) as Record<string, string>);
  const lineas = pares
    .filter(([, v]) => v)
    .map(([k, v]) => `• ${k.replace(/_/g, ' ')}: ${v}`);
  const de = [d.anuncio && `anuncio «${d.anuncio}»`, d.campana && `campaña «${d.campana}»`].filter(Boolean).join(', ');
  return [`📋 Formulario de Facebook${de ? ` (${de})` : ''}`, ...lineas].join('\n') || '📋 Formulario de Facebook';
}

@Injectable()
export class ProcesarCanalesService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Canales');
  private reloj?: NodeJS.Timeout;
  private ocupado = false;

  constructor(
    private readonly db: PrismaService,
    private readonly leads: LeadsWaService,
    private readonly lector: LectorService,
    private readonly http: ChannelsHttp,
    private readonly r2: AlmacenamientoService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.reloj = setInterval(() => void this.vuelta(), CADA_MS);
  }

  onModuleDestroy() {
    if (this.reloj) clearInterval(this.reloj);
  }

  /** procesa los eventos pendientes (también se llama al recibir uno, para no esperar la vuelta) */
  async vuelta() {
    if (this.ocupado) return;
    this.ocupado = true;
    try {
      const pendientes = await this.db.eventoCanal.findMany({
        where: { procesadoEn: null, intentos: { lt: INTENTOS } },
        orderBy: { creadoEn: 'asc' },
        take: LOTE,
      });
      // cada evento se toma con un candado de fila (FOR UPDATE SKIP LOCKED): si corren dos API, solo una lo procesa y nunca
      // se responde dos veces; si el proceso muere a medias, el candado se suelta y el evento se reintenta
      for (const ev of pendientes)
        await this.db.$transaction(
          async (tx) => {
            const f = await tx.$queryRaw<{ id: string }[]>`
              SELECT id FROM eventos_canales WHERE id = ${ev.id}::uuid AND procesado_en IS NULL FOR UPDATE SKIP LOCKED`;
            if (f.length) await this.procesar(ev, tx);
          },
          { maxWait: 5_000, timeout: 240_000 },
        );
    } catch (e) {
      this.log.error(`vuelta: ${(e as Error).message}`);
    } finally {
      this.ocupado = false;
    }
  }

  /** `bd`: la transacción que tiene el candado del evento (sus cambios se hacen por ella para no bloquearse a sí misma) */
  async procesar(ev: EventoCanal, bd: Pick<PrismaService, 'eventoCanal' | 'corredora'> = this.db) {
    try {
      const d = (ev.datos ?? {}) as J;
      // mientras la corredora siga con wechatia, lo que llegue por channels no se lleva a Leads (se duplicaría con el lector)
      if (ev.tipo !== 'conexion.actualizada') {
        const c = await bd.corredora.findUnique({ where: { id: ev.corredoraId }, select: { mensajeria: true } });
        if (c?.mensajeria !== 'CANALES') {
          await bd.eventoCanal.update({
            where: { id: ev.id },
            data: { procesadoEn: new Date(), error: 'Ignorado: la corredora usa wechatia.' },
          });
          return;
        }
      }
      if (ev.tipo === 'lead.recibido') await this.leadAds(ev.corredoraId, d);
      else if (ev.tipo === 'mensaje.recibido') await this.mensaje(ev.corredoraId, d, false);
      else if (ev.tipo === 'mensaje.eco') await this.mensaje(ev.corredoraId, d, true);
      else if (ev.tipo === 'conexion.actualizada') await this.avisarAdmins(ev.corredoraId, 'canales_meta', d);
      await bd.eventoCanal.update({ where: { id: ev.id }, data: { procesadoEn: new Date(), error: null } });
    } catch (e) {
      this.log.warn(`evento ${ev.tipo} ${ev.id}: ${(e as Error).message}`);
      await bd.eventoCanal.update({
        where: { id: ev.id },
        data: { intentos: { increment: 1 }, error: (e as Error).message.slice(0, 500) },
      });
    }
  }

  // ---------------------------------------------------------------- Lead Ads
  private async leadAds(corredoraId: string, d: J) {
    const k = 'mlead' + String(d.leadId);
    // el mismo lead de Meta ya está anotado (Meta lo avisó dos veces)
    if (await this.db.leadMensaje.findFirst({ where: { corredoraId, k }, select: { id: true } })) return;
    const c = camposLead(d.campos);
    let l = await this.buscar(corredoraId, { telefono: c.telefono, email: c.email });
    const historial = {
      fecha: new Date().toISOString(),
      texto: `Llegó por un formulario de Facebook${d.anuncio ? ` (anuncio «${d.anuncio}»)` : ''}`,
      tipo: 'canal',
    };
    const leadAds = {
      leadId: String(d.leadId),
      formularioId: d.formularioId ?? null,
      anuncio: d.anuncio ?? null,
      campana: d.campana ?? null,
      campos: d.campos ?? null,
      respuestas: d.respuestas ?? null,
    };
    if (!l) {
      l = await this.leads.crear(corredoraId, {
        nombre: c.nombre,
        telefono: c.telefono,
        email: c.email,
        origen: 'facebook',
        canal: { canal: 'facebook_leads', leadId: String(d.leadId), formularioId: d.formularioId ?? '' },
        datos: { chatCon: c.nombre || c.telefono || c.email || 'Lead de Facebook', historial: [historial], leadAds },
      });
    } else {
      l =
        (await this.leads.cambiar(l.id, (x) => {
          x.historial = [...(x.historial || []), historial];
          x.leadAds = leadAds;
          if (!x.email && c.email) x.email = c.email;
          return { datos: x };
        })) ?? l;
    }
    await this.leads.anotar(l, [
      {
        k,
        fecha: horaChile(d.fecha ? new Date(d.fecha) : new Date()),
        de: 'cliente',
        autor: c.nombre || 'Lead de Facebook',
        texto: textoFormulario(d),
        datos: { canal: 'facebook_leads', leadId: String(d.leadId) },
      },
    ]);
  }

  // ---------------------------------------------------------------- mensajes
  private async mensaje(corredoraId: string, d: J, eco: boolean) {
    const canal = String(d.canal ?? '');
    if (!CANAL_TXT[canal] || !d.id) return;
    // lo que escribe una persona por WhatsApp pasa por el mismo orden que con wechatia: código de vinculación, ejecutivo,
    // asistentes (Sofía, Tomás, postventa…) y, si nadie lo atiende, su lead. Messenger e Instagram y los ecos siguen a Leads.
    if (canal === 'whatsapp' && !eco && d.de) return this.whatsappEntrante(corredoraId, d);
    const whatsapp = canal === 'whatsapp';
    // con quién es la conversación: el cliente escribe (de) o la corredora le responde (para)
    const persona = String((eco ? d.para : d.de) ?? '');
    if (!persona) return;
    const conv = whatsapp ? null : convMeta(canal, String(d.cuentaId ?? ''), persona);
    let l = await this.buscar(corredoraId, whatsapp ? { telefono: persona } : { conv: conv! });
    if (!l) {
      if (eco) return; // lo que responde la corredora no crea leads
      const nombre = String(d.nombre ?? '');
      l = await this.leads.crear(corredoraId, {
        nombre,
        telefono: whatsapp ? persona : '',
        origen: ORIGEN[canal],
        // el escritorio y el puente responden por el canal «instagram» / «facebook» con su contactId (aquí, la conversación
        // `meta:…`, que es lo que ClienteCanales entiende para contestar por Messenger o Instagram)
        canal: {
          canal: canal === 'messenger' ? 'facebook' : canal,
          conv: conv ?? `meta:whatsapp:${String(d.numeroId ?? '')}:${persona}`,
          contactId: conv ?? '',
          cuenta: d.cuentaId ?? d.numeroId ?? '',
          ...(d.usuario ? { usuario: String(d.usuario) } : {}),
        },
        datos: {
          chatCon: nombre || (whatsapp ? persona : `Cliente de ${CANAL_TXT[canal]}`),
          historial: [{ fecha: new Date().toISOString(), texto: `Llegó por ${CANAL_TXT[canal]}`, tipo: 'canal' }],
        },
      });
    } else if (!eco && d.nombre && !String(this.leads.datos(l).nombre ?? '').trim()) {
      // el lead llegó cuando Meta aún no daba el nombre (o no estaba la conexión): se completa con el de ahora
      const nom = String(d.nombre).slice(0, 120);
      l = (await this.leads.cambiar(l.id, (x) => { x.nombre = nom; x.chatCon = nom; return { datos: x }; })) ?? l;
    }
    if (conv && !l.convIds.includes(conv)) {
      l = (await this.leads.cambiar(l.id, (x, act) => ({ datos: x, cols: { convIds: [...act.convIds, conv] } }))) ?? l;
    }
    const x = this.leads.datos(l);
    const adjuntos: { tipo?: string; url?: string | null; mediaId?: string }[] = [
      ...(Array.isArray(d.adjuntos) ? d.adjuntos : []),
      ...(d.adjunto ? [d.adjunto] : []),
    ];
    const foto = adjuntos.find((a) => a.url && (a.tipo === 'image' || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(a.url)));
    let texto = String(d.texto ?? '');
    const otros = adjuntos.filter((a) => a !== foto);
    if (otros.length)
      texto = [
        texto,
        ...otros.map((a) => (a.url ? `📎 ${a.url}` : `📎 ${a.tipo ?? 'archivo'} (en ${CANAL_TXT[canal]})`)),
      ]
        .filter(Boolean)
        .join('\n');
    // el eco de lo que Asset mismo envió (puente.ts lo anota como «wc<id>», con el mismo id de Meta): se usa la MISMA clave para
    // que no quede dos veces, y se le quita la firma «*Nombre* (corredor):» que Asset le pone al cliente
    let autor = eco ? 'Corredora' : x.nombre || x.chatCon || 'Cliente';
    if (eco) {
      const f = /^\*([^*\n]{1,80})\*\s*\(corredor\):\s*\n?/.exec(texto);
      if (f) {
        autor = f[1];
        texto = texto.slice(f[0].length);
      }
    }
    const m: MensajeLead = {
      k: (eco ? 'wc' : 'mm') + String(d.id),
      fecha: horaChile(d.fecha ? new Date(d.fecha) : new Date()),
      de: eco ? 'broker' : 'cliente',
      autor,
      texto: texto.slice(0, 6000),
      ...(foto?.url ? { tipo: 'imagen', mediaUrl: foto.url } : {}),
      datos: { canal, meta: true },
    };
    if (m.texto.trim() || m.mediaUrl) await this.leads.anotar(l, [m]);
  }

  /** un WhatsApp recibido → el reparto del lector (con el archivo, si trae, guardado en R2) */
  private async whatsappEntrante(corredoraId: string, d: J) {
    const de = String(d.de).replace(/\D/g, '');
    const tel = '+' + de;
    const adjuntos = await this.archivoRecibido(corredoraId, d.adjunto as J | null | undefined);
    const cv: Conversacion = {
      id: `wa:${de}`,
      contactId: tel, // para responder: el celular (ver canales/cliente-canales.ts)
      telefono: tel,
      nombre: String(d.nombre ?? ''),
      email: '',
      usuario: '',
      tipo: 'TYPE_WHATSAPP',
      marca: null,
      asignado: null,
    };
    const m: MensajeWa = {
      id: String(d.id),
      direccion: 'entrante',
      texto: String(d.texto ?? ''),
      adjuntos,
      fecha: d.fecha ? String(d.fecha) : new Date().toISOString(),
      usuarioId: null,
      origen: 'channels',
      tipo: 'TYPE_WHATSAPP',
      asunto: '',
      respondeA: d.respondeA ? String(d.respondeA) : null,
      altId: String(d.id), // el wamid: así lo citan al responder
      de,
      para: String(d.numero ?? '').replace(/\D/g, ''),
    };
    if (!m.texto.trim() && !m.adjuntos.length) return; // reacciones, ubicaciones sin texto…
    await this.lector.entrante(corredoraId, cv, m);
  }

  /** el archivo que mandó la persona: se baja de Meta (por channels) y queda en R2; devuelve su enlace */
  private async archivoRecibido(corredoraId: string, a: J | null | undefined): Promise<string[]> {
    if (!a?.mediaId) return [];
    const f = await this.http.media(corredoraId, String(a.mediaId));
    if (!f) {
      this.log.warn(`no se pudo bajar el archivo ${String(a.mediaId)} de ${corredoraId}`);
      return [];
    }
    const tipo = String(a.mime || f.tipo).split(';')[0].trim();
    const ext = EXT[tipo] ?? (/\.([a-z0-9]{2,5})$/i.exec(String(a.nombre ?? ''))?.[1] ?? 'bin').toLowerCase();
    const clave = `c/${corredoraId}/wa/${String(a.mediaId).replace(/[^\w-]/g, '')}.${ext}`;
    await this.r2.subir(clave, f.datos, tipo);
    return [await this.r2.urlDescarga(clave, String(a.nombre ?? `archivo.${ext}`), 3600)];
  }

  /** el lead vivo de esa persona: por su conversación en Meta, su teléfono o su correo */
  private async buscar(
    corredoraId: string,
    o: { conv?: string; telefono?: string; email?: string },
  ): Promise<Lead | null> {
    const t = telNorm(o.telefono);
    const email = (o.email ?? '').trim().toLowerCase();
    const OR = [
      ...(o.conv ? [{ convIds: { has: o.conv } }] : []),
      ...(t ? [{ telefonoNorm: t }] : []),
      ...(email.includes('@') ? [{ email }] : []),
    ];
    if (!OR.length) return null;
    return this.db.lead.findFirst({ where: { corredoraId, eliminadoEn: null, OR }, orderBy: { creadoEn: 'asc' } });
  }

  private async avisarAdmins(corredoraId: string, tipo: string, datos: J) {
    const admins = await this.db.usuario.findMany({
      where: { corredoraId, activo: true, rol: 'ADMIN' },
      select: { id: true },
    });
    if (admins.length)
      await this.db.aviso.createMany({
        data: admins.map((a) => ({ corredoraId, usuarioId: a.id, tipo, texto: '', datos })),
      });
  }
}
