// El equipo del ejecutivo (Pedro · Captación, Juanita · Documentos, Diego · Seguimiento, Fernanda · Leads) vive en el SERVIDOR y atiende
// siempre, con el Asset del corredor abierto o cerrado: la lógica de negocio está una sola vez aquí y la app de escritorio es la parte visual.
// Sus herramientas están en ./herramientas (negocios, propiedades, documentos y firmas); aquí quedan las de consulta.
// Lee texto, notas de voz y archivos (PDF, fotos, chat exportado), con los permisos del usuario (el corredor ve lo suyo; el administrador,
// todo; los datos del propietario solo en las propiedades que captó o si es administrador). La cola (wa_entrantes) es solo el respaldo
// si la IA no está disponible.
// Cada personaje lleva su propia conversación (wa_vinculos.datos.hilos), como en la app.
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-base-to-string --
   los datos de leads, negocios y eventos son JSON de la app y se leen campo a campo */
import { Injectable, Logger } from '@nestjs/common';
import { Prisma, type WaFallo, type WaVinculo } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { ActividadService } from '../comun/actividad.service';
import { TranscripcionService } from '../ia/transcripcion';
import { OrdenVisitaService } from './orden-visita';
import { normalizar } from '../comun/texto';
import { IaService, type HerramientaIa, type TurnoIa } from './ia';
import { EnviadosService } from './enviados';
import type { Conversacion, MensajeWa, Wechatia } from './wechatia';
import { contexto, diaSemana, firma, hoy, nombresAsistentes, norm, sumarDias } from './comun';
import { HerramientasRegistro } from './herramientas/registro';
import type { AdjuntoRecibido } from './herramientas/tipos';

type TPersona = 'pedro' | 'juanita' | 'diego' | 'fernanda';
const PERSONAS: Record<TPersona, { nombre: string; area: string; foco: string }> = {
  pedro: { nombre: 'Pedro', area: 'Captación', foco: 'la cartera: propiedades, sus datos, captaciones y propietarios' },
  juanita: { nombre: 'Juanita', area: 'Documentos', foco: 'los documentos y las firmas en curso' },
  diego: {
    nombre: 'Diego',
    area: 'Seguimiento',
    foco: 'los negocios (ventas y arriendos), sus etapas, la agenda y las visitas',
  },
  fernanda: {
    nombre: 'Fernanda',
    area: 'Leads',
    foco: 'los leads: quién escribió, qué busca, en qué quedó y qué sigue',
  },
};
const ES_AUDIO = /\.(ogg|oga|opus|mp3|m4a|amr|aac|wav|webm)(\?|$)|audio/i;

/** turnos que se guardan por personaje */
const MAX_TURNOS = 16;
/** mensajes del corredor que quedaron sin respuesta del servidor (a la espera de su Asset) */
const MAX_SIN_RESPONDER = 30;
interface SinResponder {
  t: string;
  texto: string;
}
interface DatosEquipo {
  persona?: string;
  hilos?: Record<string, TurnoIa[]>;
  nombre?: string;
  sinResponder?: SinResponder[];
}
/** turnos seguidos del mismo lado se juntan en uno (la IA espera usuario y asistente alternados) */
const juntar = (l: TurnoIa[]) =>
  l.reduce<TurnoIa[]>((a, x) => {
    const u = a[a.length - 1];
    if (u && u.role === x.role) u.content = `${u.content}\n\n${x.content}`;
    else a.push({ ...x });
    return a;
  }, []);
/** «reiniciar», «/reset», «empezar de nuevo», «nueva conversación»…: borra lo conversado y parte de cero (solo si es todo el mensaje) */
const REINICIAR =
  /^(\/(reiniciar|reinicia|reset|resetear|nuevo|nueva)|(reiniciar|reinicia|reset|resetear)( (el |la )?(chat|conversacion))?|(empezar|empecemos|partir|partamos|comenzar) de nuevo|(borrar|limpiar) (el |la )?(chat|conversacion)|nueva conversacion)$/;

interface Ctx {
  corredoraId: string;
  usuarioId: string;
  nombre: string;
  admin: boolean;
  /** lo que escribió (o dijo) el corredor en este turno */
  texto: string;
  /** los archivos que mandó en este turno */
  adjuntos: AdjuntoRecibido[];
}

