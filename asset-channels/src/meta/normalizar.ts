/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return -- JSON de Meta sin tipos */
// Webhook de Meta → eventos para la API. Función pura (se prueba sin red ni base).
// Cada evento dice por qué cuenta de Meta llegó (activo + externoId): con eso se sabe de qué corredora es.
//  · whatsapp_business_account: mensajes y estados por número (phone_number_id); lo demás (plantillas, calidad) por WABA.
//  · page: Messenger (messaging[]) y Lead Ads (changes[].field = leadgen), por página.
//  · instagram: mensajes directos (messaging[]), por cuenta de Instagram.

export type ActivoRuta = 'PAGINA' | 'INSTAGRAM' | 'WABA' | 'NUMERO';

export interface EventoNormalizado {
  activo: ActivoRuta;
  externoId: string;
  tipo: 'mensaje.recibido' | 'mensaje.estado' | 'mensaje.eco' | 'lead.recibido' | 'whatsapp.cuenta';
  datos: Record<string, unknown>;
}

type Obj = Record<string, any>;
const lista = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
const fecha = (seg?: string | number, ms?: number) => {
  const t = ms ?? Number(seg ?? 0) * 1000;
  return new Date(t > 0 ? t : Date.now()).toISOString();
};

/** el texto que se ve de un mensaje de WhatsApp, sea del tipo que sea */
function textoWhatsapp(m: Obj): string | null {
  switch (m.type) {
    case 'text':
      return m.text?.body ?? null;
    case 'button':
      return m.button?.text ?? null;
    case 'interactive':
      return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null;
    case 'image':
    case 'video':
    case 'document':
      return m[m.type]?.caption ?? null;
    case 'reaction':
      return m.reaction?.emoji ?? null;
    case 'location':
      return [m.location?.name, m.location?.address].filter(Boolean).join(' · ') || null;
    default:
      return null;
  }
}

function adjuntoWhatsapp(m: Obj) {
  if (!['image', 'video', 'audio', 'document', 'sticker'].includes(m.type)) return null;
  const a: Obj | undefined = m[m.type];
  if (!a?.id) return null;
  return { tipo: m.type as string, mediaId: String(a.id), mime: a.mime_type ?? null, nombre: a.filename ?? null };
}

function deWhatsapp(entrada: Obj, salida: EventoNormalizado[]) {
  const wabaId = String(entrada.id ?? '');
  for (const c of lista(entrada.changes)) {
    const v: Obj = c.value ?? {};
    if (c.field !== 'messages') {
      if (wabaId)
        salida.push({
          activo: 'WABA',
          externoId: wabaId,
          tipo: 'whatsapp.cuenta',
          datos: { campo: c.field, valor: v },
        });
      continue;
    }
    const numeroId = String(v.metadata?.phone_number_id ?? '');
    if (!numeroId) continue;
    const contactos = lista(v.contacts);
    for (const m of lista(v.messages)) {
      const contacto = contactos.find((x) => x.wa_id === m.from);
      salida.push({
        activo: 'NUMERO',
        externoId: numeroId,
        tipo: 'mensaje.recibido',
        datos: {
          canal: 'whatsapp',
          numeroId,
          numero: v.metadata?.display_phone_number ?? null,
          id: m.id,
          de: m.from,
          nombre: contacto?.profile?.name ?? null,
          tipoMensaje: m.type,
          texto: textoWhatsapp(m),
          adjunto: adjuntoWhatsapp(m),
          respondeA: m.context?.id ?? null,
          referido: m.referral ?? null,
          fecha: fecha(m.timestamp),
        },
      });
    }
    for (const s of lista(v.statuses)) {
      salida.push({
        activo: 'NUMERO',
        externoId: numeroId,
        tipo: 'mensaje.estado',
        datos: {
          canal: 'whatsapp',
          numeroId,
          id: s.id,
          estado: s.status,
          para: s.recipient_id,
          errores: lista(s.errors).map((e) => ({ codigo: e.code, mensaje: e.title ?? e.message })),
          fecha: fecha(s.timestamp),
        },
      });
    }
    // lo que la persona mandó desde la app WhatsApp Business del celular (coexistencia)
    for (const e of lista(v.message_echoes)) {
      salida.push({
        activo: 'NUMERO',
        externoId: numeroId,
        tipo: 'mensaje.eco',
        datos: {
          canal: 'whatsapp',
          numeroId,
          id: e.id,
          para: e.to,
          tipoMensaje: e.type,
          texto: textoWhatsapp(e),
          fecha: fecha(e.timestamp),
        },
      });
    }
  }
}

function deMensajeria(entrada: Obj, canal: 'messenger' | 'instagram', salida: EventoNormalizado[]) {
  const activo: ActivoRuta = canal === 'instagram' ? 'INSTAGRAM' : 'PAGINA';
  const cuentaId = String(entrada.id ?? '');
  if (!cuentaId) return;
  for (const m of lista(entrada.messaging)) {
    const msj: Obj | undefined = m.message;
    const postback: Obj | undefined = m.postback;
    if (!msj && !postback) continue;
    const eco = !!msj?.is_echo;
    salida.push({
      activo,
      externoId: cuentaId,
      tipo: eco ? 'mensaje.eco' : 'mensaje.recibido',
      datos: {
        canal,
        cuentaId,
        id: msj?.mid ?? postback?.mid ?? null,
        de: eco ? cuentaId : m.sender?.id,
        para: eco ? m.recipient?.id : cuentaId,
        texto: msj?.text ?? postback?.title ?? null,
        adjuntos: lista(msj?.attachments).map((a) => ({ tipo: a.type, url: a.payload?.url ?? null })),
        respondeA: msj?.reply_to?.mid ?? null,
        referido: m.referral ?? postback?.referral ?? null,
        fecha: fecha(undefined, m.timestamp),
      },
    });
  }
  if (canal !== 'messenger') return;
  for (const c of lista(entrada.changes)) {
    if (c.field !== 'leadgen') continue;
    const v: Obj = c.value ?? {};
    const paginaId = String(v.page_id ?? cuentaId);
    salida.push({
      activo: 'PAGINA',
      externoId: paginaId,
      tipo: 'lead.recibido',
      datos: {
        leadId: String(v.leadgen_id),
        formularioId: v.form_id ? String(v.form_id) : null,
        anuncioId: v.ad_id ? String(v.ad_id) : null,
        campanaId: v.campaign_id ? String(v.campaign_id) : null,
        paginaId,
        fecha: fecha(v.created_time),
      },
    });
  }
}

export function normalizarWebhook(cuerpo: Obj): EventoNormalizado[] {
  const salida: EventoNormalizado[] = [];
  for (const entrada of lista(cuerpo?.entry)) {
    if (cuerpo.object === 'whatsapp_business_account') deWhatsapp(entrada, salida);
    else if (cuerpo.object === 'page') deMensajeria(entrada, 'messenger', salida);
    else if (cuerpo.object === 'instagram') deMensajeria(entrada, 'instagram', salida);
  }
  return salida;
}