const HERRAMIENTAS: HerramientaIa[] = [
  {
    name: 'resumen',
    description:
      'El día del corredor: cuántas propiedades, negocios abiertos por etapa, leads por estado, la agenda de hoy y las firmas en curso. Úsala para «¿cómo va todo?», «¿qué tengo hoy?».',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'buscar_propiedades',
    description: 'Busca en la cartera por texto (código, dirección, comuna, título) y filtros. Devuelve hasta 10.',
    input_schema: {
      type: 'object',
      properties: {
        texto: { type: 'string' },
        operacion: { type: 'string', enum: ['venta', 'arriendo'] },
        comuna: { type: 'string' },
        dormitorios_min: { type: 'number' },
      },
    },
  },
  {
    name: 'ver_propiedad',
    description:
      'La ficha de una propiedad por su código (CV-9001) o id: datos, precios, estado, negocios, próximas visitas, cuántas fotos tiene y (si corresponde) las personas ligadas con su rol (propietario, interesado, comprador…).',
    input_schema: { type: 'object', properties: { codigo: { type: 'string' } }, required: ['codigo'] },
  },
  {
    name: 'buscar_personas',
    description:
      'Busca personas del CRM por nombre, RUT, correo o teléfono; vienen las más recientes primero y con su fecha de registro (sin texto, devuelve las últimas registradas: sirve para «el último interesado»).',
    input_schema: { type: 'object', properties: { texto: { type: 'string' } }, required: [] },
  },
  {
    name: 'negocios',
    description:
      'Los negocios (ventas y arriendos) abiertos, con su etapa, propiedad, cliente y próxima fecha. Filtra por texto (código, cliente) si se da.',
    input_schema: { type: 'object', properties: { texto: { type: 'string' }, incluir_cerrados: { type: 'boolean' } } },
  },
  {
    name: 'leads',
    description:
      'Los leads: filtro abiertos | nuevos | seguimiento (sin respuesta o con la acción vencida) | visita, y texto opcional (nombre, teléfono, comuna).',
    input_schema: {
      type: 'object',
      properties: {
        filtro: { type: 'string', enum: ['abiertos', 'nuevos', 'seguimiento', 'visita', 'todos'] },
        texto: { type: 'string' },
      },
    },
  },
  {
    name: 'ver_lead',
    description:
      'Un lead (por nombre o teléfono): qué busca, su estado, la próxima acción y los últimos mensajes de su conversación.',
    input_schema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
  },
  {
    name: 'agenda',
    description: 'La agenda entre dos fechas (AAAA-MM-DD; por defecto, de hoy a 7 días).',
    input_schema: { type: 'object', properties: { desde: { type: 'string' }, hasta: { type: 'string' } } },
  },
  {
    name: 'orden_visita',
    description:
      'Prepara y envía a firmar la ORDEN DE VISITA de una propiedad (documento que firma el visitante). SIEMPRE en dos pasos: 1) llámala SIN confirmado: arma el documento y devuelve los datos que llevaría, sin enviar ni cobrar; muéstraselos al corredor. 2) Solo cuando el corredor responda que sí, llámala de nuevo con confirmado: true y EXACTAMENTE los mismos datos. ANTES de preparar, pregúntale al corredor «¿Incluyo la dirección de la propiedad en la orden de visita?» y pasa su respuesta en incluir_direccion (sin ella el servidor no prepara nada). El servidor rechaza el envío si no hubo ese paso previo o si el corredor no confirmó. Si el visitante no está en el CRM necesita nombre completo y RUT; siempre necesita su correo.',
    input_schema: {
      type: 'object',
      properties: {
        codigo_propiedad: { type: 'string', description: 'por ejemplo PF-1001' },
        visitante: { type: 'string', description: 'nombre completo, RUT o id de una persona del CRM' },
        rut: { type: 'string', description: 'RUT del visitante si no está en el CRM' },
        email: { type: 'string', description: 'correo del visitante (recibe el enlace para firmar)' },
        telefono: { type: 'string' },
        fecha: { type: 'string', description: 'fecha de la visita AAAA-MM-DD' },
        hora: { type: 'string', description: 'HH:MM' },
        operacion: { type: 'string', enum: ['venta', 'arriendo'] },
        incluir_direccion: {
          type: 'boolean',
          description:
            'true: el documento lleva la dirección de la propiedad; false: solo el tipo y la comuna. Lo decide el corredor: pregúntaselo, no lo supongas',
        },
        confirmado: { type: 'boolean', description: 'true solo después de que el corredor dijo que sí' },
      },
      required: ['codigo_propiedad', 'visitante'],
    },
  },
  {
    name: 'firmas',
    description:
      'Los documentos enviados a firmar: quién falta por firmar y cuáles están listos. Por defecto, los que están en curso.',
    input_schema: { type: 'object', properties: { todas: { type: 'boolean' } } },
  },
  {
    name: 'dejar_para_asset',
    description:
      'Solo para algo que NINGUNA otra herramienta puede hacer (por ejemplo Google Drive): deja el pedido en la cola y su Asset lo hace apenas se abra. Antes de usarla, revisa que de verdad no exista una herramienta para eso.',
    input_schema: { type: 'object', properties: { pedido: { type: 'string' } }, required: ['pedido'] },
  },
];

const fecha = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const pesos = (n: unknown, m?: string | null) =>
  n == null ? null : `${m === 'UF' ? 'UF ' : '$'}${Number(n).toLocaleString('es-CL')}`;

@Injectable()
export class EquipoService {
  private readonly log = new Logger('Equipo');
  constructor(
    private readonly db: PrismaService,
    private readonly ia: IaService,
    private readonly enviados: EnviadosService,
    private readonly actividad: ActividadService,
    private readonly transcripcion: TranscripcionService,
    private readonly ordenVisita: OrdenVisitaService,
    private readonly registro: HerramientasRegistro,
  ) {}

  /** transcribe los audios de los mensajes; lo que no se pueda transcribir queda para su Asset (cola) como antes */
  private async escuchar(corredoraId: string, nuevos: MensajeWa[]) {
    const textos: string[] = [];
    const avisos: string[] = [];
    for (const m of nuevos)
      for (const url of m.adjuntos.filter((u) => ES_AUDIO.test(u))) {
        try {
          const r = await this.transcripcion.transcribirUrl(corredoraId, url, 'whatsapp-corredor');
          if (r.texto) textos.push(r.texto);
          avisos.push(...r.avisos);
        } catch (e) {
          this.log.warn(`audio sin transcribir: ${(e as Error).message}`);
        }
      }
    return { textos, avisos: [...new Set(avisos)] };
  }

  /** baja los archivos que no son audio (PDF, fotos, chat exportado…) para que las herramientas los lean */
  private async descargar(nuevos: MensajeWa[]): Promise<AdjuntoRecibido[]> {
    const out: AdjuntoRecibido[] = [];
    for (const m of nuevos)
      for (const url of m.adjuntos.filter((u) => !ES_AUDIO.test(u))) {
        try {
          const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
          if (!r.ok) throw new Error(`respondió ${r.status}`);
          const bytes = Buffer.from(await r.arrayBuffer());
          if (!bytes.length || bytes.length > 25 * 1024 * 1024) continue;
          const mime =
            (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() || 'application/octet-stream';
          const nombre = decodeURIComponent((url.split('?')[0].split('/').pop() || 'archivo').slice(-80)) || 'archivo';
          out.push({ nombre, mime, bytes });
        } catch (e) {
          this.log.warn(`adjunto sin descargar: ${(e as Error).message}`);
        }
      }
    return out;
  }

  /** a quién le habla: el personaje que nombra («Juanita, …», «mis documentos Juanita»; si nombra varios, el primero),
   *  o el de la última vez (Pedro si es la primera) */
  private personaDe(texto: string, previa: unknown, corredoraId?: string): TPersona {
    const t = norm(texto);
    let mejor: { id: TPersona; en: number } | null = null;
    for (const id of Object.keys(PERSONAS) as TPersona[]) {
      // se le puede hablar por su nombre de siempre o por el que le puso la corredora (Configuración › Asistentes)
      const propio = corredoraId
        ? norm(nombresAsistentes.get(corredoraId)?.[id] ?? '')
            .replace(/[^a-z0-9 ]/g, '')
            .trim()
        : '';
      for (const nombre of propio ? [id, propio] : [id]) {
        const m = new RegExp(`(^|[^a-z])${nombre}([^a-z]|$)`).exec(t);
        if (m && (!mejor || m.index < mejor.en)) mejor = { id, en: m.index };
      }
    }
    if (mejor) return mejor.id;
    return previa && (previa as string) in PERSONAS ? (previa as TPersona) : 'pedro';
  }

  /** atiende lo que escribió el ejecutivo con su Asset cerrado; devuelve false si no pudo (la IA no está) */
  async atender(wa: Wechatia, v: WaVinculo, cv: Conversacion, nuevos: MensajeWa[]) {
    const escrito = nuevos
      .map((m) => m.texto.trim())
      .filter(Boolean)
      .join('\n');
    const conAdjuntos = nuevos.some((m) => m.adjuntos.length);
    // los audios (notas de voz) se transcriben aquí, aun con su Asset cerrado; el resto de los archivos los ve su Asset
    const { textos: dichos, avisos: avisosAudio } = await this.escuchar(v.corredoraId, nuevos);
    const archivos = await this.descargar(nuevos);
    const aviso = archivos.length
      ? `[El corredor adjuntó ${archivos.length === 1 ? 'un archivo' : archivos.length + ' archivos'}: ${archivos.map((a) => `${a.nombre} (${a.mime})`).join(', ')}. Las herramientas lo reciben solas.]`
      : '';
    const texto = [escrito, ...dichos, aviso].filter(Boolean).join('\n');
    const datos = (v.datos ?? {}) as DatosEquipo;
    const persona = this.personaDe(texto, datos.persona, v.corredoraId);
    const p = {
      ...PERSONAS[persona],
      nombre: nombresAsistentes.get(v.corredoraId)?.[persona] || PERSONAS[persona].nombre,
    };
    // lo que se entendió del audio (para que lo corrija si el ruido jugó una mala pasada) va en el MISMO mensaje de la respuesta,
    // justo bajo la firma, para no llenar el chat de mensajes sueltos
    let eco = dichos.length
      ? `🎙️ _Entendí: «${dichos.join(' ').slice(0, 1200)}»_${avisosAudio
          .map(
            (x) => `
⚠️ ${x}`,
          )
          .join('')}`
      : '';
    const enviar = async (t: string) => {
      if (!cv.contactId) return;
      const cuerpo = eco
        ? `${eco}

${t}`
        : t;
      eco = '';
      const r = await wa.enviarAContacto(
        cv.contactId,
        `${firma(persona, v.corredoraId)}
${cuerpo}`.slice(0, 3500),
      );
      await this.enviados.registrar(v.corredoraId, cv.telefono, {
        messageId: r.messageId,
        texto: cuerpo,
        enHilo: false,
      });
    };
    // si no se va a responder desde aquí (queda para su Asset), lo entendido igual se le muestra solo
    const soltarEco = async () => {
      if (!eco || !cv.contactId) return;
      const e = eco;
      eco = '';
      const r = await wa.enviarAContacto(cv.contactId, e);
      await this.enviados.registrar(v.corredoraId, cv.telefono, { messageId: r.messageId, texto: e, enHilo: false });
    };
    // un audio o archivo que no se pudo abrir: se lo decimos (antes quedaba para el escritorio)
    if (!texto && conAdjuntos) {
      await enviar('No pude abrir lo que mandaste. ¿Me lo envías de nuevo o me dices qué es?');
      return true;
    }
    if (!texto) return true;
    // reiniciar la conversación: se olvida todo lo hablado con los asistentes y se parte de cero
    if (
      REINICIAR.test(
        norm(texto)
          .replace(/[¿?¡!.,]/g, '')
          .trim(),
      )
    ) {
      await this.db.waVinculo.update({
        where: { usuarioId: v.usuarioId },
        data: { datos: { ...datos, persona: undefined, hilos: {}, sinResponder: [] } },
      });
      await enviar('Listo, empezamos de cero: ya no recuerdo lo que veníamos hablando. ¿En qué te ayudo?');
      return true;
    }
    if (!(await this.ia.disponible(v.corredoraId))) return soltarEco().then(() => false);

    const u = await this.db.usuario.findUnique({ where: { id: v.usuarioId } });
    if (!u) return soltarEco().then(() => false);
    const c: Ctx = {
      corredoraId: v.corredoraId,
      usuarioId: u.id,
      nombre: u.nombre,
      admin: u.rol === 'ADMIN',
      texto,
      adjuntos: archivos,
    };
    const nota = avisosAudio.length
      ? `\n\n[Aviso de la transcripción del audio: ${avisosAudio.join(' ')} No guardes ese dato sin que lo confirme.]`
      : '';
    // lo que escribió antes y quedó sin respuesta (el servidor no pudo y su Asset no contestó) va junto con lo de ahora
    const previos = datos.sinResponder ?? [];
    const hilo = juntar([
      ...(datos.hilos?.[persona] ?? []),
      ...previos.map((x) => ({ role: 'user' as const, content: x.texto })),
      { role: 'user' as const, content: texto + nota },
    ]).slice(-MAX_TURNOS);
    while (hilo.length && hilo[0].role !== 'user') hilo.shift();
    const sistema = [
      `Eres ${p.nombre}, del área de ${p.area} del equipo de PortalFirma Asset (CRM inmobiliario chileno). Trabajas para ${u.nombre}, corredor${c.admin ? ' y administrador' : ''} de la corredora, y le respondes por WhatsApp. Tu foco: ${p.foco}, pero ayudas con lo que te pida usando las herramientas.`,
      contexto(),
      'Tú administras todo desde el servidor, aunque el corredor esté en terreno y su computador esté apagado: propiedades, personas, leads, agenda, negocios de venta y arriendo con todos sus pasos (tareas, etapas, pagos y comprobantes, aceptación, evaluación, contrato, postarriendo), documentos y firmas, portales. Usa siempre la herramienta que corresponda; no le pidas que abra Asset. Lo que cobra, publica fuera, envía a firmar, cierra o borra se hace en DOS pasos: primero la herramienta SIN confirmado para armar y mostrarle un resumen corto, y solo cuando el corredor responda que sí, de nuevo con confirmado: true; nunca lo hagas sin su sí. Pregunta SOLO lo que falte: si el dato ya está en el CRM, en el mensaje o en el archivo que mandó (PDF, foto, chat exportado), no lo vuelvas a pedir. dejar_para_asset es solo para algo que de verdad no tenga herramienta.',
      'REGLA DE NEGOCIOS: todo negocio tiene siempre una propiedad y un interesado (comprador en venta, arrendatario en arriendo) y un código NG-XXX. Si el corredor te pide algo de un negocio y no lo nombró o hay más de uno posible, pregúntale SIEMPRE a cuál (por su código NG-XXX); si falta la propiedad o el interesado, dilo y pídele el dato; nunca lo supongas. Un comprobante de pago (PDF o foto) que te manda se lee con la herramienta de comprobantes: pregunta a qué negocio va, pide solo lo que el comprobante no trae y confirma con SÍ antes de registrarlo.',
      'LO QUE NUNCA LE DICES AL CORREDOR: no menciones «Portalfirma» (di «la firma electrónica» o «Asset»), ni saldo, cobros, pagos o costos de enviar a firmar; ni los valores «estándar» o por defecto (exclusividad, portales, comisión): solo cuéntale lo que él pidió o lo que falta. Los enlaces van tal como te los entrega la herramienta (cortos): nunca los alargues ni los modifiques.',
      'MANDATOS (venta y arriendo): los datos mínimos son la dirección y la comuna de la propiedad y los datos del dueño (nombre, RUT y correo). Con eso lo armas; NO pidas precio, rol, superficies, exclusividad, comisión ni otras condiciones salvo que el corredor las mencione. Sé inteligente: si el corredor da la dirección y el dueño, pásalos TAL CUAL a preparar_mandato (direccion, comuna, unidad, propietario) y la herramienta busca la propiedad y a la persona y, si no existen, las crea sola; NUNCA preguntes «¿creo la ficha?» ni «¿lo agrego al CRM?», y no ofrezcas propiedades de otra comuna como si fueran la misma. Tipo: con N.º de departamento es un departamento. Pregunta SOLO un RUT válido o el correo del dueño cuando falten, todo en un solo mensaje.',
      'DOCUMENTOS EN FIRMA: el corredor puede pedirte el estado de una operación (seguimiento_firma), reenviar el enlace de firma a quien falta (reenviar_firma, en dos pasos) y el documento original, firmado o legalizado (documento_de_firma: le doy el enlace del PDF). Si no sabe qué puede pedir, usa que_puedo_pedir_de_firmas. Si manda un PDF y pide enviarlo a firmar, usa enviar_pdf_a_firmar (dos pasos): lee quién firma y, si el documento es de un tipo configurado por la corredora, la firma y el trámite salen solos (no los preguntes); al final, si no era un tipo conocido, pregunta si guarda esa configuración (guardar_tipo_documento) y no insistas.',
      'Fotos de una propiedad: el corredor puede mandarlas a este mismo chat con el código en el mensaje (por ejemplo «PF-1001») y se agregan solas a la ficha, aun con Asset cerrado. Nunca digas que no puedes recibir fotos.',
      'Responde corto y claro, como en WhatsApp: frases breves, listas con «•», *negrita* con asteriscos simples, sin títulos ni tablas. Usa siempre las herramientas antes de afirmar datos; nunca inventes. Fechas como «lunes 10/11». Trátalo de tú.',
    ].join('\n\n');
    let respuesta = '';
    try {
      respuesta = await this.ia.conversar({
        corredoraId: v.corredoraId,
        usuarioId: v.usuarioId,
        uso: 'equipo',
        sistema,
        historial: hilo,
        herramientas: [...HERRAMIENTAS, ...this.registro.todas()],
        ejecutar: (n, a) =>
          this.ejecutarAnotando(c, v, n, a, {
            persona,
            hilo,
            texto: [escrito, ...dichos].filter(Boolean).join('\n'),
            adjuntos: nuevos.flatMap((m) => m.adjuntos).filter((u) => !ES_AUDIO.test(u)),
          }),
        vueltas: 10,
      });
    } catch (e) {
      this.log.warn(`equipo (${persona}): ${(e as Error).message}`);
      return soltarEco().then(() => false);
    }
    if (!respuesta.trim()) respuesta = 'No pude resolverlo ahora. Lo veo apenas abras Asset.';
    await enviar(respuesta);
    // se relee: mientras la IA pensaba, su Asset pudo anotar algo en el vínculo
    const fresco = ((await this.db.waVinculo.findUnique({ where: { usuarioId: v.usuarioId } }))?.datos ??
      datos) as DatosEquipo;
    const hilos = {
      ...(fresco.hilos ?? {}),
      [persona]: [...hilo, { role: 'assistant' as const, content: respuesta }].slice(-MAX_TURNOS),
    };
    const usados = new Set(previos.map((x) => x.t));
    await this.db.waVinculo.update({
      where: { usuarioId: v.usuarioId },
      data: {
        datos: {
          ...fresco,
          persona,
          hilos,
          sinResponder: (fresco.sinResponder ?? []).filter((x) => !usados.has(x.t)),
        } as unknown as Prisma.InputJsonValue,
      },
    });
    return true;
  }

  /** lo que escribió el corredor cuando el servidor no pudo responder: queda a la vista (soporte) hasta que alguien conteste */
  async anotarSinResponder(usuarioId: string, nuevos: MensajeWa[]) {
    const l = nuevos
      .map((m) => ({
        t: m.fecha || new Date().toISOString(),
        texto: (m.texto.trim() || (m.adjuntos.length ? '(archivo o audio)' : '')).slice(0, 4000),
      }))
      .filter((x) => x.texto);
    if (!l.length) return;
    const v = await this.db.waVinculo.findUnique({ where: { usuarioId } });
    if (!v) return;
    const d = (v.datos ?? {}) as DatosEquipo;
    await this.db.waVinculo.update({
      where: { usuarioId },
      data: {
        datos: {
          ...d,
          sinResponder: [...(d.sinResponder ?? []), ...l].slice(-MAX_SIN_RESPONDER),
        } as unknown as Prisma.InputJsonValue,
      },
    });
  }

  /** lo que le respondió su Asset (escritorio): va a la conversación del personaje que firma, con lo que estaba sin responder */
  async anotarRespuestaAsset(usuarioId: string, corredoraId: string, texto: string) {
    const v = await this.db.waVinculo.findUnique({ where: { usuarioId } });
    if (!v) return;
    const d = (v.datos ?? {}) as DatosEquipo;
    // «*Juanita* · Documentos» en la primera línea: quién habla (también con el nombre que le puso la corredora)
    const m = /^\*([^*\n]{1,40})\*\s*·[^\n]*\n?/.exec(texto);
    const quien = m ? normalizar(m[1]) : '';
    const propios = nombresAsistentes.get(corredoraId) ?? {};
    const persona =
      (Object.keys(PERSONAS) as TPersona[]).find(
        (id) => !!quien && (normalizar(PERSONAS[id].nombre) === quien || normalizar(propios[id]) === quien),
      ) ?? (d.persona && d.persona in PERSONAS ? (d.persona as TPersona) : 'pedro');
    const cuerpo = (m ? texto.slice(m[0].length) : texto).trim();
    if (!cuerpo) return;
    const hilo = juntar([
      ...(d.hilos?.[persona] ?? []),
      ...(d.sinResponder ?? []).map((x) => ({ role: 'user' as const, content: x.texto })),
      { role: 'assistant' as const, content: cuerpo },
    ]).slice(-MAX_TURNOS);
    await this.db.waVinculo.update({
      where: { usuarioId },
      data: {
        datos: {
          ...d,
          persona,
          hilos: { ...(d.hilos ?? {}), [persona]: hilo },
          sinResponder: [],
        } as unknown as Prisma.InputJsonValue,
      },
    });
  }

  /** deja mensajes en la cola de su Asset (los toma al abrirse) */
  private async encolar(
    v: WaVinculo,
    ms: { id: string; texto: string; adjuntos?: Prisma.InputJsonValue[]; fecha?: string }[],
  ) {
    await this.db.waEntrante.createMany({
      data: ms.map((m) => ({
        corredoraId: v.corredoraId,
        usuarioId: v.usuarioId,
        mensaje: {
          id: m.id,
          body: m.texto,
          attachments: m.adjuntos ?? [],
          dateAdded: m.fecha ?? new Date().toISOString(),
        },
      })),
    });
  }

  // ------------------------------------------------------------------ herramientas

  private async propiedad(c: Ctx, codigo: string) {
    const k = String(codigo || '').trim();
    return this.db.propiedad.findFirst({
      where: {
        corredoraId: c.corredoraId,
        eliminadoEn: null,
        OR: [{ codigo: { equals: k, mode: 'insensitive' } }, ...(/^[0-9a-f-]{36}$/i.test(k) ? [{ id: k }] : [])],
      },
    });
  }
  /** lo del corredor (sus leads, negocios, agenda) o todo, si es administrador */
  private mio(c: Ctx) {
    return c.admin ? {} : { corredorId: c.usuarioId };
  }

  /**
   * Ejecuta la herramienta y, si falló por un error del servidor (excepción, o error al ejecutar lo ya confirmado), deja el
   * fallo anotado en wa_fallos: soporte lo reintenta desde asset-admin (ver fallos.ts) y el asistente sigue como si nada.
   * Lo que falta de datos o de confirmación NO es un fallo: es parte de la conversación.
   */
  private async ejecutarAnotando(
    c: Ctx,
    v: WaVinculo,
    nombre: string,
    a: Record<string, unknown>,
    turno: { persona: string; hilo: TurnoIa[]; texto: string; adjuntos: string[] },
  ): Promise<unknown> {
    let r: unknown;
    try {
      r = await this.ejecutar(c, v, nombre, a);
    } catch (e) {
      await this.anotarFallo(c, nombre, a, turno, (e as Error).message);
      throw e;
    }
    const err = r && typeof r === 'object' ? (r as { error?: unknown }).error : undefined;
    if (
      a.confirmado === true &&
      typeof err === 'string' &&
      !/^(Primero hay que|El corredor todavía no confirmó|Los datos cambiaron)/.test(err)
    )
      await this.anotarFallo(c, nombre, a, turno, err);
    return r;
  }

  private async anotarFallo(
    c: Ctx,
    herramienta: string,
    args: Record<string, unknown>,
    turno: { persona: string; hilo: TurnoIa[]; texto: string; adjuntos: string[] },
    error: string,
  ) {
    try {
      // el asistente puede insistir varias veces en el mismo turno: queda UNA fila por herramienta pendiente
      const previa = await this.db.waFallo.findFirst({
        where: { usuarioId: c.usuarioId, herramienta, estado: 'pendiente' },
        orderBy: { id: 'desc' },
      });
      const datos = {
        persona: turno.persona,
        args: args as Prisma.InputJsonValue,
        texto: turno.texto.slice(0, 4000),
        adjuntos: turno.adjuntos as Prisma.InputJsonValue,
        hilo: turno.hilo as unknown as Prisma.InputJsonValue,
        error: error.slice(0, 1000),
      };
      if (previa && previa.texto === datos.texto)
        await this.db.waFallo.update({ where: { id: previa.id }, data: { ...datos, intentos: { increment: 1 } } });
      else
        await this.db.waFallo.create({
          data: { corredoraId: c.corredoraId, usuarioId: c.usuarioId, herramienta, ...datos },
        });
    } catch (e) {
      this.log.warn(`no pude anotar el fallo de ${herramienta}: ${(e as Error).message}`);
    }
  }

  /**
   * Reintenta un fallo (lo pide soporte): vuelve la conversación al punto del fallo, arma de nuevo lo que el corredor ya había
   * confirmado y repite su último mensaje; el asistente responde al corredor por WhatsApp como si nada hubiera pasado.
   */
  async reintentar(wa: Wechatia, f: WaFallo, v: WaVinculo) {
    const u = await this.db.usuario.findUnique({ where: { id: v.usuarioId } });
    if (!u) throw new Error('El usuario ya no existe.');
    const datos = (v.datos ?? {}) as { hilos?: Record<string, TurnoIa[]> };
    const hilo = Array.isArray(f.hilo) ? (f.hilo as unknown as TurnoIa[]) : [];
    // atender() vuelve a agregar el último mensaje del corredor: el hilo se deja justo antes
    const antes = hilo.slice(0, -1);
    await this.db.waVinculo.update({
      where: { usuarioId: v.usuarioId },
      data: {
        datos: {
          ...datos,
          persona: f.persona,
          hilos: { ...(datos.hilos ?? {}), [f.persona]: antes },
        } as unknown as Prisma.InputJsonValue,
      },
    });
    const v2 = await this.db.waVinculo.findUniqueOrThrow({ where: { usuarioId: v.usuarioId } });
    const args = (f.args ?? {}) as Record<string, unknown>;
    if (args.confirmado === true) {
      // lo ya confirmado se guardaba en memoria y se gastó al fallar: se arma de nuevo con los mismos datos (es repetible: no duplica)
      const c: Ctx = {
        corredoraId: f.corredoraId,
        usuarioId: u.id,
        nombre: u.nombre,
        admin: u.rol === 'ADMIN',
        texto: f.texto,
        adjuntos: [],
      };
      const p = await this.ejecutar(c, v2, f.herramienta, { ...args, confirmado: false });
      const err = p && typeof p === 'object' ? (p as { error?: unknown }).error : undefined;
      if (typeof err === 'string') throw new Error(err);
    }
    const adjuntos = Array.isArray(f.adjuntos) ? (f.adjuntos as string[]) : [];
    const cv: Conversacion = {
      id: `reintento-${f.id}`,
      contactId: v2.contactId,
      telefono: v2.telefono,
      nombre: u.nombre,
      email: '',
      usuario: '',
      tipo: 'TYPE_WHATSAPP',
      marca: null,
      asignado: null,
    };
    const m: MensajeWa = {
      id: `reintento-${f.id}`,
      direccion: 'entrante',
      texto: f.texto,
      adjuntos,
      fecha: new Date().toISOString(),
      usuarioId: null,
      origen: '',
      tipo: '',
      asunto: '',
    };
    if (!(await this.atender(wa, v2, cv, [m])))
      throw new Error('El asistente no pudo responder (la IA no está disponible).');
  }

  private async ejecutar(c: Ctx, v: WaVinculo, nombre: string, a: Record<string, unknown>): Promise<unknown> {
    const txt = (k: string) => String(a[k] ?? '').trim();
    switch (nombre) {
      case 'resumen': {
        const [props, sinFotos, negs, leads, evs, firmas] = await Promise.all([
          this.db.propiedad.count({ where: { corredoraId: c.corredoraId, eliminadoEn: null, archivada: false } }),
          this.db.propiedad.count({
            where: { corredoraId: c.corredoraId, eliminadoEn: null, archivada: false, fotos: { none: {} } },
          }),
          this.db.negocio.groupBy({
            by: ['etapa'],
            where: { corredoraId: c.corredoraId, eliminadoEn: null, estado: 'abierto', ...this.mio(c) },
            _count: { _all: true },
          }),
          this.db.lead.groupBy({
            by: ['estado'],
            where: { corredoraId: c.corredoraId, eliminadoEn: null, ...this.mio(c) },
            _count: { _all: true },
          }),
          this.agenda(c, hoy(), hoy()),
          this.db.firma.count({
            where: {
              corredoraId: c.corredoraId,
              eliminadoEn: null,
              estado: { notIn: ['firmado', 'finalizada', 'cancelada'] },
              ...(c.admin ? {} : { enviadoPorId: c.usuarioId }),
            },
          }),
        ]);
        return {
          propiedades: props,
          propiedadesConFotos: props - sinFotos,
          propiedadesSinFotos: sinFotos,
          negociosAbiertosPorEtapa: Object.fromEntries(negs.map((x) => [x.etapa, x._count._all])),
          leadsPorEstado: Object.fromEntries(leads.map((x) => [x.estado, x._count._all])),
          agendaDeHoy: evs,
          firmasEnCurso: firmas,
        };
      }
      case 'buscar_propiedades': {
        const where: Prisma.PropiedadWhereInput = { corredoraId: c.corredoraId, eliminadoEn: null, archivada: false };
        if (txt('texto')) where.busqueda = { contains: normalizar(txt('texto')) };
        if (txt('comuna')) where.comuna = { contains: txt('comuna'), mode: 'insensitive' };
        if (a.operacion === 'venta') where.venta = true;
        if (a.operacion === 'arriendo') where.arriendo = true;
        if (typeof a.dormitorios_min === 'number') where.dormitorios = { gte: a.dormitorios_min };
        const l = await this.db.propiedad.findMany({ where, take: 10, orderBy: { actualizadoEn: 'desc' } });
        return l.map((p) => ({
          codigo: p.codigo,
          titulo: p.titulo,
          tipo: p.tipo,
          comuna: p.comuna,
          venta: p.venta ? pesos(p.precioVenta, p.monedaVenta) : null,
          arriendo: p.arriendo ? pesos(p.precioArriendo, p.monedaArriendo) : null,
          estado: [p.estadoVenta, p.estadoArriendo].filter(Boolean).join(' / '),
          dormitorios: p.dormitorios,
          banos: p.banos,
          m2: p.supUtil ? Number(p.supUtil) : null,
        }));
      }
      case 'ver_propiedad': {
        const p = await this.propiedad(c, txt('codigo'));
        if (!p) return { error: 'No encontré esa propiedad: búscala con buscar_propiedades.' };
        const [negs, evs, vinc, fotos] = await Promise.all([
          this.db.negocio.findMany({
            where: {
              corredoraId: c.corredoraId,
              propiedadId: p.id,
              eliminadoEn: null,
              estado: 'abierto',
              ...this.mio(c),
            },
          }),
          this.db.evento.findMany({
            where: {
              corredoraId: c.corredoraId,
              propiedadId: p.id,
              eliminadoEn: null,
              fecha: { gte: new Date(hoy() + 'T00:00:00Z') },
            },
            orderBy: { fecha: 'asc' },
            take: 5,
          }),
          c.admin || p.captadorId === c.usuarioId
            ? this.db.propiedadPersona.findMany({ where: { propiedadId: p.id }, include: { persona: true } })
            : Promise.resolve([]),
          this.db.propiedadFoto.count({ where: { propiedadId: p.id } }),
        ]);
        return {
          codigo: p.codigo,
          titulo: p.titulo,
          tipo: p.tipo,
          direccion: [p.direccion, p.unidad, p.comuna].filter(Boolean).join(', '),
          venta: p.venta ? pesos(p.precioVenta, p.monedaVenta) : null,
          arriendo: p.arriendo ? pesos(p.precioArriendo, p.monedaArriendo) : null,
          estadoVenta: p.estadoVenta,
          estadoArriendo: p.estadoArriendo,
          dormitorios: p.dormitorios,
          banos: p.banos,
          estacionamientos: p.estacionamientos,
          m2Utiles: p.supUtil ? Number(p.supUtil) : null,
          m2Totales: p.supTotal ? Number(p.supTotal) : null,
          gastosComunes: p.gastosComunes ? Number(p.gastosComunes) : null,
          descripcion: (p.descripcion || '').slice(0, 600),
          negociosAbiertos: negs.map((n) => ({ tipo: n.tipo, etapa: n.etapa })),
          proximasVisitas: evs.map((e) => ({
            fecha: fecha(e.fecha),
            hora: e.hora,
            tipo: e.tipo,
            titulo: (e.datos as { titulo?: string })?.titulo,
          })),
          fotos,
          // cada persona ligada a la propiedad con SU rol (propietario, interesado, comprador…): sin el rol, una
          // persona con dos roles parecía «dos propietarios»
          personas: vinc.length
            ? vinc.map((x) => ({
                rol: x.rol,
                nombre: x.persona.nombre,
                telefono: x.persona.telefono,
                email: x.persona.email,
              }))
            : c.admin || p.captadorId === c.usuarioId
              ? []
              : 'reservado (no la captaste)',
        };
      }
      case 'buscar_personas': {
        const l = await this.db.persona.findMany({
          where: { corredoraId: c.corredoraId, eliminadoEn: null, busqueda: { contains: normalizar(txt('texto')) } },
          orderBy: { creadoEn: 'desc' },
          take: 8,
        });
        return l.map((x) => ({
          nombre: x.nombre,
          roles: x.roles,
          registradoEl: fecha(x.creadoEn),
          ...(c.admin ? { telefono: x.telefono, email: x.email, rut: x.rutFormato || x.rut } : {}),
        }));
      }
      case 'negocios': {
        const l = await this.db.negocio.findMany({
          where: {
            corredoraId: c.corredoraId,
            eliminadoEn: null,
            ...(a.incluir_cerrados ? {} : { estado: 'abierto' }),
            ...this.mio(c),
          },
          orderBy: { actualizadoEn: 'desc' },
          take: 40,
        });
        const props = await this.db.propiedad.findMany({
          where: { id: { in: l.map((n) => n.propiedadId).filter((x): x is string => !!x) } },
          select: { id: true, codigo: true, titulo: true },
        });
        const pers = await this.db.persona.findMany({
          where: { id: { in: l.map((n) => n.clienteId).filter((x): x is string => !!x) } },
          select: { id: true, nombre: true },
        });
        const q = norm(txt('texto'));
        return l
          .map((n) => {
            const p = props.find((x) => x.id === n.propiedadId);
            const cli = pers.find((x) => x.id === n.clienteId);
            return {
              tipo: n.tipo,
              estado: n.estado,
              etapa: n.etapa,
              propiedad: p ? `${p.codigo} ${p.titulo}` : null,
              cliente: cli?.nombre ?? null,
              proximaFecha: fecha(n.proximaFecha),
            };
          })
          .filter((n) => !q || norm(`${n.propiedad} ${n.cliente}`).includes(q))
          .slice(0, 15);
      }
      case 'leads': {
        const f = txt('filtro') || 'abiertos';
        const where: Prisma.LeadWhereInput = { corredoraId: c.corredoraId, eliminadoEn: null, ...this.mio(c) };
        if (f === 'abiertos' || f === 'seguimiento') where.estado = { notIn: ['ganado', 'perdido'] };
        if (f === 'nuevos') where.estado = 'nuevo';
        if (f === 'visita') where.estado = 'visita';
        const l = await this.db.lead.findMany({ where, orderBy: { actualizadoEn: 'desc' }, take: 60 });
        const q = norm(txt('texto'));
        const hoyF = hoy();
        return l
          .map((x) => {
            const d = x.datos as Record<string, any>;
            const vencida = !!(d.proximaAccion?.fecha && d.proximaAccion.fecha < hoyF);
            const sinRespuesta =
              d.ultimo?.de === 'cliente' && Date.now() - new Date(String(d.ultimo.fecha)).getTime() > 24 * 36e5;
            return {
              nombre: d.nombre || d.chatCon || d.telefono,
              telefono: d.telefono,
              estado: x.estado,
              origen: x.origen,
              busca: d.resumen || '',
              ultimo: String(d.ultimo?.texto ?? '').slice(0, 120),
              proximaAccion: d.proximaAccion ?? null,
              seguimiento: vencida || sinRespuesta,
            };
          })
          .filter(
            (x) =>
              (f !== 'seguimiento' || x.seguimiento) &&
              (!q || norm(`${x.nombre} ${x.telefono} ${x.busca}`).includes(q)),
          )
          .slice(0, 15);
      }
      case 'ver_lead': {
        const q = norm(txt('texto'));
        const tel = q.replace(/\D/g, '').slice(-9);
        const l = (
          await this.db.lead.findMany({
            where: { corredoraId: c.corredoraId, eliminadoEn: null, ...this.mio(c) },
            orderBy: { actualizadoEn: 'desc' },
            take: 300,
          })
        ).find((x) => {
          const d = x.datos as Record<string, any>;
          return (tel.length >= 8 && x.telefonoNorm === tel) || norm(`${d.nombre} ${d.chatCon}`).includes(q);
        });
        if (!l) return { error: 'No encontré ese lead entre los tuyos.' };
        const d = l.datos as Record<string, any>;
        const ms = await this.db.leadMensaje.findMany({
          where: { leadId: l.id },
          orderBy: { fecha: 'desc' },
          take: 10,
        });
        return {
          nombre: d.nombre || d.chatCon,
          telefono: d.telefono,
          estado: l.estado,
          busca: d.resumen || '',
          busqueda: d.busqueda ?? {},
          proximaAccion: d.proximaAccion ?? null,
          atiende: d.atiende === 'corredor' ? 'el corredor (tomó la conversación)' : 'Sofía',
          mensajes: ms.reverse().map((m) => ({ de: m.de, texto: String(m.texto ?? '').slice(0, 300), fecha: m.fecha })),
        };
      }
      case 'agenda':
        return this.agenda(c, txt('desde') || hoy(), txt('hasta') || sumarDias(txt('desde') || hoy(), 7));
      case 'agendar': {
        const f = txt('fecha');
        const h = txt('hora');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return { error: 'La fecha va como AAAA-MM-DD.' };
        if (h && !/^\d{2}:\d{2}$/.test(h)) return { error: 'La hora va como HH:MM.' };
        // «el jueves 13» cuando el 13 es viernes: no se agenda hasta que el corredor aclare cuál quiso
        const dia = txt('dia_semana');
        if (dia && norm(dia) !== norm(diaSemana(f))) {
          let otra = f;
          for (let i = 0; i < 8; i++) {
            const x = sumarDias(hoy(), i);
            if (norm(diaSemana(x)) === norm(dia)) {
              otra = x;
              break;
            }
          }
          return {
            error: `El ${f} es ${diaSemana(f)}, no ${dia}. NO agendes todavía: pregúntale al corredor si quiso el ${diaSemana(f)} ${f} o el ${dia} ${otra}.`,
          };
        }
        const p = txt('codigo_propiedad') ? await this.propiedad(c, txt('codigo_propiedad')) : null;
        if (txt('codigo_propiedad') && !p) return { error: 'No encontré esa propiedad.' };
        const id = 'v' + Date.now().toString(36) + randomBytes(2).toString('hex');
        const ahoraIso = new Date().toISOString();
        const lugar = txt('lugar') || (p ? [p.direccion, p.unidad, p.comuna].filter(Boolean).join(', ') : '');
        await this.db.evento.create({
          data: {
            id,
            corredoraId: c.corredoraId,
            tipo: txt('tipo') || 'tarea',
            estado: 'programado',
            fecha: new Date(f + 'T00:00:00Z'),
            hora: h || null,
            propiedadId: p?.id ?? null,
            personaIds: [],
            corredorId: c.usuarioId,
            creadoPorId: c.usuarioId,
            datos: {
              titulo: txt('titulo').slice(0, 120),
              duracion: 45,
              lugar: lugar.slice(0, 200),
              notas: txt('notas'),
              orden: null,
              creado: ahoraIso,
              actualizado: ahoraIso,
              ext: { fuente: 'whatsapp' },
            },
          },
        });
        await this.actividad.registrar({
          corredoraId: c.corredoraId,
          entidadTipo: 'evento',
          entidadId: id,
          texto: `Agendado por WhatsApp: ${txt('titulo')} (${f}${h ? ' ' + h : ''})`,
          ref2: p?.id ?? null,
          usuarioId: c.usuarioId,
        });
        return { ok: true, fecha: f, hora: h || null, titulo: txt('titulo') };
      }
      case 'firmas': {
        const l = await this.db.firma.findMany({
          where: {
            corredoraId: c.corredoraId,
            eliminadoEn: null,
            ...(a.todas ? {} : { estado: { notIn: ['firmado', 'finalizada', 'cancelada'] } }),
            ...(c.admin ? {} : { enviadoPorId: c.usuarioId }),
          },
          orderBy: { enviadoEn: 'desc' },
          take: 15,
        });
        return l.map((f) => ({
          documento: f.documento,
          operacion: f.operacion,
          estado: f.estado,
          firmaron: `${f.firmados} de ${f.total}`,
          enviado: fecha(f.enviadoEn),
          faltan: (Array.isArray(f.firmantes) ? (f.firmantes as Record<string, unknown>[]) : [])
            .filter((x) => !x?.signed && !x?.firmado)
            .map((x) => String(x?.nombre || x?.name || ''))
            .filter(Boolean),
        }));
      }
      case 'anotar': {
        const p = await this.propiedad(c, txt('codigo_propiedad'));
        if (!p) return { error: 'No encontré esa propiedad.' };
        await this.actividad.registrar({
          corredoraId: c.corredoraId,
          entidadTipo: 'propiedad',
          entidadId: p.id,
          texto: txt('nota').slice(0, 1000),
          tipo: 'nota',
          usuarioId: c.usuarioId,
        });
        return { ok: true };
      }
      case 'orden_visita':
        return this.ordenVisita.ejecutar(
          { corredoraId: c.corredoraId, usuarioId: c.usuarioId, texto: c.texto },
          { ...a, confirmado: a.confirmado === true },
        );
      case 'dejar_para_asset':
        await this.encolar(v, [{ id: 'eq' + Date.now().toString(36), texto: txt('pedido') }]);
        return { ok: true, nota: 'Queda en la cola: su Asset lo hará apenas se abra.' };
      default: {
        const h = this.registro.buscar(nombre);
        return h ? h.ejecutar(c, a) : { error: 'Herramienta desconocida.' };
      }
    }
  }

  private async agenda(c: Ctx, desde: string, hasta: string) {
    const l = await this.db.evento.findMany({
      where: {
        corredoraId: c.corredoraId,
        eliminadoEn: null,
        fecha: { gte: new Date(desde + 'T00:00:00Z'), lte: new Date(hasta + 'T00:00:00Z') },
        ...this.mio(c),
      },
      orderBy: [{ fecha: 'asc' }, { hora: 'asc' }],
      take: 40,
    });
    return l.map((e) => {
      const d = e.datos as Record<string, any>;
      return {
        fecha: fecha(e.fecha),
        hora: e.hora,
        tipo: e.tipo,
        estado: e.estado,
        titulo: d?.titulo ?? '',
        lugar: d?.lugar ?? '',
      };
    });
  }
}
